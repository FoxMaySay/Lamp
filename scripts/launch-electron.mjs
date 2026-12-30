/**
 * Starts the electron-vite CLI with the project's local Electron runtime settings.
 */

import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

const cli = new URL('./bin/electron-vite.js', import.meta.resolve('electron-vite/package.json'))

delete process.env.ELECTRON_RUN_AS_NODE

const mode = process.argv[2] === 'dev'
  ? 'development'
  : 'production'
const { ELECTRON_EXEC_PATH: electronPath } = loadEnv(mode, process.cwd(), 'ELECTRON_EXEC_PATH')
if (electronPath) {
  process.env.ELECTRON_EXEC_PATH = electronPath
}

process.argv[1] = fileURLToPath(cli)
await import(cli.href)
