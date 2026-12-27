import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readers, runCommand, tidyEvent } from './agents.mjs'

const lines = (name) =>
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))

test('a check passes only when its command does', async (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'workspace-check-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const shell = process.platform === 'win32' ? 'powershell' : 'sh'
  const run = (c) => runCommand(c, { cwd, temp: path.join(cwd, 'temp'), shell })
  assert.equal((await run('node -e "process.exit(0)"')).code, 0)
  assert.equal((await run('node -e "process.exit(3)"')).code, 3)
  // PowerShell leaves no exit code behind for a command it can't find. That used to count as passing.
  assert.notEqual((await run('surely-not-a-command-anywhere')).code, 0)
})

/* What the agents really send, recorded from real runs through Blot's own launch. The readers are checked against them. */
const read = (provider, name) => {
  const events = []
  const got = {}
  for (const e of lines(name)) readers[provider](e, (event) => events.push(tidyEvent(event, 'C:\\work')), got)
  const agents = new Map()
  for (const e of events.filter((e) => e.t === 'agent')) agents.set(e.id, { ...agents.get(e.id), ...e })
  const ends = new Map(events.filter((e) => e.t === 'end').map((e) => [e.id, e]))
  return { events, got, agents: [...agents.values()], starts: events.filter((e) => e.t === 'start'), ends }
}

test('Claude: each subagent, what it was asked, what it did and what it reported', () => {
  const { got, agents, starts, ends } = read('claude', 'claude-blot-subagents.jsonl')
  assert.deepEqual(
    agents.map((a) => [a.title, a.status, a.type]),
    [
      ['Add double function to math.mjs', 'done', 'general-purpose'],
      ['Review test and check node', 'done', 'general-purpose'],
    ],
  )
  for (const a of agents) {
    assert.ok(a.prompt.length > 40)
    assert.ok(a.steps > 0 && a.tokens > 0)
    // The report itself, without the harness's words about who wrote it.
    assert.ok(a.result && !a.result.includes('Subagent hand-back'))
    assert.equal(ends.get(a.id).state, 'ok')
  }
  const [first, second] = agents
  const did = (a) => starts.filter((s) => s.by === a.id).map((s) => s.kind)
  assert.ok(did(first).includes('edit') && did(first).includes('said'))
  assert.ok(did(second).includes('command'))
  // A command that wasn't allowed says so, for a subagent as for the agent itself.
  const commands = starts.filter((s) => s.kind === 'command')
  assert.ok(commands.some((c) => ends.get(c.id).state === 'denied' && c.by === first.id))
  assert.ok(commands.some((c) => ends.get(c.id).state === 'denied' && !c.by))
  const ran = commands.find((c) => c.text === 'node --version')
  assert.equal(ends.get(ran.id).state, 'ok')
  assert.match(ends.get(ran.id).out, /^v\d+/)
  // The answer is a tool call of its own; it's the answer, not something it did.
  assert.ok(!starts.some((s) => /StructuredOutput/.test(s.text)))
  assert.match(got.data.summary, /subagents/)
  assert.ok(got.usage.out > 0 && got.usage.cached > 0 && got.usage.cost > 0)
  assert.equal(got.problem, undefined)
})

test('Claude: subagents in the background end the job more than once, and the last ending counts', () => {
  const all = lines('claude-subagents.jsonl')
  assert.ok(all.filter((e) => e.type === 'result').length > 1)
  const { got, agents } = read('claude', 'claude-subagents.jsonl')
  assert.deepEqual(
    agents.map((a) => [a.status, a.background, a.result.includes('first line of')]),
    [
      ['done', true, true],
      ['done', true, true],
    ],
  )
  // What it cost is a running total, so it's the last one, not the sum.
  assert.equal(got.usage.cost, all.at(-1).total_cost_usd)
})

test('Claude only offers a skill from a kit folder when slash commands are left on', () => {
  const offered = (name) => lines(name).find((e) => e.subtype === 'init').skills
  assert.deepEqual(offered('claude-skill-noslash.jsonl'), [])
  assert.ok(offered('claude-skill-slash.jsonl').includes('blot-kit:greeting-rule'))
  const { starts } = read('claude', 'claude-skill-slash.jsonl')
  assert.ok(starts.some((s) => s.kind === 'tool' && s.text === 'Skill: blot-kit:greeting-rule'))
})

test('a message sent to Claude while it works is heard in the same turn', () => {
  const all = lines('claude-steer.jsonl')
  assert.equal(all.filter((e) => e.type === 'result').length, 1)
  assert.match(all.at(-1).result, /BANANA/)
})

test('Codex: its commands without the shell around them, and that subagents ran but not what they did', () => {
  const { got, agents, starts, ends } = read('codex', 'codex-blot-subagents.jsonl')
  assert.deepEqual(
    agents.map((a) => [a.title, a.status, a.hidden]),
    [
      ['Subagent 1', 'done', true],
      ['Subagent 2', 'done', true],
    ],
  )
  const commands = starts.filter((s) => s.kind === 'command')
  assert.ok(commands.length >= 3)
  assert.ok(
    commands.every((c) => !/pwsh\.exe|cmd\.exe/.test(c.text)),
    commands.map((c) => c.text).join('\n'),
  )
  assert.ok(commands.some((c) => c.text === 'dir & type math.test.mjs'))
  const once = (command) => {
    const seen = []
    readers.codex({ type: 'item.started', item: { id: 'i', type: 'command_execution', command } }, (e) => seen.push(e), {})
    return seen[0].text
  }
  assert.equal(once('"C:\\WINDOWS\\system32\\cmd.exe" /c dir'), 'dir')
  assert.equal(once("/bin/zsh -lc 'ls -a'"), 'ls -a')
  assert.ok(commands.some((c) => ends.get(c.id).state === 'failed'))
  assert.equal(starts.filter((s) => s.kind === 'said').length, 1)
  assert.match(got.data.summary, /double/)
  assert.ok(got.usage.in > 0 && got.usage.out > 0)
})

test('what is shown loses the folder it works in, and is never longer than is any use', () => {
  const e = tidyEvent({ t: 'start', kind: 'read', text: 'C:\\work\\src\\a.js' }, 'C:\\work')
  assert.equal(e.text, 'src\\a.js')
  assert.equal(tidyEvent({ t: 'start', kind: 'command', text: 'cat C:/work/a.js\n\n  | head' }, 'C:\\work').text, 'cat a.js | head')
  assert.equal(tidyEvent({ t: 'end', out: 'x'.repeat(5000) }, 'C:\\work').out.length, 2001)
  assert.equal(tidyEvent({ t: 'start', kind: 'said', text: 'One.\r\n\r\nTwo.' }, 'C:\\work').text, 'One.\n\nTwo.')
})

test('an ending with no answer of its own keeps the answer from before, and a step that never says it ended is ended by the next', () => {
  const got = {}
  const result = (more) => ({ type: 'result', subtype: 'success', ...more })
  readers.claude(result({ structured_output: { summary: 'Done' } }), () => {}, got)
  readers.claude(result({ result: 'Both subagents have finished.' }), () => {}, got)
  assert.deepEqual(got.data, { summary: 'Done' })

  const seen = []
  const step = (tool_name) => ({
    step_update: { step_type: 'tool', state: 'ACTIVE', tool_name, tool_info: { parameters: { path: tool_name } } },
  })
  const state = {}
  for (const e of [step('a.js'), step('b.js'), { result: { status: 'SUCCESS', response: '{}' } }])
    readers.gemini(e, (x) => seen.push(`${x.t} ${x.id}`), state)
  assert.deepEqual(seen, ['start step-1', 'end step-1', 'start step-2', 'end step-2'])
})

test('subagents in the background end the turn more than once, and the last answer is the one kept', () => {
  const { events, got } = read('claude', 'claude-blot-background.jsonl')
  assert.match(got.data.summary, /^Both subagents have finished/)
  const agents = events.filter((e) => e.t === 'agent' && e.status === 'done')
  assert.equal(new Set(agents.map((a) => a.id)).size, 2)
})
