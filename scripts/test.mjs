// Runs the tests on Electron's own Node.js, the same one the app uses, so a library that
// needs a newer Node (the PDF reader does) is tested exactly as it runs in Tidy.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const electron = require('electron')
const vitest = 'node_modules/vitest/vitest.mjs'
// A Mac's own temp folder is under /var, which Tidy rightly refuses to sort.
const temp = process.platform === 'darwin' ? mkdtempSync(join(homedir(), 'tidy-tests-')) : null
spawn(electron, [vitest, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...(temp && { TMPDIR: temp }) }
}).on('exit', (code) => {
  if (temp) rmSync(temp, { recursive: true, force: true })
  process.exit(code ?? 1)
})
