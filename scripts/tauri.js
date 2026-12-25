const { spawnSync } = require('node:child_process')
const { existsSync } = require('node:fs')
const { homedir } = require('node:os')
const { delimiter, join } = require('node:path')

const cargoBin = join(process.env.CARGO_HOME || join(homedir(), '.cargo'), 'bin')
const cargo = join(cargoBin, process.platform === 'win32' ? 'cargo.exe' : 'cargo')
const env = { ...process.env }
if (existsSync(cargo)) env.PATH = [cargoBin, env.PATH || ''].join(delimiter)
const result = spawnSync(
  process.execPath,
  [require.resolve('@tauri-apps/cli/tauri.js'), ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env,
  }
)
if (result.error) {
  console.error('Unable to start Tauri:', result.error.message)
  process.exitCode = 1
} else if (result.signal) {
  console.error('Tauri stopped due to signal', result.signal)
  process.exitCode = 1
} else {
  process.exitCode = result.status ?? 1
}
