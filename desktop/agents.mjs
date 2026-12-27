import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** The screenshot tool's name, as each agent knows it. */
const LOOK = 'mcp__blot__screenshot'

const windows = process.platform === 'win32'
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
export const PROVIDERS = {
  claude: {
    name: 'Claude',
    bin: 'claude',
    models: [
      ['opus', 'Claude Opus'],
      ['sonnet', 'Claude Sonnet'],
      ['haiku', 'Claude Haiku'],
      ['fable', 'Claude Fable'],
    ],
  },
  codex: { name: 'Codex', bin: 'codex', models: [] },
  gemini: {
    name: 'Gemini',
    bin: 'agy',
    models: [
      ['gemini-4-neon', 'Gemini Neon'],
      ['gemini-helium', 'Gemini Helium'],
      ['gemini-4-hydrogen', 'Gemini Hydrogen'],
    ],
  },
}

/* ---- Finding and starting programs ---- */
let env = null
/** An app opened from the Dock doesn't get the PATH a terminal has, so ask the user's own shell for it. */
export async function userEnv() {
  if (env) return env
  let PATH = process.env.PATH ?? process.env.Path ?? ''
  if (!windows) {
    const mark = '__workspace_path__'
    const { out } = await start(process.env.SHELL || '/bin/zsh', ['-ilc', `printf '${mark}%s${mark}' "$PATH"`], {
      env: process.env,
      timeout: 8000,
    })
    PATH = out.split(mark)[1] || PATH
    PATH = [...new Set([...PATH.split(':'), '/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin')])].join(':')
  } else PATH = [PATH, path.join(os.homedir(), '.local', 'bin'), path.join(process.env.LOCALAPPDATA ?? '', 'agy', 'bin')].join(';')
  // A key in the environment would be billed separately, instead of using the plan you signed in with.
  const billed = /^(ANTHROPIC|OPENAI|GEMINI|GOOGLE|CODEX)_.*(KEY|TOKEN)$|^(CLAUDECODE|CLAUDE_CODE_|ELECTRON_|NODE_OPTIONS|WORKSPACE_)/
  env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !billed.test(k) && k.toLowerCase() !== 'path'))
  env.PATH = PATH
  return env
}

/** Only what a test needs to run. Nothing that looks like a password or key gets through. */
export async function plainEnv(temp) {
  const full = await userEnv()
  const keep = [
    'PATH',
    'HOME',
    'USER',
    'LOGNAME',
    'SHELL',
    'LANG',
    'LC_ALL',
    'SystemRoot',
    'ComSpec',
    'PATHEXT',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'ProgramFiles',
    'ProgramFiles(x86)',
    'ProgramData',
    'JAVA_HOME',
  ]
  return {
    ...Object.fromEntries(keep.filter((k) => full[k]).map((k) => [k, full[k]])),
    CI: '1',
    NO_COLOR: '1',
    TMPDIR: temp,
    TEMP: temp,
    TMP: temp,
    npm_config_cache: path.join(temp, 'npm'),
    npm_config_update_notifier: 'false',
  }
}

/** Runs a program to the end. Never throws: a program that can't start comes back with code -1. */
export function start(file, args, { cwd, env, input, timeout = 0, signal, onLine, keep = 200_000 } = {}) {
  return new Promise((done) => {
    let out = ''
    let err = ''
    let rest = ''
    let timedOut = false
    let timer
    let child
    const finish = (code, problem = '') => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      if (onLine && rest) onLine(rest)
      done({ code, out, err: err || problem, timedOut })
    }
    const stop = () => {
      if (!child?.pid) return
      // The whole family, so a test server an agent started doesn't live on.
      if (windows) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).on('error', () => {})
      else
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch {
          child.kill('SIGKILL')
        }
    }
    if (signal?.aborted) return finish(-1, 'Stopped')
    try {
      child = spawn(file, args, { cwd, env, detached: !windows, windowsHide: true })
    } catch (error) {
      return finish(-1, error.message)
    }
    signal?.addEventListener('abort', stop)
    if (timeout) timer = setTimeout(() => ((timedOut = true), stop()), timeout)
    child.stdout.setEncoding('utf8').on('data', (text) => {
      out = (out + text).slice(-keep)
      if (!onLine) return
      const lines = (rest + text).split('\n')
      rest = lines.pop()
      lines.forEach(onLine)
    })
    child.stderr.setEncoding('utf8').on('data', (text) => (err = (err + text).slice(-keep)))
    child.on('error', (error) => finish(-1, error.message))
    child.on('close', (code) => finish(code ?? -1))
    child.stdin.on('error', () => {}) // It may exit before reading everything.
    child.stdin.end(input ?? '')
  })
}

export async function find(bin) {
  const { PATH } = await userEnv()
  for (const dir of PATH.split(path.delimiter).filter(path.isAbsolute)) {
    for (const ext of windows ? ['.exe', '.cmd'] : ['']) {
      const file = path.join(dir, bin + ext)
      if (!existsSync(file)) continue
      if (ext !== '.cmd') return { file, before: [] }
      // npm's .cmd files go through a shell, which would read our arguments as commands. Run what they point to.
      for (const script of ['@openai/codex/bin/codex.js', '@anthropic-ai/claude-code/cli.js']) {
        const target = path.join(dir, 'node_modules', script)
        if (script.includes(bin) && existsSync(target)) return { file: 'node.exe', before: [target] }
      }
    }
  }
  return null
}

/** Which tools are here, signed in, and what models they offer. */
export async function status() {
  const env = await userEnv()
  const check = async (id) => {
    const { name, bin, models } = PROVIDERS[id]
    const at = await find(bin)
    if (!at) return { id, name, state: 'missing', models: [] }
    const ask = (...args) => start(at.file, [...at.before, ...args], { env, timeout: 20_000, keep: 5_000_000 })
    const signIn = { claude: ['auth', 'status'], codex: ['login', 'status'], gemini: ['login', '--status'] }[id]
    const [login, listed] = await Promise.all([
      ask(...signIn),
      id === 'codex' ? ask('debug', 'models') : id === 'gemini' ? ask('models') : null,
    ])
    let list = models
    if (id === 'codex')
      try {
        list = JSON.parse(listed.out)
          .models.filter((m) => m.visibility === 'list')
          .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
          .map((m) => [m.slug, m.display_name])
      } catch {
        // Its own default still works without a list.
      }
    if (id === 'gemini') {
      // Google puts the effort in the name; the effort menu covers that.
      const found = [...new Set((listed.out.match(/\bgemini-[\w.-]+/g) ?? []).map((m) => m.replace(/-(xhigh|high|medium|low)$/, '')))]
      if (found.length) list = found.map((m) => [m, models.find(([k]) => k === m)?.[1] ?? m])
    }
    return { id, name, state: login.code === 0 && !/"loggedIn":\s*false/.test(login.out) ? 'ready' : 'signed-out', models: list }
  }
  return Promise.all(Object.keys(PROVIDERS).map(check))
}

/* ---- One job for one agent ---- */
const PRIVATE = [
  '.ssh',
  '.aws',
  '.gnupg',
  '.kube',
  '.docker',
  '.netrc',
  '.npmrc',
  '.config/gh',
  '.config/gcloud',
  '.claude',
  '.codex',
  '.gemini',
  'Library/Keychains',
  'Library/Application Support/Google/Chrome',
  'Library/Application Support/Firefox',
  'Library/Messages',
  'Library/Mail',
]
export const privatePlaces = () => PRIVATE.map((p) => path.join(os.homedir(), p))

/** For reading and writing words: no tools, no files, no internet, nothing remembered. */
const QUIET = {
  claude: ({ model, effort, schema, pictures, prompt }) => ({
    // It has no way to open a file, so pictures go in with the words.
    ...(pictures.length && {
      input: `${JSON.stringify({ type: 'user', message: { role: 'user', content: [...pictures.map((p) => ({ type: 'image', source: { type: 'base64', media_type: `image/${path.extname(p).slice(1).replace('jpg', 'jpeg')}`, data: readFileSync(p).toString('base64') } })), { type: 'text', text: prompt }] } })}\n`,
    }),
    args: [
      ...(pictures.length ? ['--input-format', 'stream-json'] : []),
      '-p',
      '--safe-mode',
      '--strict-mcp-config',
      '--no-chrome',
      '--no-session-persistence',
      '--output-format',
      'stream-json',
      '--verbose',
      '--model',
      model,
      ...(model === 'haiku' ? [] : ['--effort', effort]),
      '--tools',
      '',
      '--permission-mode',
      'default',
      '--json-schema',
      JSON.stringify(schema),
    ],
  }),
  codex: ({ model, effort, schema, temp, pictures }) => {
    const file = path.join(temp, 'answer.json')
    writeFileSync(file, JSON.stringify(schema))
    const off = ['shell_tool', 'apps', 'plugins', 'multi_agent', 'hooks', 'view_image', 'image_generation', 'browser_use', 'computer_use']
    return {
      args: [
        'exec',
        '--json',
        '--ephemeral',
        '--ignore-user-config',
        '--ignore-rules',
        '--skip-git-repo-check',
        '-m',
        model,
        '-c',
        `model_reasoning_effort=${JSON.stringify(effort)}`,
        '-c',
        'approval_policy="never"',
        '-c',
        'web_search="disabled"',
        '-c',
        'sandbox_mode="read-only"',
        ...off.flatMap((f) => ['--disable', f]),
        ...pictures.flatMap((p) => ['-i', p]),
        '--output-schema',
        file,
        '-',
      ],
    }
  },
}

function claude({ model, effort, full, schema, session, dirs, check, tools }) {
  const settings = full
    ? {}
    : {
        permissions: { deny: PRIVATE.flatMap((p) => [`Read(~/${p})`, `Read(~/${p}/**)`]) },
        sandbox: {
          enabled: !windows,
          failIfUnavailable: !windows,
          autoAllowBashIfSandboxed: true,
          allowUnsandboxedCommands: false,
          network: { allowedDomains: [], allowLocalBinding: true },
          filesystem: { denyRead: PRIVATE.map((p) => `~/${p}`) },
        },
      }
  const allowed = [...(tools ? [LOOK] : []), ...(windows && !full && /^[\w@:./ -]+$/.test(check) ? [`Bash(${check})`] : [])]
  return {
    args: [
      // Safe mode would also turn off our own tool. This leaves out the same things: your settings, hooks, plugins, skills and other tools.
      '-p',
      '--setting-sources',
      '',
      '--disable-slash-commands',
      '--strict-mcp-config',
      ...(tools ? ['--mcp-config', JSON.stringify({ mcpServers: { blot: { type: 'http', url: tools } } })] : []),
      '--no-chrome',
      '--output-format',
      'stream-json',
      '--verbose',
      '--model',
      model,
      ...(model === 'haiku' ? [] : ['--effort', effort]),
      '--tools',
      'Bash,Read,Edit,Write,Glob,Grep',
      '--permission-mode',
      full ? 'bypassPermissions' : 'acceptEdits',
      '--settings',
      JSON.stringify(settings),
      '--json-schema',
      JSON.stringify(schema),
      ...dirs.flatMap((d) => ['--add-dir', d]),
      // Claude can't box in commands on Windows, so there it may only run your check.
      ...allowed.flatMap((t) => ['--allowedTools', t]),
      ...(session ? ['--resume', session] : []),
    ],
  }
}

function codex({ model, effort, full, schema, session, temp, pictures, tools }) {
  const file = path.join(temp, `answer-${Object.keys(schema.properties).join('-')}.json`)
  writeFileSync(file, JSON.stringify(schema))
  const set = (k, v) => ['-c', `${k}=${JSON.stringify(v)}`]
  // Its usual sandbox can still read your keys, so on a Mac or Linux each private folder is named and refused.
  const allow = [[':root', 'read'], [temp, 'write'], ...PRIVATE.map((p) => [`~/${p}`, 'deny'])].map(
    ([k, v]) => `${JSON.stringify(k)}="${v}"`,
  )
  const box = full
    ? set('sandbox_mode', 'danger-full-access')
    : windows
      ? // Your own settings are left out, and with them the one that turns Codex's Windows sandbox on. Without it Codex
        // can't run or write anything, so every job came back as "the workspace is read-only".
        [
          ...set('sandbox_mode', 'workspace-write'),
          ...set('sandbox_workspace_write.exclude_slash_tmp', true),
          ...set('windows.sandbox', 'unelevated'),
        ]
      : [
          ...set('default_permissions', 'workspace'),
          '-c',
          `permissions.workspace.filesystem={${allow.join(',')},":workspace_roots"={"."="write",".git"="read"}}`,
        ]
  return {
    args: [
      'exec',
      ...(session ? ['resume'] : []),
      '--json',
      '--ignore-user-config',
      '--ignore-rules',
      '--skip-git-repo-check',
      '-m',
      model,
      ...set('model_reasoning_effort', effort),
      ...set('approval_policy', 'never'),
      ...set('web_search', full ? 'live' : 'disabled'),
      ...box,
      ...(tools
        ? ['-c', `mcp_servers.blot={url=${JSON.stringify(tools)},default_tools_approval_mode="approve",tool_timeout_sec=180}`]
        : []),
      ...pictures.flatMap((p) => ['-i', p]),
      '--output-schema',
      file,
      ...(session ? [session] : []),
      '-',
    ],
  }
}

function gemini({ model, effort, full, schema, session, dirs, prompt }) {
  return {
    args: [
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--json-schema',
      JSON.stringify(schema),
      '--model',
      /-(xhigh|high|medium|low)$/.test(model) ? model : `${model}-${effort === 'max' ? 'high' : effort}`,
      ...(full ? ['--dangerously-skip-permissions'] : ['--mode', 'auto', '--sandbox']),
      ...dirs.flatMap((d) => ['--add-dir', d]),
      ...(session ? ['--conversation', session] : []),
    ],
    input: `${JSON.stringify({ event: 'user', message: { content: prompt } })}\n`,
  }
}

const parse = (text) => {
  try {
    return typeof text === 'string' ? JSON.parse(text) : text
  } catch {
    return null
  }
}

/** What each tool says while it works, as one shape: something to show, or a piece of the answer. */
const readers = {
  claude(e, say, got) {
    if (e.session_id) got.session = e.session_id
    if (e.type === 'assistant')
      for (const c of e.message?.content ?? []) {
        if (c.type !== 'tool_use') continue
        if (c.name === LOOK) say('look', c.input?.url)
        else if (c.name === 'Bash') say('command', c.input?.command)
        else if (c.input?.file_path) say(c.name === 'Read' ? 'read' : 'edit', c.input.file_path)
      }
    if (e.type === 'result') {
      got.data = e.structured_output ?? parse(e.result)
      if (e.is_error || e.subtype !== 'success') got.problem = String(e.result || e.errors?.[0] || e.subtype)
    }
  },
  codex(e, say, got) {
    if (e.type === 'thread.started') got.session = e.thread_id
    if (e.type === 'item.started' && e.item?.type === 'command_execution')
      say('command', e.item.command?.replace(/^\S+ -lc (['"]?)([\s\S]*)\1$/, '$2'))
    if (e.type === 'item.started' && e.item?.type === 'mcp_tool_call')
      say('look', (typeof e.item.arguments === 'string' ? parse(e.item.arguments) : e.item.arguments)?.url)
    if (e.type === 'item.completed' && e.item?.type === 'file_change') for (const c of e.item.changes ?? []) say('edit', c.path)
    if (e.type === 'item.completed' && e.item?.type === 'agent_message') got.data = parse(e.item.text) ?? got.data
    if (e.type === 'turn.failed') got.problem = e.error?.message ?? 'It stopped early'
    if (e.type === 'error') got.warning = e.message
  },
  gemini(e, say, got) {
    const step = e.step_update
    got.session = e.conversation_id ?? step?.conversation_id ?? e.result?.conversation_id ?? got.session
    if (step?.step_type === 'tool' && step.state === 'ACTIVE') {
      const p = step.tool_info?.parameters ?? {}
      const command = p.command ?? p.CommandLine
      say(command ? 'command' : 'read', command ?? p.path ?? p.file_path ?? step.tool_name)
    }
    if (e.result) {
      got.data = e.result.structured_output ?? parse(e.result.response)
      if (e.result.status !== 'SUCCESS') got.problem = e.result.error?.message ?? e.result.error ?? e.result.status
    }
  },
}

/**
 * Gives one agent one job in one folder and waits for its answer.
 * The prompt goes in through stdin, so nothing in it can be taken for a command or an option.
 */
export async function askAgent({
  provider,
  model,
  effort,
  full = false,
  cwd,
  temp,
  prompt,
  schema,
  session,
  pictures = [],
  check = '',
  tools = '',
  quiet = false,
  minutes = 30,
  signal,
  onDoing,
}) {
  if (!PROVIDERS[provider] || !/^[\w.-]+$/.test(model) || !EFFORTS.includes(effort)) throw new Error('That model can’t be used')
  if (session && !/^[\w-]+$/.test(session)) session = undefined
  const { name, bin } = PROVIDERS[provider]
  if (quiet && !QUIET[provider]) throw new Error(`${name} can’t be kept away from your files, so it isn’t used for notes`)
  const at = await find(bin)
  if (!at) throw new Error(`${name} isn’t installed`)
  mkdirSync(temp, { recursive: true })
  const dirs = pictures.length ? [path.dirname(pictures[0])] : []
  const { args, input = prompt } = (quiet ? QUIET : { claude, codex, gemini })[provider]({
    model,
    effort,
    full,
    schema,
    session,
    temp,
    dirs,
    pictures,
    prompt,
    check,
    tools,
  })
  const got = {}
  const say = (kind, text) =>
    text &&
    onDoing?.({
      kind,
      text: String(text)
        .replaceAll(cwd + path.sep, '')
        .replace(/\s+/g, ' ')
        .slice(0, 200),
    })
  const env = {
    ...(await userEnv()),
    TMPDIR: temp,
    TEMP: temp,
    TMP: temp,
    ...(provider === 'claude' && { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_TOOL_SEARCH: 'false', MCP_TOOL_TIMEOUT: '180000' }),
  }
  const { code, err, timedOut } = await start(at.file, [...at.before, ...args], {
    cwd,
    env,
    input,
    signal,
    timeout: minutes * 60_000,
    onLine: (line) => {
      const event = parse(line)
      if (event && typeof event === 'object') readers[provider](event, say, got)
    },
  })
  if (signal?.aborted) throw new Error('Stopped')
  if (timedOut) throw new Error(`${name} took more than ${minutes} minutes`)
  if (got.problem || !got.data)
    throw new Error(
      `${name}: ${(got.problem ?? got.warning ?? err.trim().split('\n').at(-1)) || (code ? `it stopped with code ${code}` : 'it gave no answer')}`.slice(
        0,
        400,
      ),
    )
  return { data: got.data, session: got.session }
}

/* ---- Commands Blot runs itself ---- */
const quote = (s) => JSON.stringify(s)
/** A Mac sandbox: the internet is off, and only this copy can be written to. */
const profile = (writable) => `(version 1)
(allow default)
(deny network*)
(allow network* (local ip "localhost:*"))
(allow network-outbound (remote ip "localhost:*"))
(deny file-write*)
(allow file-write* ${writable.map((d) => `(subpath ${quote(d)})`).join(' ')} (literal "/dev/null") (literal "/dev/zero") (literal "/dev/tty") (literal "/dev/dtracehelper") (regex #"^/dev/fd/"))
(deny file-read* ${privatePlaces()
  .map((d) => `(subpath ${quote(d)})`)
  .join(' ')})
(deny appleevent-send)
(deny lsopen)
(deny process-exec (literal "/usr/bin/open") (literal "/usr/bin/osascript") (literal "/bin/launchctl"))`

export const SHELLS = windows
  ? { powershell: 'PowerShell', cmd: 'Command Prompt', gitbash: 'Git Bash', wsl: 'WSL' }
  : process.platform === 'darwin'
    ? { zsh: 'zsh', bash: 'bash', sh: 'sh' }
    : { bash: 'bash', sh: 'sh' }
const GIT_BASH = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe')
export const shells = () =>
  Object.entries(SHELLS)
    .filter(([id]) => id !== 'gitbash' || existsSync(GIT_BASH))
    .map(([id, name]) => ({ id, name }))

function inShell(shell, command) {
  // A command PowerShell can't find leaves no exit code behind, which must not count as passing.
  if (shell === 'powershell')
    return [
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `${command}; $ok = $?; if ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }; if ($ok) { exit 0 } else { exit 1 }`,
      ],
    ]
  if (shell === 'cmd') return ['cmd.exe', ['/d', '/s', '/c', command]]
  if (shell === 'gitbash') return [GIT_BASH, ['-c', command]]
  if (shell === 'wsl') return ['wsl.exe', ['--', 'bash', '-c', command]]
  return [`/bin/${SHELLS[shell] ? shell : 'sh'}`, ['-c', command]]
}

export async function runCommand(command, { cwd, temp, shell, signal, timeout = 5 * 60_000 }) {
  mkdirSync(temp, { recursive: true })
  let [file, args] = inShell(shell, command)
  if (process.platform === 'darwin') [file, args] = ['/usr/bin/sandbox-exec', ['-p', profile([cwd, temp]), file, ...args]]
  const { code, out, err, timedOut } = await start(file, args, { cwd, env: await plainEnv(temp), signal, timeout })
  if (signal?.aborted) throw new Error('Stopped')
  return { code, timedOut, out: `${out}${err ? `\n${err}` : ''}`.trim().slice(-20_000) }
}
