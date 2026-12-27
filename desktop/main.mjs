import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, safeStorage, screen, session, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import os from 'node:os'
import { shells, start, status } from './agents.mjs'
import { Camera } from './camera.mjs'
import { browser, Eyes, looker } from './eyes.mjs'
import { Outside } from './outside.mjs'
import { randomUUID } from 'node:crypto'
import { fromBrowser, Project } from './files.mjs'
import { readLink } from './links.mjs'
import { Mobbin } from './mobbin.mjs'
import { Council } from './council.mjs'
import { NoteAgent } from './note-agent.mjs'
import { Runs } from './runs.mjs'

const mac = process.platform === 'darwin'
const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(here, '..', 'dist')
const HOME = 'app://workspace/'
const BAR = 48

// Lets tests run beside the real app without touching its notes.
if (process.env.WORKSPACE_DATA) {
  app.setPath('userData', path.join(process.env.WORKSPACE_DATA, 'settings'))
  app.setPath('documents', path.join(process.env.WORKSPACE_DATA, 'documents'))
} else {
  // Blot used to be called Workspace. Settings and sign-ins from then stay where they are.
  const before = path.join(app.getPath('appData'), 'workspace')
  if (existsSync(before)) app.setPath('userData', before)
}

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

/* ---- Settings: which projects, and how the window was left. Never notes. ---- */
const settingsFile = () => path.join(app.getPath('userData'), 'workspace-settings.json')
let settings = { dir: '', recent: [], theme: 'dark', views: {}, code: {}, codes: [], bounds: null }
function readSettings() {
  try {
    settings = { ...settings, ...JSON.parse(readFileSync(settingsFile(), 'utf8')) }
  } catch {
    // First run, or a damaged file. Either way the notes are elsewhere.
  }
}
function saveSettings() {
  try {
    mkdirSync(path.dirname(settingsFile()), { recursive: true })
    writeFileSync(`${settingsFile()}.tmp`, JSON.stringify(settings, null, 2))
    renameSync(`${settingsFile()}.tmp`, settingsFile())
  } catch {
    // Losing the window size isn't worth interrupting anyone.
  }
}

/* ---- Projects ---- */
let win = null
/** Kept after switching, so a last save always reaches the project it came from. */
const projects = new Map()
const root = () => {
  const before = path.join(app.getPath('documents'), 'Workspace')
  return existsSync(before) ? before : path.join(app.getPath('documents'), 'Blot')
}
const projectAt = (dir) => {
  if (!projects.has(dir))
    projects.set(
      dir,
      new Project(dir, {
        trash: (file) => shell.trashItem(file),
        kept: (file) =>
          win &&
          void dialog.showMessageBox(win, {
            type: 'warning',
            message: 'A deleted note is still in its folder',
            detail: `It couldn’t be moved to the bin, so it will be back next time you open this project. You can delete the file yourself:\n\n${file}`,
          }),
      }),
    )
  return projects.get(dir)
}
function choose(dir) {
  settings.dir = dir
  settings.recent = [dir, ...settings.recent.filter((d) => d !== dir)].slice(0, 8)
  saveSettings()
}
function unusedFolder(name) {
  for (let n = 1; ; n++) {
    const dir = path.join(root(), n === 1 ? name : `${name} ${n}`)
    if (!existsSync(dir)) return dir
  }
}

async function openProject() {
  mkdirSync(root(), { recursive: true })
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Open or start a project',
    message: 'Choose a project folder, or make a new empty one',
    buttonLabel: 'Open',
    defaultPath: root(),
    properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
  })
  if (canceled || !filePaths[0]) return false
  const dir = filePaths[0]
  if (existsSync(dir) && !projectAt(dir).exists && readdirSync(dir).some((f) => !f.startsWith('.') && f !== 'desktop.ini')) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      message: `Start a project in “${path.basename(dir)}”?`,
      detail: 'This folder already has files in it. Blot will add its own folders beside them and won’t change what’s there.',
      buttons: ['Start here', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    })
    if (response !== 0) return false
  }
  choose(dir)
  return true
}

async function importCopy() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Bring in notes from the browser',
    message: 'Choose the copy you saved from the browser version',
    filters: [{ name: 'Blot copy', extensions: ['json'] }],
    properties: ['openFile'],
  })
  if (canceled || !filePaths[0]) return false
  const content = fromBrowser(readFileSync(filePaths[0], 'utf8'))
  const dir = unusedFolder('From the browser')
  projectAt(dir).write(content)
  choose(dir)
  return true
}

/* ---- Code and agents ---- */
const camera = new Camera()
const eyes = new Eyes(looker({ camera }), browser({ camera }))
// What your own Claude Code or Codex asks to change from outside. The page makes each change; this only passes it on.
const asked = new Map()
const outside = new Outside({
  project: () => settings.dir,
  seen: (who) => win?.webContents.send('outside', { seen: who }),
  change: (action, args, who) =>
    new Promise((ok, no) => {
      if (!win || win.isDestroyed()) return no(new Error('Blot has no window open, so nothing was changed'))
      const id = randomUUID()
      const timer = setTimeout(() => (asked.delete(id), no(new Error('Blot didn’t make the change in time. Nothing was changed'))), 10_000)
      asked.set(id, { ok, no, timer })
      win.webContents.send('outside', { change: { id, action, args, who } })
    }),
})
const runs = new Runs({
  eyes,
  home:
    process.env.WORKSPACE_DATA ||
    (existsSync(path.join(os.homedir(), '.workspace')) ? path.join(os.homedir(), '.workspace') : path.join(os.homedir(), '.blot')),
  // Only the part of its log the page hasn't had yet.
  onChange: (project, state, from = 0) =>
    project === settings.dir && win?.webContents.send('run', { ...state, log: state.log?.slice(from) }, from),
})
const noteAgent = new NoteAgent()
/** Its own, so you can chat while a note is being tidied. */
const lead = new NoteAgent()
const council = new Council()

/** The key Mobbin gives you when you sign in. Your computer encrypts it, and it never reaches the page or an agent. */
const mobbinFile = () => path.join(app.getPath('userData'), 'mobbin.key')
const standIn = process.env.WORKSPACE_DATA && process.env.WORKSPACE_MOBBIN
const mobbin = new Mobbin({
  // Only tests can point this anywhere else.
  ...(standIn && { home: standIn }),
  visit: (url) => void (standIn ? net.fetch(url) : openLink(url)),
  keep: {
    read() {
      try {
        return JSON.parse(safeStorage.decryptString(readFileSync(mobbinFile())))
      } catch {
        return null
      }
    },
    write(key) {
      if (!key) return rmSync(mobbinFile(), { force: true })
      if (!safeStorage.isEncryptionAvailable()) throw new Error('This computer can’t keep the sign-in safe, so Mobbin can’t be connected')
      mkdirSync(path.dirname(mobbinFile()), { recursive: true })
      writeFileSync(mobbinFile(), safeStorage.encryptString(JSON.stringify(key)), { mode: 0o600 })
    },
  },
})
const tidyRepo = (dir) => dir && { dir, name: path.basename(dir), here: existsSync(dir) }

/** Read from git's own file, so nothing in the folder is ever run just to show a name. */
function branchOf(dir) {
  try {
    let git = path.join(dir, '.git')
    if (statSync(git).isFile())
      git = path.resolve(
        dir,
        readFileSync(git, 'utf8')
          .replace(/^gitdir:\s*/, '')
          .trim(),
      )
    const head = readFileSync(path.join(git, 'HEAD'), 'utf8').trim()
    return head.startsWith('ref: refs/heads/') ? head.slice(16) : head.slice(0, 7)
  } catch {
    return ''
  }
}
/** The code folder this project's steps work on, and a guess at how it's tested. */
function code() {
  const dir = settings.code[settings.dir]
  let check = ''
  try {
    const { scripts } = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
    const has = (f) => existsSync(path.join(dir, f))
    const real = scripts?.test && !/no test specified/.test(scripts.test)
    if (real)
      check = `${has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun run' : 'npm'} test`
  } catch {
    if (dir && existsSync(path.join(dir, 'Cargo.toml'))) check = 'cargo test'
    else if (dir && existsSync(path.join(dir, 'go.mod'))) check = 'go test ./...'
    else if (dir && ['pyproject.toml', 'pytest.ini', 'setup.py'].some((f) => existsSync(path.join(dir, f)))) check = 'pytest'
  }
  return { ...tidyRepo(dir), branch: dir ? branchOf(dir) : '', check, shells: shells(), boxed: mac, recent: codes().map(tidyRepo) }
}
/** Code folders used lately, in any project, newest first. */
const codes = () =>
  [...new Set([settings.code[settings.dir], ...settings.codes, ...Object.values(settings.code)])].filter(Boolean).slice(0, 8)
function keepCode(dir) {
  settings.code[settings.dir] = dir
  settings.codes = [...new Set([dir, ...codes()])].slice(0, 8)
  saveSettings()
}
/** Only a folder that was picked by hand before can be chosen again by name. */
function chooseCode(dir) {
  if (!codes().includes(dir)) throw new Error('Not allowed')
  if (!existsSync(dir)) throw new Error('That folder isn’t there any more')
  keepCode(dir)
  return code()
}
async function pickCode() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Pick your code folder',
    message: 'Pick the folder with this project’s code',
    buttonLabel: 'Use this folder',
    properties: ['openDirectory'],
  })
  if (!canceled && filePaths[0]) keepCode(filePaths[0])
  return code()
}

/** Apps that can open a folder. Each is found by the kind of link it answers to. */
const EDITORS = [
  ['vscode', 'VS Code', (d) => `vscode://file${d}`],
  ['cursor', 'Cursor', (d) => `cursor://file${d}`],
  ['windsurf', 'Windsurf', (d) => `windsurf://file${d}`],
  ['antigravity', 'Antigravity', (d) => `antigravity://file${d}`],
  ['zed', 'Zed', (d) => `zed://file${d}`],
  ['idea', 'IntelliJ IDEA', (d) => `idea://open?file=${d}`],
  ['pycharm', 'PyCharm', (d) => `pycharm://open?file=${d}`],
]
const PLACES = [
  ['files', mac ? 'Finder' : 'File Explorer'],
  ['terminal', 'Terminal'],
]
const openers = () =>
  [...EDITORS.filter(([id]) => app.getApplicationNameForProtocol(`${id}://`)), ...PLACES].map(([id, name]) => ({ id, name }))
async function openIn(id, dir, command = '') {
  const editor = EDITORS.find(([e]) => e === id)
  // Links use forward slashes, with one before a Windows drive letter.
  if (editor) return shell.openExternal(encodeURI(editor[2](dir.replaceAll('\\', '/').replace(/^(?!\/)/, '/'))))
  if (id === 'terminal') {
    // With a command, the terminal starts in the folder and runs it, and stays open afterwards.
    const text = (s) => `"${s.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
    const { code: failed } = mac
      ? command
        ? await start('/usr/bin/osascript', [
            '-e',
            `tell application "Terminal" to do script "cd " & quoted form of ${text(dir)} & ${text(` && ${command}`)}`,
            '-e',
            'tell application "Terminal" to activate',
          ])
        : await start('/usr/bin/open', ['-a', 'Terminal', dir])
      : await start('wt.exe', ['-d', dir, ...(command ? ['cmd', '/k', command] : [])])
    if (failed) throw new Error('Terminal couldn’t be opened')
  } else await shell.openPath(dir)
}

/* ---- Messages from the page. Only our own page may send them. ---- */
const ours = (event) => event.senderFrame?.url.startsWith(HOME) && event.senderFrame === win?.webContents.mainFrame
const handle = (name, fn) =>
  ipcMain.handle(name, (event, ...args) => {
    if (!ours(event)) throw new Error('Not allowed')
    return fn(...args)
  })

function save(token, changes) {
  // Only a project this window has opened can be written to.
  const project = projects.get(token)
  if (!project) throw new Error('That project isn’t open')
  const { view, ...content } = changes
  project.write(content)
  settings.views[token] = view
  if (view?.theme) settings.theme = view.theme
  if (view?.notes) settings.notes = view.notes
  saveSettings()
}

function listen() {
  handle('load', () => {
    noteAgent.stop()
    lead.stop()
    council.stop()
    if (!settings.dir) choose(path.join(root(), 'First project'))
    const dir = settings.dir
    const project = projectAt(dir)
    let read = null
    let problem = ''
    try {
      read = project.read()
      // A project that has vanished may be on a drive that isn't plugged in, so don't quietly start again there.
      if (!read && settings.views[dir]) problem = `Couldn’t find ${dir}`
    } catch (error) {
      problem = String(error.message)
    }
    return {
      token: dir,
      name: path.basename(dir),
      recent: settings.recent.filter((d) => d !== dir).map((d) => ({ dir: d, name: path.basename(d) })),
      content: read?.content ?? null,
      problem,
      missing: read?.missing ?? 0,
      view: { ...settings.views[dir], theme: settings.theme, notes: settings.notes },
      examples: dir === path.join(root(), 'First project'),
    }
  })
  handle('save', save)
  handle('agents', status)
  handle('code', (pick) => (pick === true ? pickCode() : typeof pick === 'string' ? chooseCode(pick) : code()))
  handle('branches', () => runs.branches(settings.code[settings.dir]))
  handle('outside-done', (id, result) => {
    const waiting = asked.get(id)
    if (!waiting) return
    asked.delete(id)
    clearTimeout(waiting.timer)
    if (result?.problem) waiting.no(new Error(String(result.problem)))
    else waiting.ok(String(result?.done ?? 'Done'))
  })
  handle('openers', openers)
  // The command that lets your own Claude Code or Codex read this project's notes. Blot never runs it or
  // touches their settings: you paste it yourself, and their own `mcp remove` takes it out again.
  handle('connect', () => {
    if (!settings.dir) throw new Error('Open a project first')
    const q = (s) => `"${String(s).replaceAll('"', '\\"')}"`
    const name = `blot-${
      path
        .basename(settings.dir)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'notes'
    }`
    const run = `-- ${q(process.execPath)} ${q(path.join(app.getAppPath(), 'desktop', 'mcp.mjs'))} ${q(settings.dir)}`
    return {
      name,
      claude: `claude mcp add ${name} --scope user -e ELECTRON_RUN_AS_NODE=1 ${run}`,
      codex: `codex mcp add ${name} --env ELECTRON_RUN_AS_NODE=1 ${run}`,
    }
  })
  handle('open-code', (id) => {
    const dir = settings.code[settings.dir]
    if (!dir || !existsSync(dir)) throw new Error('Pick a code folder first')
    if (!openers().some((o) => o.id === id)) throw new Error('Not allowed')
    return openIn(id, dir)
  })
  // The Mac's own dictation, which types into whatever has the cursor. Nothing is recorded by this app.
  handle('dictate', () => mac && void Menu.sendActionToFirstResponder('startDictation:'))
  handle('rules', (next) => runs.rules(settings.dir, next))
  handle('note', (action, ask) => {
    const who = action === 'lead' || action === 'stop-lead' ? lead : noteAgent
    return action.startsWith('stop') ? who.stop() : who.ask(ask)
  })
  // Each seat is asked on its own, so the page can show who has spoken. The questions are written in council.mjs.
  handle('council', (action, ask) =>
    // The page can only stop a turn it names. Stopping everything is for closing a project and quitting.
    action === 'stop' ? council.stop(String(ask)) : action === 'ask' ? council.ask(ask) : Promise.reject(new Error('Not allowed')),
  )
  handle('link', (url, more) => readLink(String(url), { camera, phone: more?.phone === true }))
  handle('mobbin', async (action, ask) => {
    if (action === 'connect') await mobbin.connect()
    else if (action === 'cancel') mobbin.cancel()
    else if (action === 'forget') mobbin.forget()
    else if (action === 'search') return mobbin.search(ask)
    else if (action === 'picture') return mobbin.picture(String(ask))
    else if (action !== 'state') throw new Error('Not allowed')
    return mobbin.connected
  })
  handle('runs', () => runs.list(settings.dir))
  handle('run', (action, id, more) => {
    const project = settings.dir
    if (action === 'start') return runs.start(project, settings.code[project], more).state
    if (action === 'answer') return runs.answer(id, more?.value, more?.job)
    if (action === 'tell') return runs.tell(project, id, more)
    if (action === 'model') return runs.model(project, id, more)
    if (action === 'diff') return runs.diff(project, id)
    if (action === 'tree') return runs.tree(project, id)
    if (action === 'file') return runs.file(project, id, more)
    if (action === 'merge') return runs.merge(project, id, more)
    if (action === 'discard') return runs.discard(project, id)
    if (action === 'undo') return runs.undo(project, id)
    if (action === 'shot') return runs.shot(project, id, more)
    if (action === 'draft') return void runs.draft(project, id, more)
    if (action === 'open-pull') return runs.openPull(project, id, more)
    if (action === 'push') return runs.push(project, id)
    if (action === 'pull-news') return runs.pullNews(project, id)
    if (action === 'bring') return runs.bring(project, id)
    if (action === 'open') return openIn(more, runs.place(project, id))
    if (action === 'hand') {
      const { dir, command } = runs.handOff(project, id)
      return openIn('terminal', dir, command)
    }
    throw new Error('Not allowed')
  })
  ipcMain.on('save-now', (event, token, changes) => {
    try {
      if (ours(event)) save(token, changes)
      event.returnValue = ''
    } catch (error) {
      event.returnValue = String(error.message)
      dialog.showErrorBox('Your last change wasn’t saved', String(error.message))
    }
  })
  handle('project', async (action, dir) => {
    if (action === 'show') return void shell.openPath(settings.dir)
    let moved = false
    if (action === 'open') moved = await openProject()
    else if (action === 'import') moved = await importCopy()
    else if (action === 'switch' && settings.recent.includes(dir)) {
      if (!existsSync(dir)) throw new Error('That folder has been moved or deleted')
      choose(dir)
      moved = true
    }
    if (moved) win?.webContents.reload()
  })
  ipcMain.on('paint', (event, theme) => {
    if (ours(event)) paint(theme)
  })
}

/* ---- Window ---- */
const colors = (theme) => (theme === 'dark' ? { color: '#111111', symbolColor: '#ececec' } : { color: '#f6f6f6', symbolColor: '#1c1c1c' })
function paint(theme) {
  nativeTheme.themeSource = theme === 'dark' ? 'dark' : 'light'
  win?.setBackgroundColor(colors(theme).color)
  if (!mac) win?.setTitleBarOverlay({ ...colors(theme), color: '#00000000', height: BAR })
}

function openLink(url) {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
}

function createWindow() {
  const saved = settings.bounds
  const visible =
    saved &&
    screen
      .getAllDisplays()
      .some(
        ({ workArea: a }) =>
          saved.x < a.x + a.width - 80 && saved.x + saved.width > a.x + 80 && saved.y >= a.y - 10 && saved.y < a.y + a.height - 80,
      )
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    ...(visible ? saved : {}),
    minWidth: 420,
    minHeight: 480,
    show: false,
    title: 'Blot',
    backgroundColor: colors(settings.theme).color,
    ...(process.platform === 'linux' ? { icon: path.join(here, 'icon.png') } : {}),
    titleBarStyle: mac ? 'hiddenInset' : 'hidden',
    ...(mac
      ? { trafficLightPosition: { x: 16, y: 17 } }
      : { titleBarOverlay: { ...colors(settings.theme), color: '#00000000', height: BAR } }),
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  })
  nativeTheme.themeSource = settings.theme
  win.once('ready-to-show', () => win?.show())
  win.on('close', () => {
    settings.bounds = win.getNormalBounds()
    saveSettings()
  })
  win.on('closed', () => (win = null))

  const { webContents } = win
  webContents.setWindowOpenHandler(({ url }) => {
    openLink(url)
    return { action: 'deny' }
  })
  webContents.on('will-navigate', (event) => {
    if (event.url.startsWith(HOME)) return
    event.preventDefault()
  })
  webContents.on('context-menu', (_event, at) => {
    const items = at.dictionarySuggestions.slice(0, 5).map((word) => ({ label: word, click: () => webContents.replaceMisspelling(word) }))
    if (items.length) items.push({ type: 'separator' })
    if (at.isEditable) items.push({ role: 'cut', enabled: at.editFlags.canCut })
    if (at.isEditable || at.selectionText) items.push({ role: 'copy', enabled: at.editFlags.canCopy })
    if (at.isEditable) items.push({ role: 'paste' })
    if (items.length) Menu.buildFromTemplate(items).popup()
  })
  void win.loadURL(HOME)
}

function buildMenu() {
  const ask = (action) => () => (win ? win.webContents.send('menu', action) : createWindow())
  const template = [
    ...(mac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open or Start a Project…', accelerator: 'CmdOrCtrl+O', click: ask('open') },
        { label: 'Bring In Notes from the Browser…', click: ask('import') },
        { label: mac ? 'Show Files in Finder' : 'Show Files', click: ask('show') },
        { type: 'separator' },
        mac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'reload' }, { role: 'toggleDevTools' }]),
      ],
    },
    { role: 'windowMenu' },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  let leaving = false
  app.on('before-quit', (event) => {
    if (leaving || !runs.busy) return
    event.preventDefault()
    const choice = dialog.showMessageBoxSync({
      type: 'question',
      message: 'Agents are still working',
      detail: 'Quitting stops them. What they have written so far is kept, but each will need to be started again.',
      buttons: ['Quit and stop them', 'Keep working'],
      defaultId: 1,
      cancelId: 1,
    })
    if (choice !== 0) return !win && createWindow()
    leaving = true
    void runs.stopAll().finally(() => app.quit())
  })
  app.on('will-quit', () => (noteAgent.stop(), lead.stop(), council.stop(), mobbin.cancel(), eyes.stop(), outside.stop()))
  app.on('window-all-closed', () => !mac && app.quit())
  void app.whenReady().then(() => {
    readSettings()
    // Serves the built app and nothing outside it.
    protocol.handle('app', (request) => {
      const { host, pathname } = new URL(request.url)
      const file = path.join(dist, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
      if (host !== 'workspace' || !file.startsWith(dist + path.sep) || !existsSync(file)) return new Response('Not found', { status: 404 })
      return net.fetch(pathToFileURL(file).toString())
    })
    // The app needs nothing beyond copying, so everything else is refused.
    const allowed = (permission) => permission === 'clipboard-sanitized-write'
    session.defaultSession.setPermissionRequestHandler((_contents, permission, done) => done(allowed(permission)))
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowed(permission))
    listen()
    void outside.start().catch(() => {})
    buildMenu()
    createWindow()
    app.on('activate', () => !win && createWindow())
  })
}
