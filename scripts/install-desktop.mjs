// Builds Blot and copies it over the copy the desktop shortcut opens. Windows only for now.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

if (process.platform !== 'win32') {
  console.error('This script is for Windows. On a Mac, use npm run package:mac and open the .dmg.')
  process.exit(1)
}
const to = path.join(homedir(), 'Blot')
const from = path.resolve('release', 'win-unpacked')
const running = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Blot.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).includes('Blot.exe')
if (running) {
  console.error('Blot is open. Close it first, then run this again.')
  process.exit(1)
}
const run = (cmd, args) => {
  const { status } = spawnSync(cmd, args, { stdio: 'inherit', shell: true })
  if (status) process.exit(status)
}
run('npm', ['run', 'build'])
run('npx', ['electron-builder', '--win', '--x64', '--dir'])
if (!existsSync(path.join(from, 'Blot.exe'))) {
  console.error(`The build didn't leave Blot.exe in ${from}`)
  process.exit(1)
}
// robocopy answers 0 to 7 when it worked.
const { status } = spawnSync('robocopy', [from, to, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { stdio: 'inherit' })
if (status === null || status > 7) {
  console.error('Copying the build failed')
  process.exit(1)
}
console.log(`Blot is installed in ${to}`)
