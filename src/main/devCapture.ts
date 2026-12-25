// Development only (never in the installed app): run Tidy against a fake home folder and
// save a screenshot of every screen, to check the UI without touching real files.
//
//   TIDY_SANDBOX=<dir>   use <dir>/home/... instead of the real Downloads, Desktop, ...
//   TIDY_CAPTURE=<dir>   also walk through the screens, write PNGs there, then quit
import { app, type BrowserWindow } from 'electron'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { EVENTS } from '../shared/ipc'
import type { KnownFolders } from './engine/template'
import type { Tidy } from './engine/tidy'

export const sandbox = !app.isPackaged ? process.env['TIDY_SANDBOX'] : undefined
const captureDir = !app.isPackaged ? process.env['TIDY_CAPTURE'] : undefined

export function sandboxFolders(dir: string): KnownFolders {
  const at = (n: string): string => {
    const p = join(dir, 'home', n)
    mkdirSync(p, { recursive: true })
    return p
  }
  return {
    home: join(dir, 'home'),
    downloads: at('Downloads'),
    desktop: at('Desktop'),
    documents: at('Documents'),
    pictures: at('Pictures'),
    videos: at('Videos'),
    music: at('Music')
  }
}

/** In the sandbox the "Recycle Bin" is a folder, so test files never reach the real one. */
export async function sandboxTrash(dir: string, file: string): Promise<void> {
  const bin = join(dir, 'recycle-bin')
  mkdirSync(bin, { recursive: true })
  renameSync(file, join(bin, `${Date.now()}-${basename(file)}`))
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export async function capture(win: BrowserWindow, tidy: Tidy): Promise<void> {
  if (!captureDir) return
  mkdirSync(captureDir, { recursive: true })
  win.webContents.setBackgroundThrottling(false)
  const shot = async (name: string): Promise<void> => {
    await wait(900)
    win.webContents.invalidate()
    await wait(150)
    const img = await win.webContents.capturePage()
    writeFileSync(join(captureDir, `${name}.png`), img.toPNG())
  }
  const js = (code: string): Promise<unknown> => win.webContents.executeJavaScript(code)
  const go = (screen: string): void => win.webContents.send(EVENTS.navigate, screen)

  await new Promise<void>((r) =>
    win.webContents.isLoading() ? win.webContents.once('did-finish-load', () => r()) : r()
  )
  const click = (test: string): Promise<unknown> =>
    js(`[...document.querySelectorAll('button')].find(b => ${test})?.click()`)

  await wait(3000)
  await shot('1-welcome')
  await wait(1500)
  await shot('1b-welcome-later')
  // Screens only: the guide has its own shots in the end-to-end run.
  await js(`localStorage.setItem('tidy.guide.seen', '1')`)
  // Finish the welcome screen the way a user would.
  await click(`b.ariaLabel === 'Start using Tidy'`)
  await wait(500)
  go('preview')
  for (let n = 0; n < 40; n++) {
    if (
      await js(
        `/Sort \\d+ file/.test([...document.querySelectorAll('button')].map(b => b.ariaLabel).join())`
      )
    )
      break
    await wait(250)
  }
  await js(`[...document.querySelectorAll('main .check')].slice(1, 3).forEach((c) => c.click())`)
  await shot('2-tidy-now')
  await js(`[...document.querySelectorAll('main .check')].slice(1, 3).forEach((c) => c.click())`)
  await click(`/^Sort \\d+ file/.test((b.ariaLabel || b.textContent).trim())`)
  await wait(100)
  await shot('2b-sorting')
  await wait(2600)
  await shot('3-tidy-now-done')
  go('home')
  await shot('4-home')
  await js(
    `document.querySelector('button[aria-label="Choose a folder…"]').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))`
  )
  await shot('4a-tooltip')
  await js(`document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))`)
  await click(`b.getAttribute('aria-label') === 'How to use Tidy'`)
  await shot('4b-guide')
  await click(`b.getAttribute('aria-label') === 'Close the guide'`)
  await click(`b.ariaLabel?.startsWith('Put back everything')`)
  await shot('4c-ask')
  await click(`b.ariaLabel === 'Yes, put back everything'`)
  await wait(900)
  await shot('4d-back')
  await click(`b.ariaLabel === 'Find a file (Ctrl+K)'`)
  await wait(300)
  win.webContents.insertText('zzqq')
  await wait(600)
  await shot('4e-search-none')
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
  go('space')
  await shot('5-space')
  const disk = join(captureDir, '..', 'Drive D')
  const fill = (rel: string, mb: number): void => {
    mkdirSync(dirname(join(disk, rel)), { recursive: true })
    writeFileSync(join(disk, rel), Buffer.alloc(mb * 1024 * 1024, 1))
  }
  for (const [rel, mb] of [
    ['Games/world.dat', 48],
    ['Videos/trip.mp4', 26],
    ['Pictures/album.zip', 17],
    ['Projects/build.bin', 12],
    ['Music/mix.mp3', 8],
    ['backup.zip', 7],
    ['School/slides.pptx', 5],
    ['setup.exe', 3],
    ['notes.pdf', 1],
    ['$Recycle.Bin/old cache.bin', 40],
    ['AppLocal/.dartServer/.analysis-driver/cache.bin', 24]
  ] as const)
    fill(rel, mb)
  await click(`b.textContent === 'Sizes'`)
  await shot('5s-drives')
  await click(`b.ariaLabel === 'Look inside Drive D'`)
  await wait(1200)
  await shot('5t-sizes')
  await click(`(b.ariaLabel || b.textContent).trim() === 'Biggest files'`)
  await wait(1500)
  await click(`b.textContent.includes('App caches')`)
  await shot('5u-delete')
  process.env['TIDY_PICK'] = join(captureDir, 'not-there')
  go('drive')
  await wait(300)
  await shot('5b-drive')
  await click(`b.ariaLabel === 'Choose a drive or folder…'`)
  await shot('5c-error')
  go('rules')
  await wait(300)
  await js(
    `(() => { const el = document.querySelector('#tester-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Essay.pdf'); el.dispatchEvent(new Event('input', { bubbles: true })) })()`
  )
  await shot('6a-rules')
  await js(`(async () => {
    const row = [...document.querySelectorAll('main button')].filter((b) => (b.ariaLabel || '').startsWith('Edit '))[0]
    const b = row.getBoundingClientRect(), y = b.top + 30
    const at = (type, y, on) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientY: y }))
    at('pointerdown', y, row)
    for (let i = 1; i <= 10; i++) { at('pointermove', y + i * 19, window); await new Promise((r) => setTimeout(r, 16)) }
  })()`)
  await shot('6b-dragging')
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  await wait(400)
  await click(`(b.ariaLabel || '').startsWith('Edit ')`)
  await shot('6-rules')
  go('settings')
  await shot('7-settings')
  await js(`document.querySelector('main').scrollTo(0, 9999)`)
  await shot('7b-settings-end')
  await click(`(b.ariaLabel || b.textContent).startsWith('Document types')`)
  await shot('7c-types')
  await click(`b.ariaLabel === 'Back to Settings'`)
  await wait(200)
  await click(`(b.ariaLabel || b.textContent).startsWith('Topics')`)
  await shot('7d-topics')
  await click(`b.ariaLabel === 'Add a topic'`)
  await shot('7e-topic-new')
  const midway = async (name: string): Promise<void> => {
    await js(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 90 }); r() })))`
    )
    await shot(name)
    await js(`document.getAnimations().forEach((a) => a.play())`)
    await wait(600)
  }
  await click(`b.ariaLabel === 'Back to Settings'`)
  await midway('7f-back-midway')
  await click(`b.textContent === 'Free up space'`)
  await midway('7g-page-midway')
  await tidy.saveSettings({ ...tidy.settings, autoSort: true, mode: 'ask' })
  const inbox = tidy.settings.folders[0].path
  writeFileSync(join(inbox, 'Assignment 3 brief.docx'), 'brief')
  writeFileSync(join(inbox, 'IMG_2041.jpg'), 'img')
  writeFileSync(join(inbox, 'Week 12 slides.pptx'), 'slides')
  writeFileSync(join(inbox, 'lab-report.pdf'), 'pdf')
  await wait(tidy.settings.settleSeconds * 1000 + 1500)
  go('rules')
  await wait(200)
  go('home')
  await shot('8-home-waiting')
  await click(`b.ariaLabel === 'Leave them'`)
  await shot('9-home-left')
  win.setSize(860, 640)
  await shot('10-home-narrow')
  go('home')
  await shot('11-home-narrow')
  go('rules')
  await shot('12-rules-narrow')
  app.exit(0)
}

const e2eReport = !app.isPackaged ? process.env['TIDY_E2E'] : undefined
const e2ePart = process.env['TIDY_E2E_PART']
/** Notifications shown during a sandbox run, so the end-to-end check can see them. */
export const sandboxNotes: string[] = []

/**
 * Development only: drive the real window like a user would and check the files on disk
 * after each step. Writes a JSON report to TIDY_E2E, then quits.
 */
export async function endToEnd(
  win: BrowserWindow,
  tidy: Tidy,
  hasTray: () => boolean
): Promise<void> {
  if (!e2eReport) return
  // A covered window is slowed down and a real mouse over it drags things: both fail checks at random.
  win.webContents.setBackgroundThrottling(false)
  win.setIgnoreMouseEvents(true)
  const eventually = async (ok: () => boolean): Promise<boolean> => {
    const end = Date.now() + 6000
    while (!ok() && Date.now() < end) await wait(100)
    return ok()
  }
  const steps: { step: string; ok: boolean; detail?: string }[] = []
  const check = (step: string, ok: boolean, detail?: string): void => {
    steps.push({ step, ok, detail })
  }
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code) as Promise<T>
  const click = (test: string, within = 'document'): Promise<boolean> =>
    js(
      `(() => { const b = [...${within}.querySelectorAll('button')].find(b => ${test}); if (b) b.click(); return !!b })()`
    )
  const clickSoon = async (test: string): Promise<boolean> => {
    const end = Date.now() + 6000
    while (!(await click(test))) {
      if (Date.now() > end) return false
      await wait(100)
    }
    return true
  }
  const text = (): Promise<string> =>
    js(
      `[document.body.innerText, ...[...document.querySelectorAll('button')].map(b => b.ariaLabel)].join('\\n')`
    )
  const go = (screen: string): void => win.webContents.send(EVENTS.navigate, screen)
  const settle = (): Promise<void> => wait(tidy.settings.settleSeconds * 1000 + 2500)
  const { existsSync, readdirSync, readFileSync } = await import('node:fs')
  const dl = tidy.settings.folders[0].path

  try {
    await new Promise<void>((r) =>
      win.webContents.isLoading() ? win.webContents.once('did-finish-load', () => r()) : r()
    )
    await wait(1200)
    if (e2ePart !== '2') {
      check('welcome screen shows', (await text()).includes('Which folders get messy?'))
      check('nothing moved before setup', existsSync(join(dl, 'Old notes.pdf')))
      check('tray icon created', hasTray())

      check(
        'automatic sorting is off until chosen',
        !tidy.settings.autoSort && tidy.status().watching.length === 0
      )
      await js(
        `document.querySelector('[role=switch][aria-label="Sort new files automatically"]').click()`
      )
      await wait(300)
      check(
        'press Start',
        await click(`(b.ariaLabel || b.textContent).includes('Start using Tidy')`)
      )
      await wait(1200)
      check('home shows after setup', /recently sorted/i.test(await text()))
      check('setup saved, not paused', tidy.settings.paused === false)

      // The guide opens by itself the first time, walks across screens, and closes.
      const snap = async (name: string): Promise<void> => {
        await wait(700)
        writeFileSync(
          join(dirname(e2eReport), `${name}.png`),
          (await win.webContents.capturePage()).toPNG()
        )
      }
      check('guide opens after setup', (await text()).includes('1 of 4'))
      await snap('guide-1')
      for (let n = 0; n < 2; n++) {
        await click(`(b.ariaLabel || b.textContent).trim() === 'Next'`)
        await wait(350)
      }
      const t5 = await text()
      check('guide moves on to search', t5.includes('3 of 4') && t5.includes('Find any file'))
      await snap('guide-5')
      check('guide closes', await click(`b.getAttribute('aria-label') === 'Close the guide'`))
      await wait(400)
      check('guide gone after closing', !(await text()).includes('of 4'))
      go('home')
      await wait(800)

      // A new download while the app is open, in "file it right away" mode.
      writeFileSync(join(dl, 'week1-notes.pdf'), 'new download')
      await settle()
      const filed = join(dl, 'PDFs', 'week1-notes.pdf')
      check(
        'new download filed automatically',
        existsSync(filed) && !existsSync(join(dl, 'week1-notes.pdf'))
      )
      await wait(4500)
      check(
        'notification shown',
        sandboxNotes.some((n) => n.includes('week1-notes.pdf')),
        sandboxNotes.join(' | ')
      )
      {
        const t = await text()
        check('home lists it under Recently sorted', t.includes('week1-notes.pdf'), t.slice(0, 900))
      }

      // Undo from the window.
      const undone = await js<boolean>(`(() => {
      const li = [...document.querySelectorAll('li')].find(l => l.innerText.includes('week1-notes.pdf'))
      const b = li && [...li.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || '').startsWith('Put back'))
      if (b) b.click(); return !!b })()`)
      check('press Put back in the window', undone)
      await wait(800)
      check('undo put the file back', existsSync(join(dl, 'week1-notes.pdf')) && !existsSync(filed))
      await settle()
      check('file put back is left alone', existsSync(join(dl, 'week1-notes.pdf')))

      // Telegram saves into Downloads\Telegram Desktop: watched too, filed like Downloads.
      const tg = join(dl, 'Telegram Desktop')
      check(
        'Telegram Desktop is watched',
        tidy.status().apps.some((a) => a.toLowerCase() === tg.toLowerCase())
      )
      writeFileSync(join(tg, 'from telegram.zip'), 'tg')
      await settle()
      check('a Telegram download is filed', existsSync(join(dl, 'Archives', 'from telegram.zip')))

      const zips = join(dirname(dl), 'Documents', 'Zips')
      mkdirSync(zips, { recursive: true })
      process.env['TIDY_PICK'] = zips
      go('home')
      await wait(800)
      check(
        'press Put it somewhere else',
        await click(`b.getAttribute('aria-label') === 'Put it somewhere else… (Tidy learns)'`)
      )
      await wait(1200)
      check('file moved where you chose', existsSync(join(zips, 'from telegram.zip')))
      check(
        'Tidy learned it',
        tidy.settings.learned.some((l) => l.folder === zips)
      )

      // Tidy now on files that were already there.
      go('preview')
      await wait(1500)
      check('Tidy now lists existing files', (await text()).includes('Old notes.pdf'))
      check(
        'press Sort N files',
        await click(`/^Sort \\d+ files?$/.test((b.ariaLabel || b.textContent).trim())`)
      )
      await wait(1500)
      check(
        'existing files filed',
        readdirSync(join(dl, 'PDFs')).filter((f) => f.startsWith('Old notes')).length === 1 &&
          existsSync(join(dl, 'Installers', 'setup.exe')),
        JSON.stringify({
          top: readdirSync(dl),
          pdfs: existsSync(join(dl, 'PDFs')) ? readdirSync(join(dl, 'PDFs')) : null
        })
      )
      const bin = join(dirname(dl), '..', 'recycle-bin')
      check(
        'exact copy went to the bin, not kept twice',
        existsSync(bin) && readdirSync(bin).some((f) => f.includes('Old notes'))
      )
      check('half-finished download left alone', existsSync(join(dl, 'film.mp4.crdownload')))

      // Edit a rule in the window: it saves by itself.
      go('rules')
      await wait(800)
      check(
        'pages move when you switch',
        await js<boolean>(
          `(async () => { const nav = (t) => [...document.querySelectorAll('nav button')].find((b) => b.textContent.startsWith(t)).click(); nav('Settings'); await new Promise((r) => setTimeout(r, 40)); const moving = document.getAnimations().some((a) => a.animationName === 'page-in'); nav('Rules'); return moving })()`
        )
      )
      await wait(800)
      check('press Edit on a rule', await click(`(b.ariaLabel || '').startsWith('Edit ')`))
      await wait(300)
      await js(
        `(() => { const el = document.querySelector('input[id$="-name"]:not(#tester-name)'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, 'Screens by month (edited)'); el.dispatchEvent(new Event('input', { bubbles: true })) })()`
      )
      await wait(1800)
      const saved = JSON.parse(
        readFileSync(join(dirname(dl), '..', 'data', 'settings.json'), 'utf8')
      )
      check(
        'rule edit saved to disk',
        saved.rules[0].name === 'Screens by month (edited)',
        saved.rules[0].name
      )

      const savedOrder = (): string[] =>
        JSON.parse(
          readFileSync(join(dirname(dl), '..', 'data', 'settings.json'), 'utf8')
        ).rules.map((r: { id: string }) => r.id)
      const order = savedOrder()
      const swapped = [order[1], order[0], ...order.slice(2)].join()
      await click(`b.ariaExpanded === 'true' && (b.ariaLabel || '').startsWith('Edit ')`)
      await wait(300)
      const pull = (to: number): Promise<boolean> =>
        js<boolean>(`(async () => {
          const pause = (ms) => new Promise((r) => setTimeout(r, ms))
          const starts = (t) => [...document.querySelectorAll('main button')].filter((b) => (b.ariaLabel || '').startsWith(t))
          const row = starts('Edit ')[${to ? 0 : 1}]
          const mid = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2 }
          const from = mid(row), goal = mid(starts('Edit ')[${to}])
          const at = (type, y, on) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientY: y }))
          at('pointerdown', from, row)
          for (let i = 1; i <= 8; i++) { at('pointermove', from + ((goal - from) * i) / 8, window); await pause(16) }
          const stuck = Math.abs(mid(row) - goal) < 4
          at('pointerup', goal, window)
          return stuck
        })()`)
      check('a dragged rule stays under the pointer', await pull(1))
      await wait(500)
      check(
        'dragging a rule changes the order',
        await eventually(() => savedOrder().join() === swapped)
      )
      check('dragging up works too', await pull(0))
      check(
        'dragged back to where it was',
        await eventually(() => savedOrder().join() === order.join())
      )
      await js(
        `[...document.querySelectorAll('button')].filter((b) => (b.ariaLabel || '').startsWith('Move '))[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`
      )
      check('arrow keys move a rule', await eventually(() => savedOrder().join() === swapped))
      await js(
        `[...document.querySelectorAll('button')].filter((b) => (b.ariaLabel || '').startsWith('Move '))[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))`
      )
      check('arrow keys move it back', await eventually(() => savedOrder().join() === order.join()))

      const rulesBefore = tidy.settings.rules
      await js(`(async () => {
        const s = await window.api.getSettings()
        const extra = Array.from({ length: 24 }, (_, i) => ({ ...s.rules[0], id: 'long-' + i, name: 'Long ' + i }))
        await window.api.saveSettings({ ...s, rules: [...extra, ...s.rules] })
      })()`)
      go('home')
      await wait(600)
      go('rules')
      await wait(900)
      const hold = (id: string, edge: 'top' | 'bottom', key = ''): Promise<string> =>
        js<string>(`(async () => {
          const pause = (ms) => new Promise((r) => setTimeout(r, ms))
          const main = document.querySelector('main')
          const row = [...document.querySelectorAll('main button')].find((b) => b.ariaLabel === 'Edit ${id}')
          row.scrollIntoView({ block: 'center' })
          await pause(100)
          const mid = () => { const b = row.getBoundingClientRect(); return b.top + b.height / 2 }
          const view = main.getBoundingClientRect()
          const from = mid(), goal = ${edge === 'top'} ? view.top + 30 : view.bottom - 30
          const before = main.scrollTop
          const at = (type, y, on) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientY: y }))
          at('pointerdown', from, row)
          for (let i = 1; i <= 8; i++) { at('pointermove', from + ((goal - from) * i) / 8, window); await pause(16) }
          await pause(250)
          const during = main.scrollTop
          const stuck = Math.abs(mid() - goal)
          let last = -1
          const until = Date.now() + 8000
          while (last !== main.scrollTop && Date.now() < until) { last = main.scrollTop; await pause(120) }
          if ('${key}') window.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}' }))
          at('pointerup', goal, window)
          return JSON.stringify({ before, during, stuck, end: last, max: main.scrollHeight - main.clientHeight })
        })()`)
      const longOrder = savedOrder().join()
      const down = JSON.parse(await hold('Long 0', 'bottom'))
      check(
        'dragging near the bottom scrolls a long list to its end',
        down.during > down.before && down.end >= down.max - 2,
        JSON.stringify(down)
      )
      check('the rule stays under the pointer while scrolling', down.stuck < 4, `${down.stuck}`)
      check(
        'a rule dropped after scrolling lands far down',
        await eventually(() => savedOrder().indexOf('long-0') >= 20),
        `${savedOrder().indexOf('long-0')}`
      )
      await wait(400)
      const up = JSON.parse(await hold('Long 0', 'top'))
      check(
        'dragging near the top scrolls back up',
        up.during < up.before && up.end === 0,
        JSON.stringify(up)
      )
      await eventually(() => savedOrder().indexOf('long-0') <= 1)
      check(
        'and the rule comes back near the start',
        savedOrder().indexOf('long-0') <= 1,
        `${savedOrder().indexOf('long-0')}, was ${longOrder.split(',').indexOf('long-0')}`
      )
      await wait(400)
      const kept = savedOrder().join()
      await hold('Long 5', 'bottom', 'Escape')
      await wait(1500)
      check('Esc while dragging puts the rule back', savedOrder().join() === kept)
      await js(
        `(async () => { const s = await window.api.getSettings(); await window.api.saveSettings({ ...s, rules: ${JSON.stringify(rulesBefore)} }) })()`
      )

      // Switch to "Ask me first" in Settings, then a new file waits.
      go('settings')
      await wait(800)
      await js(
        `[...document.querySelectorAll('[role=radio]')].find((b) => b.textContent === 'Ask me first').click()`
      )
      await wait(800)
      check('setting changed from the window', tidy.settings.mode === 'ask')
      await click(`(b.ariaLabel || b.textContent).startsWith('Topics')`)
      await wait(300)
      await click(`b.ariaLabel === 'Add a topic'`)
      await wait(300)
      await js(
        `(() => { const el = document.querySelector('main input[aria-label="Name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Zebra studies'); el.dispatchEvent(new Event('input', { bubbles: true })) })()`
      )
      await wait(200)
      await js(
        `document.querySelector('main input[aria-label="Name"]').dispatchEvent(new FocusEvent('focusout', { bubbles: true }))`
      )
      check(
        'a topic added in the window is saved',
        await eventually(() => tidy.settings.topics.some((t) => t.name === 'Zebra studies'))
      )
      writeFileSync(join(dl, 'cv-draft.docx'), 'cv')
      await settle()
      check(
        'ask mode: new file waits',
        existsSync(join(dl, 'cv-draft.docx')) && tidy.inbox().length === 1
      )
      go('home')
      await wait(1000)
      check('home says a file is waiting', (await text()).includes('Waiting for your yes'))
      check(
        'no separate waiting page',
        await js<boolean>(
          `![...document.querySelectorAll('nav button')].some((b) => b.textContent.includes('Waiting'))`
        )
      )
      check('the waiting file is listed', (await text()).includes('cv-draft.docx'))
      check(
        'press Sort 1 file',
        await click(`/^Sort 1 file$/.test((b.ariaLabel || b.textContent).trim())`)
      )
      await wait(1200)
      check('waiting file filed', existsSync(join(dl, '..', 'Documents', 'CVs', 'cv-draft.docx')))
    }
    if (e2ePart === '1') return
    if (e2ePart === '2') {
      await js(`localStorage.setItem('tidy.guide.seen', '1')`)
      await js(
        `document.querySelector('[role=switch][aria-label="Sort new files automatically"]').click()`
      )
      await wait(300)
      await click(`b.ariaLabel === 'Start using Tidy'`)
      await wait(1200)
      await tidy.saveSettings({ ...tidy.settings, mode: 'ask' })
    }

    // Sort a whole (pretend) drive: choose it, look through it, file, keep watching.
    const drive = join(dirname(dirname(dl)), 'drive')
    const make = (rel: string, body = 'x'): void => {
      mkdirSync(dirname(join(drive, rel)), { recursive: true })
      writeFileSync(join(drive, rel), body)
    }
    make('School/Y4/Networking/Lectures/lecture 1.txt', 'osi')
    make('Games/Some Game/game.exe')
    make('Projects/App/package.json', '{}')
    make('Projects/App/README.pdf')
    make('Downloads/Networking Lab 3.txt', 'lab')
    for (let i = 10; i < 32; i++) make(`Downloads/Networking Lab ${i}.txt`, `lab number ${i}`)
    for (let i = 10; i < 30; i++) make(`Downloads/Networking lecture ${i}.txt`, `osi part ${i}`)
    process.env['TIDY_PICK'] = drive
    go('home')
    await wait(600)
    check(
      'press the Drive tile',
      await js<boolean>(
        `(() => { const t = [...document.querySelectorAll('[role=tab]')].find((b) => b.textContent === 'Drive'); t?.click(); return !!t })()`
      )
    )
    const driveUntil = Date.now() + 5000
    while (!(await text()).includes('Sort a drive') && Date.now() < driveUntil) await wait(200)
    check('drive screen opens', (await text()).includes('Sort a drive'))
    check(
      'choose the drive',
      await click(`(b.ariaLabel || b.textContent).includes('Choose a drive or folder')`)
    )
    const until = Date.now() + 20000
    while (!/Sort \d+ files?/.test(await text()) && Date.now() < until) await wait(300)
    const t = await text()
    check(
      'drive looked through',
      t.includes('to sort') && t.includes('Left alone'),
      t.slice(0, 600)
    )
    await wait(500)
    writeFileSync(
      join(dirname(e2eReport), 'drive.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    check(
      'file the drive',
      await click(`/^Sort \\d+ files?$/.test((b.ariaLabel || b.textContent).trim())`)
    )
    await wait(700)
    check(
      'the belt runs while a drive is sorted',
      await js<boolean>(`!!document.querySelector('[data-sorting=belt]')`)
    )
    writeFileSync(
      join(dirname(e2eReport), 'belt.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    const seen = JSON.parse(
      await js<string>(`(async () => {
        const out = []
        const until = Date.now() + 12000
        for (;;) {
          const box = document.querySelector('[data-sorting=belt]')
          if (!box || Date.now() > until) break
          const [done, total] = box.querySelector('h2').textContent.replace(/[^0-9 ]/g, ' ').trim().split(/ +/).map(Number)
          const bins = [...box.querySelectorAll('[data-bin]')].map((b) => [b.querySelector('span').textContent, Number(b.querySelector('b').textContent)])
          const riding = [...box.querySelectorAll('[data-tile]')]
            .filter((t) => t.style.opacity === '1')
            .map((t) => new DOMMatrix(getComputedStyle(t).transform))
            .filter((m) => Math.abs(m.f - 68) < 1)
            .map((m) => m.e)
            .sort((a, b) => a - b)
          const gap = Math.min(...riding.slice(1).map((x, i) => x - riding[i]), 999)
          out.push({ done, total, bins, gap })
          await new Promise((r) => setTimeout(r, 60))
        }
        return JSON.stringify(out)
      })()`)
    ) as { done: number; total: number; bins: [string, number][]; gap: number }[]
    const last = seen[seen.length - 1]
    const beltLog = JSON.stringify({ frames: seen.length, first: seen[0], last })
    check('the belt carries many files', last?.total >= 40 && last.bins.length >= 2, beltLog)
    check(
      'the belt count only goes up, to the full total',
      seen.every((f, i) => !i || f.done >= seen[i - 1].done) && last?.done === last?.total,
      beltLog
    )
    const closest = Math.min(...seen.map((f) => f.gap))
    check('files on the belt never touch', closest > 48 && closest < 999, `${closest}`)
    const onDisk = (name: string): number =>
      readdirSync(join(drive, 'School', 'Y4', 'Networking', name)).filter((f) =>
        /^Networking /.test(f)
      ).length
    check(
      'each folder on the belt ends on what is really in it',
      last?.bins.every(([name, n]) => onDisk(name) === n),
      beltLog
    )
    check(
      'lab filed into the existing Networking folder',
      existsSync(join(drive, 'School', 'Y4', 'Networking', 'Labs', 'Networking Lab 3.txt'))
    )
    check('code project left alone', existsSync(join(drive, 'Projects', 'App', 'README.pdf')))
    check(
      'drive is watched afterwards',
      await eventually(() =>
        tidy.settings.folders.some((f) => f.drive && f.path.toLowerCase() === drive.toLowerCase())
      )
    )
    // Watching starts only once the settings are on the disk; a file made before that counts as old.
    await wait(1000)
    make('Downloads/Networking Lab 4.txt', 'lab four')
    await settle()
    await wait(1500)
    // "Ask me first" is still on from earlier: it waits, headed the right way.
    const lab4 = join(drive, 'School', 'Y4', 'Networking', 'Labs', 'Networking Lab 4.txt')
    const waiting = tidy.inbox().find((x) => x.plan.file.name === 'Networking Lab 4.txt')
    check(
      'new file on the drive is headed the same way',
      waiting?.plan.kind === 'move' && waiting.plan.to.toLowerCase() === lab4.toLowerCase(),
      JSON.stringify(waiting?.plan)
    )
    if (waiting) await tidy.apply([waiting.plan])
    check('and filed when you say yes', existsSync(lab4))

    // The whole clean-up undone from its screen.
    check(
      'press Put back this sort',
      await click(`(b.ariaLabel || b.textContent).includes('Put back this sort')`)
    )
    const undoUntil = Date.now() + 15000
    while (!(await text()).includes('put back') && Date.now() < undoUntil) await wait(100)
    check(
      'clean-up undone: the lab is back in Downloads',
      existsSync(join(drive, 'Downloads', 'Networking Lab 3.txt'))
    )
    check('and the undo is reported', (await text()).includes('put back'))
    go('home')
    await wait(600)

    await tidy.search.build(tidy.searchRoots())
    check('open search', await click(`b.getAttribute('aria-label') === 'Find a file (Ctrl+K)'`))
    await wait(400)
    win.webContents.insertText('networking lab')
    await wait(900)
    check('search finds a file by name', (await text()).includes('Networking Lab 3.txt'))
    writeFileSync(
      join(dirname(e2eReport), 'search.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    check(
      'press Show in folder',
      await click(`b.ariaLabel === 'Show in folder'`, `document.querySelector('[role=dialog]')`)
    )
    await wait(900)
    const inFiles = `document.querySelector('[role=dialog][aria-label=Files]')`
    check(
      'the folder opens in Tidy with the file selected',
      await js<boolean>(
        `/Networking Lab/.test(${inFiles}?.querySelector('[aria-current=true]')?.textContent)`
      )
    )
    writeFileSync(
      join(dirname(e2eReport), 'browse.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    await click(`b.ariaLabel === 'Up one folder'`, inFiles)
    await wait(600)
    check(
      'up one folder',
      await js<boolean>(
        `[...${inFiles}.querySelectorAll('li')].some((l) => l.textContent.startsWith('Lectures'))`
      )
    )
    writeFileSync(
      join(dirname(e2eReport), 'browse-up.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await wait(400)
    check('the files close with Esc', await js<boolean>(`!${inFiles}`))
    await js(`document.querySelector('[role=dialog] input').focus()`)
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await wait(400)
    check(
      'search closes with Esc',
      !(await js<boolean>(`!!document.querySelector('[role=dialog][aria-label="Find a file"]')`))
    )

    mkdirSync(join(dl, 'Space test'), { recursive: true })
    writeFileSync(join(dl, 'Space test', 'big notes.txt'), 'identical bytes here')
    writeFileSync(join(dl, 'Space test', 'big notes (1).txt'), 'identical bytes here')
    mkdirSync(join(dl, 'Left empty', 'inner'), { recursive: true })
    go('space')
    await wait(800)
    check('free up space opens', (await text()).includes('Free up space'))
    check(
      'look in watched folders',
      await click(`(b.ariaLabel || b.textContent).includes('Look in my usual folders')`)
    )
    const spaceUntil = Date.now() + 20000
    while (!(await text()).includes('Clean up') && Date.now() < spaceUntil) await wait(300)
    const st = await text()
    check(
      'copies and empty folders found',
      /exact copies/i.test(st) && /empty folders/i.test(st),
      st.slice(0, 500)
    )
    writeFileSync(
      join(dirname(e2eReport), 'space.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    check(
      'press Clean up',
      await click(`(b.ariaLabel || b.textContent).trim().startsWith('Clean up')`)
    )
    await wait(2000)
    check(
      'one copy kept, the extra binned',
      existsSync(join(dl, 'Space test', 'big notes.txt')) !==
        existsSync(join(dl, 'Space test', 'big notes (1).txt'))
    )
    check('empty folder removed', !existsSync(join(dl, 'Left empty')))
    check('freed space reported', (await text()).includes('Freed'))
    const disk = join(dirname(dirname(dl)), 'Drive D')
    mkdirSync(join(disk, 'Films', 'Old'), { recursive: true })
    writeFileSync(join(disk, 'Films', 'Old', 'long film.mp4'), Buffer.alloc(6 << 20, 1))
    mkdirSync(join(disk, '$Recycle.Bin'), { recursive: true })
    writeFileSync(join(disk, '$Recycle.Bin', 'thrown.bin'), Buffer.alloc(9 << 20, 1))
    go('home')
    await wait(600)
    go('space')
    await wait(600)
    await click(`b.textContent === 'Sizes'`)
    await wait(900)
    check('sizes lists the drives', (await text()).includes('Drive D'))
    await click(`b.ariaLabel === 'Look inside Drive D'`)
    await wait(1500)
    check('a scanned drive shows its folders', (await text()).includes('Films, 6.0 MB'))
    await click(`b.ariaLabel === 'Look inside Films'`)
    await wait(600)
    await click(`b.ariaLabel === 'Look inside Old'`)
    await wait(600)
    check('folders open down to the file', (await text()).includes('long film.mp4, 6.0 MB'))
    await click(`(b.ariaLabel || b.textContent).trim() === 'Biggest files'`)
    await wait(1200)
    check('what is still in the bin is shown', /Still in the .*9\.0 MB/s.test(await text()))
    const other = join(dirname(disk), 'Drive E')
    for (let d = 0; d < 150; d++) {
      mkdirSync(join(other, 'Many', `${d}`), { recursive: true })
      for (let f = 0; f < 20; f++) writeFileSync(join(other, 'Many', `${d}`, `${f}.txt`), 'x')
    }
    go('home')
    await wait(500)
    go('space')
    await wait(600)
    await click(`b.textContent === 'Sizes'`)
    await wait(900)
    const away = JSON.parse(
      await js<string>(`(async () => {
        const nav = (t) => [...document.querySelectorAll('nav button')].find((b) => b.textContent.startsWith(t)).click()
        const scanning = () => !!document.querySelector('nav [aria-label="Scanning drives"]')
        ;[...document.querySelectorAll('button')].find((b) => b.ariaLabel === 'Look inside Drive E').click()
        nav('Rules')
        let left = 0
        const until = Date.now() + 10000
        do {
          await new Promise((r) => requestAnimationFrame(r))
          if (scanning() && document.querySelector('nav [aria-current=page]').textContent === 'Rules') left++
        } while (scanning() && Date.now() < until)
        const level = await window.api.openSize(${JSON.stringify(other)})
        return JSON.stringify({ left, still: scanning(), files: level?.files ?? null })
      })()`)
    )
    check(
      'a scan keeps going on another page and finishes',
      away.left > 0 && !away.still && away.files >= 3000,
      JSON.stringify(away)
    )
    check(
      'looking at sizes changes nothing',
      existsSync(join(disk, 'Films', 'Old', 'long film.mp4'))
    )
    go('home')
    await wait(600)

    const picked = join(dirname(dirname(dl)), 'picked')
    mkdirSync(picked, { recursive: true })
    writeFileSync(join(picked, 'holiday.mp4'), 'v')
    process.env['TIDY_PICK'] = picked
    check(
      'choose a folder to sort',
      await click(`(b.ariaLabel || b.textContent).includes('Choose a folder')`)
    )
    await wait(1200)
    check('its files are listed, not moved', existsSync(join(picked, 'holiday.mp4')))
    check(
      'press Sort for that folder',
      await clickSoon(`/^Sort 1 file$/.test((b.ariaLabel || b.textContent).trim())`)
    )
    await wait(1200)
    check(
      'sorted into a named folder in the sort place',
      existsSync(
        join(tidy.status().sortTo, 'Videos', String(new Date().getFullYear()), 'holiday.mp4')
      )
    )
    go('home')
    await wait(600)

    process.env['TIDY_PICK'] = dirname(dirname(dirname(dl)))
    await click(`(b.ariaLabel || b.textContent).includes('Choose a folder')`)
    await wait(1200)
    await click(`b.getAttribute('role') === 'radio' && b.textContent === 'Drive E'`)
    await wait(1200)
    {
      const t = await text()
      check(
        'a refused folder shows only the error',
        t.includes('The demo only opens its own folders') && !t.includes('Reading your files'),
        t.slice(0, 600)
      )
    }
    go('home')
    await wait(600)

    delete process.env['TIDY_PICK']
    mkdirSync(join(dl, 'Pick me'), { recursive: true })
    const picker = `document.querySelector('[role=dialog][aria-label="Choose a folder"]')`
    await click(`b.ariaLabel === 'Choose a folder…'`)
    await wait(900)
    check('the folder window opens in Tidy', await js<boolean>(`!!${picker}`))
    await click(`b.textContent === 'Downloads'`, picker)
    await wait(600)
    writeFileSync(
      join(dirname(e2eReport), 'pick.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    await click(`b.textContent.startsWith('Pick me')`, picker)
    await wait(600)
    await click(`b.ariaLabel === 'New folder'`, picker)
    await wait(300)
    await js(
      `(() => { const el = ${picker}.querySelector('input'); el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Made here'); el.dispatchEvent(new Event('input', { bubbles: true })) })()`
    )
    await wait(200)
    writeFileSync(
      join(dirname(e2eReport), 'pick-new.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    await click(`b.ariaLabel === 'Make the folder'`, picker)
    await wait(600)
    check('a new folder is made in it', existsSync(join(dl, 'Pick me', 'Made here')))
    check('and can be chosen', await click(`b.ariaLabel === 'Choose Made here'`, picker))
    await wait(900)
    check(
      'the chosen folder opens',
      await js<boolean>(
        `!${picker} && document.querySelector('main').innerText.includes('Made here')`
      )
    )
    go('home')
    await wait(600)

    // Pause from the header.
    check('press Pause', await click(`b.getAttribute('aria-label') === 'Pause'`))
    await wait(600)
    writeFileSync(join(dl, 'while-paused.pdf'), 'paused')
    await settle()
    check(
      'paused: nothing is touched',
      tidy.settings.paused && existsSync(join(dl, 'while-paused.pdf')) && tidy.inbox().length === 0
    )
  } catch (e) {
    const seen = await text().catch(() => 'no page')
    check('run finished without a crash', false, `${seen.slice(0, 300)} | ${(e as Error).stack}`)
  } finally {
    writeFileSync(e2eReport, JSON.stringify(steps, null, 2))
    app.exit(0)
  }
}
