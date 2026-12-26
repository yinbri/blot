import { find, start, userEnv } from './agents.mjs'

/** Everything goes through your own GitHub tool, signed in as you. Blot never sees your password or token. */
async function gh(args, { cwd, input } = {}) {
  const at = await find('gh')
  if (!at) throw new Error('Pull requests need GitHub’s own tool, gh. Install it from cli.github.com, then run: gh auth login')
  const { code, out, err } = await start(at.file, [...at.before, ...args], {
    cwd,
    input,
    env: { ...(await userEnv()), GH_PROMPT_DISABLED: '1', NO_COLOR: '1' },
    timeout: 60_000,
  })
  if (code === 4 || /gh auth login/.test(err)) throw new Error('Sign in to GitHub first, with: gh auth login')
  if (code) throw new Error(`GitHub: ${(err || out).trim().split('\n').at(-1).slice(0, 300)}`)
  return out
}

/** Every value is joined to its name, so a title that starts with a dash is still only a title. */
export async function createPull({ repo, base, head, title, body, cwd }) {
  const out = await gh(['pr', 'create', `--repo=${repo}`, `--base=${base}`, `--head=${head}`, `--title=${title}`, '--body-file=-'], {
    cwd,
    input: body,
  })
  const url = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/.exec(out)?.[0]
  if (!url) throw new Error('GitHub didn’t say where the pull request is. Look for it there')
  return url
}
export async function pullState({ url, cwd }) {
  return JSON.parse(await gh(['pr', 'view', url, '--json=state'], { cwd })).state
}
