import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runCommand } from './agents.mjs'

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

/* What the agents really send, recorded from real runs. The readers are built on these. */

test('Claude reports each subagent, and what it does, under the call that started it', () => {
  const all = lines('claude-subagents.jsonl')
  const started = all.filter((e) => e.type === 'system' && e.subtype === 'task_started')
  assert.equal(started.length, 2)
  for (const s of started) {
    assert.equal(s.task_type, 'local_agent')
    const child = all.filter((e) => e.parent_tool_use_id === s.tool_use_id)
    assert.ok(child.some((e) => e.type === 'assistant' && e.message.content.some((b) => b.type === 'tool_use')))
    assert.ok(child.some((e) => e.type === 'assistant' && e.message.content.some((b) => b.type === 'text')))
    const ended = all.find((e) => e.subtype === 'task_notification' && e.task_id === s.task_id)
    assert.equal(ended.status, 'completed')
  }
  // Subagents run in the background, so one job can end more than once. Only the last ending is the answer.
  assert.ok(all.filter((e) => e.type === 'result').length > 1)
  assert.equal(all.at(-1).type, 'result')
})

test('Claude only offers a skill from a kit folder when slash commands are left on', () => {
  const offered = (name) => lines(name).find((e) => e.subtype === 'init').skills
  assert.deepEqual(offered('claude-skill-noslash.jsonl'), [])
  assert.ok(offered('claude-skill-slash.jsonl').includes('blot-kit:greeting-rule'))
  assert.ok(lines('claude-skill-slash.jsonl').some((e) => e.message?.content?.some?.((b) => b.type === 'tool_use' && b.name === 'Skill')))
})

test('a message sent to Claude while it works is heard in the same turn', () => {
  const all = lines('claude-steer.jsonl')
  assert.equal(all.filter((e) => e.type === 'result').length, 1)
  assert.match(all.at(-1).result, /BANANA/)
})

test('Codex says when a subagent starts and ends, but not what it does', () => {
  const items = lines('codex-subagents.jsonl')
    .filter((e) => e.type === 'item.completed')
    .map((e) => e.item)
  const spawned = items.filter((i) => i.type === 'collab_tool_call' && i.tool === 'spawn_agent')
  assert.equal(spawned.length, 2)
  assert.ok(spawned.every((i) => i.receiver_thread_ids.length === 1 && i.prompt === null))
  assert.equal(items.filter((i) => i.type === 'sub_agent_activity' && i.kind === 'completed').length, 2)
  assert.ok(!items.some((i) => i.type === 'command_execution'))
})
