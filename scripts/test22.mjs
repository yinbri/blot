// Runs the tests on Node 22 when the Node on this computer is older, without installing anything for good.
// npx's own `node` shim breaks commands the tests start, so the real program goes first on the PATH.
import { execFileSync, spawnSync } from 'node:child_process'
import path from 'node:path'

const args = ['--test', '--test-timeout=240000', ...(process.argv.length > 2 ? process.argv.slice(2) : ['desktop/*.test.mjs'])]
const major = Number(process.versions.node.split('.')[0])
let node = process.execPath
if (major < 22) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
  node = execFileSync(npx, ['-y', 'node@22', '-e', 'console.log(process.execPath)'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}
const env = { ...process.env }
const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
env[key] = `${path.dirname(node)}${path.delimiter}${env[key] ?? ''}`
process.exit(spawnSync(node, args, { stdio: 'inherit', env }).status ?? 1)
