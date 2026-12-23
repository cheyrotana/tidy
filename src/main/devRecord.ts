import { app, type BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { EVENTS } from '../shared/ipc'
import type { Tidy } from './engine/tidy'

const frames = !app.isPackaged ? process.env['TIDY_RECORD'] : undefined

export async function record(win: BrowserWindow, tidy: Tidy): Promise<void> {
  if (!frames) return
  mkdirSync(frames, { recursive: true })
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code) as Promise<T>
  const click = (test: string): Promise<boolean> =>
    js(
      `(() => { const b = [...document.querySelectorAll('button')].find(b => ${test}); if (b) b.click(); return !!b })()`
    )
  const text = (): Promise<string> =>
    js(
      `[document.body.innerText, ...[...document.querySelectorAll('button')].map(b => b.ariaLabel)].join('\\n')`
    )
  const go = (screen: string): void => win.webContents.send(EVENTS.navigate, screen)
  const until = async (ok: () => Promise<boolean>, ms = 20000): Promise<void> => {
    const end = Date.now() + ms
    while (!(await ok()) && Date.now() < end) await wait(250)
  }
  const caption = (t: string, step: string): Promise<unknown> =>
    js(`(() => {
      let c = document.getElementById('demo-caption')
      if (!c) {
        c = document.createElement('div')
        c.id = 'demo-caption'
        c.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:9999;background:#1c241f;color:#f1cd75;padding:12px 22px;border-radius:12px;font:600 17px sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.5);display:flex;gap:12px;align-items:center;max-width:900px'
        document.body.appendChild(c)
      }
      c.innerHTML = '<span style="font:700 13px sans-serif;background:#f1cd75;color:#1c241f;border-radius:6px;padding:2px 8px">${step}</span><span>' + ${JSON.stringify(t)} + '</span>'
    })()`)

  await new Promise<void>((r) =>
    win.webContents.isLoading() ? win.webContents.once('did-finish-load', () => r()) : r()
  )
  await js(`localStorage.setItem('tidy.guide.seen', '1')`)
  await wait(1200)

  let n = 0
  let recording = true
  const loop = (async () => {
    while (recording) {
      const img = await win.webContents.capturePage()
      writeFileSync(join(frames, `frame_${String(n++).padStart(5, '0')}.jpg`), img.toJPEG(82))
      await wait(90)
    }
  })()

  const dl = tidy.settings.folders[0].path
  const drive = join(dirname(dirname(dl)), 'drive')

  await caption('First start: Tidy moves nothing until you say so.', '1/9')
  await wait(3500)
  await click(`(b.ariaLabel || b.textContent).includes('Start using Tidy')`)
  await wait(1500)
  await tidy.saveSettings({
    ...tidy.settings,
    autoSort: true,
    settleSeconds: 1,
    topics: [
      { name: 'Networking', keywords: ['network', 'osi', 'tcp', 'router'] },
      { name: 'Database', keywords: ['sql', 'database', 'query'] }
    ]
  })
  await wait(1500)

  await caption('Downloads is a mess: dozens of files Tidy found a place for.', '2/9')
  await wait(4000)
  await click(`(b.ariaLabel || b.textContent).trim() === 'Sort them'`)
  await until(async () => /Sort \d+ files/.test(await text()))
  await caption('Each file and where it goes, worked out from what is written inside.', '3/9')
  await wait(3000)
  await js(`document.querySelector('main').scrollBy({ top: 420, behavior: 'smooth' })`)
  await wait(2500)
  await click(`/^Sort \\d+ files?$/.test((b.ariaLabel || b.textContent).trim())`)
  await wait(1800)
  go('home')
  await caption('One press, all sorted. Every file can be opened, moved or undone.', '4/9')
  await wait(4000)

  await caption('New downloads are sorted by themselves as they arrive.', '5/9')
  await wait(1200)
  writeFileSync(
    join(dl, 'Networking Lab 4.txt'),
    'Lab 4: configure the router, check TCP on the network.'
  )
  await wait(2600)
  writeFileSync(join(dl, 'receipt-55.txt'), 'Receipt. Payment received, thank you. Receipt no 55.')
  await wait(2600)
  writeFileSync(join(dl, 'SQL practice sheet.txt'), 'Exercise: write a SQL query for the database.')
  await wait(3200)

  await caption('Made a mistake? Ctrl+Z puts it back.', '6/9')
  await wait(1500)
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Z', modifiers: ['control'] })
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Z', modifiers: ['control'] })
  await wait(3500)

  await caption('Free up space: exact copies, old versions, empty folders.', '7/9')
  go('space')
  await wait(1200)
  await click(`(b.ariaLabel || b.textContent).includes('Look in my usual folders')`)
  await until(async () => (await text()).includes('Clean up'))
  await wait(3500)
  await click(`(b.ariaLabel || b.textContent).trim().startsWith('Clean up')`)
  await wait(3000)

  await caption(
    'Sort a whole drive into the folders it already has. Programs and code stay put.',
    '8/9'
  )
  process.env['TIDY_PICK'] = drive
  go('drive')
  await wait(1200)
  await click(`(b.ariaLabel || b.textContent).includes('Choose a drive or folder')`)
  await until(async () => /Sort \d+ files?/.test(await text()))
  await wait(4000)
  await click(`/^Sort \\d+ files?$/.test((b.ariaLabel || b.textContent).trim())`)
  await wait(3000)

  await caption('Find any file by its name or by what is written inside it.', '9/9')
  go('home')
  await tidy.search.build(tidy.searchRoots())
  await wait(1000)
  await click(`b.getAttribute('aria-label') === 'Find a file (Ctrl+K)'`)
  await wait(700)
  for (const ch of 'invoice toyota') {
    win.webContents.insertText(ch)
    await wait(110)
  }
  await wait(3500)
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
  await caption('Nothing is ever deleted for good. That is Tidy.', 'end')
  await wait(3000)

  recording = false
  await loop
  app.exit(0)
}
