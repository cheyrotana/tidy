// Runs the tests on Electron's own Node.js, the same one the app uses, so a library that
// needs a newer Node (the PDF reader does) is tested exactly as it runs in Tidy.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const electron = require('electron')
const vitest = 'node_modules/vitest/vitest.mjs'
spawn(electron, [vitest, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
}).on('exit', (code) => process.exit(code ?? 1))
