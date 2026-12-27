import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Copies } from './copies.mjs'

const git = (dir, ...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: dir })
    .toString()
    .trim()

test('a session can start from a branch the folder isn’t on', async () => {
  const repo = mkdtempSync(path.join(tmpdir(), 'blot-copies-'))
  try {
    git(repo, 'init', '-q', '-b', 'main')
    writeFileSync(path.join(repo, 'a.txt'), 'one\n')
    git(repo, 'add', '-A')
    git(repo, 'commit', '-q', '-m', 'one')
    git(repo, 'checkout', '-q', '-b', 'feature/x')
    writeFileSync(path.join(repo, 'a.txt'), 'two\n')
    git(repo, 'commit', '-q', '-am', 'two')
    git(repo, 'checkout', '-q', 'main')
    writeFileSync(path.join(repo, 'unsaved.txt'), 'x\n')

    const copies = new Copies({ repo, folder: path.join(repo, '..', path.basename(repo) + '-blot'), branch: '' })
    assert.deepEqual(await copies.branches(), ['main', 'feature/x'])

    const here = await copies.open()
    assert.equal(here.on, 'main')
    assert.equal(here.base, git(repo, 'rev-parse', 'main'))
    assert.equal(here.changed, 1)

    const there = await copies.open('feature/x')
    assert.equal(there.on, 'feature/x')
    assert.equal(there.base, git(repo, 'rev-parse', 'feature/x'))
    assert.equal(there.changed, 0)

    await assert.rejects(() => copies.open('nope'), /no branch called nope/)
  } finally {
    rmSync(repo, { recursive: true, force: true })
    rmSync(`${repo}-blot`, { recursive: true, force: true })
  }
})
