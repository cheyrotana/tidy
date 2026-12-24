import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

if (!process.env.CI) {
  console.error('This uses the real Tidy settings and undoes every move, so it only runs on CI.')
  process.exit(1)
}

const [app, shot] = process.argv.slice(2)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (what, check, ms = 30_000) => {
  const end = Date.now() + ms
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error(`Timed out: ${what}`)
    await wait(200)
  }
}

const root = mkdtempSync(join(homedir(), 'tidy-smoke-'))
const messy = join(root, 'messy')
const target = join(root, 'sorted')
for (const dir of [messy, target]) mkdirSync(dir)
const report = join(messy, 'Quantum Algorithms Report.txt')
writeFileSync(report, 'Qubits and quantum circuits')

const port = 9339
const child = spawn(app, [`--remote-debugging-port=${port}`], { stdio: 'inherit' })

let failed = false
try {
  const page = await until('the window opens', async () => {
    const pages = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json())
      .catch(() => [])
    return pages.find((p) => p.type === 'page')
  })
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  let last = 0
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++last
      const onMessage = ({ data }) => {
        const reply = JSON.parse(data)
        if (reply.id !== id) return
        socket.removeEventListener('message', onMessage)
        if (reply.error) reject(new Error(reply.error.message))
        else resolve(reply.result)
      }
      socket.addEventListener('message', onMessage)
      socket.send(JSON.stringify({ id, method, params }))
    })
  const run = async (code) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: `(async () => { ${code} })()`,
      awaitPromise: true,
      returnByValue: true
    })
    if (exceptionDetails)
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  await until('the window draws its first screen', () =>
    run(`return !!window.api && document.querySelectorAll('button').length > 0`)
  )
  console.log('ok  the window opens')

  await run(`await api.setupDone()
    const s = await api.getSettings()
    await api.saveSettings({ ...s, sortTo: ${JSON.stringify(target)} })`)
  const moved = await run(`const plans = await api.preview(${JSON.stringify(messy)})
    await api.apply(plans.filter((p) => p.kind === 'move'))
    return plans.map((p) => p.to)`)
  const sorted = join(target, 'Quantum Computing', 'Reports', 'Quantum Algorithms Report.txt')
  if (!existsSync(sorted) || existsSync(report))
    throw new Error(`Not sorted as expected: ${JSON.stringify(moved)}`)
  console.log('ok  a folder is sorted')

  const unnamed = join(root, 'unnamed')
  mkdirSync(unnamed)
  writeFileSync(
    join(unnamed, 'scan 1.txt'),
    'Quantum Algorithms Report\nQubits and quantum circuits'
  )
  const byText = await run(
    `return (await api.preview(${JSON.stringify(unnamed)})).map((p) => p.to)`
  )
  if (!byText[0]?.includes('Quantum Computing'))
    throw new Error(`Not read as expected: ${JSON.stringify(byText)}`)
  console.log('ok  a file is sorted by the words inside it')

  await run(`await api.undoAll()`)
  if (!existsSync(report) || existsSync(sorted)) throw new Error('Undo did not put the file back')
  console.log('ok  undo puts the file back')

  await run(`const s = await api.getSettings()
    await api.saveSettings({
      ...s,
      folders: [{ path: ${JSON.stringify(messy)}, enabled: true }],
      autoSort: true,
      paused: false,
      contentSort: false,
      settleSeconds: 1
    })`)
  const slides = join(messy, 'slides.pptx')
  writeFileSync(slides, 'slides')
  await until('a new file is sorted automatically', () =>
    existsSync(join(messy, 'Slides', 'slides.pptx'))
  )
  console.log('ok  a new file is sorted automatically')

  const disk = process.platform === 'darwin' ? '/' : 'C:\\'
  const scan = await run(`const root = ${JSON.stringify(disk)}
    const drive = (await api.driveSpace()).find((d) => d.path === root)
    if (!drive?.total) return 'the disk of this computer is not listed'
    const seen = { files: 0, bytes: 0, wrong: '' }
    const off = api.onSizeProgress((p) => {
      Object.assign(seen, { files: p.files, bytes: p.bytes })
      if (/^\\/(Volumes|System\\/Volumes|dev)(\\/|$)/.test(p.folder)) seen.wrong = p.folder
      if (p.files > 20000) api.stopSizes()
    })
    const end = await api.scanSizes(root).then((l) => l.size, (e) => e.message)
    off()
    if (seen.wrong) return 'counted ' + seen.wrong
    if (seen.files <= 20000 || !seen.bytes) return 'stopped early: ' + JSON.stringify({ seen, end })
    return ''`)
  if (scan) throw new Error(scan)
  console.log(
    'ok  the whole disk can be scanned, full access:',
    await run('return await api.fullAccess()')
  )

  if (shot) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(shot, Buffer.from(data, 'base64'))
  }
  socket.close()
} catch (e) {
  failed = true
  console.error(e)
} finally {
  const closed = new Promise((r) => child.once('exit', r))
  if (child.exitCode === null && child.kill()) await closed
  await wait(500)
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
