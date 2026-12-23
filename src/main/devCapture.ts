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
  const shot = async (name: string): Promise<void> => {
    await wait(900)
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

  await shot('1-welcome')
  // Screens only: the guide has its own shots in the end-to-end run.
  await js(`localStorage.setItem('tidy.guide.seen', '1')`)
  // Finish the welcome screen the way a user would.
  await click(`b.textContent.includes('Show me what it would do')`)
  await shot('2-tidy-now')
  await click(`/^File \\d+ paper/.test(b.textContent.trim())`)
  await wait(1200)
  await shot('3-tidy-now-done')
  go('home')
  await shot('4-desk')
  await js(`document.querySelector('.folder')?.click()`)
  await shot('5-open-folder')
  go('rules')
  await wait(300)
  await click(`b.getAttribute('aria-label') === 'Edit card'`)
  await shot('6-rules')
  go('settings')
  await shot('7-settings')
  await tidy.saveSettings({ ...tidy.settings, mode: 'ask' })
  const inbox = tidy.settings.folders[0].path
  writeFileSync(join(inbox, 'Assignment 3 brief.docx'), 'brief')
  writeFileSync(join(inbox, 'IMG_2041.jpg'), 'img')
  writeFileSync(join(inbox, 'Week 12 slides.pptx'), 'slides')
  writeFileSync(join(inbox, 'lab-report.pdf'), 'pdf')
  await wait(tidy.settings.settleSeconds * 1000 + 1500)
  go('rules')
  await wait(200)
  go('home')
  await shot('8-desk-in-tray')
  app.exit(0)
}

const e2eReport = !app.isPackaged ? process.env['TIDY_E2E'] : undefined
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
  const steps: { step: string; ok: boolean; detail?: string }[] = []
  const check = (step: string, ok: boolean, detail?: string): void => {
    steps.push({ step, ok, detail })
  }
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code) as Promise<T>
  const click = (test: string, within = 'document'): Promise<boolean> =>
    js(
      `(() => { const b = [...${within}.querySelectorAll('button')].find(b => ${test}); if (b) b.click(); return !!b })()`
    )
  const text = (): Promise<string> => js('document.body.innerText')
  const go = (screen: string): void => win.webContents.send(EVENTS.navigate, screen)
  const settle = (): Promise<void> => wait(tidy.settings.settleSeconds * 1000 + 2500)
  const { existsSync, readdirSync, readFileSync } = await import('node:fs')
  const dl = tidy.settings.folders[0].path

  try {
    await new Promise<void>((r) =>
      win.webContents.isLoading() ? win.webContents.once('did-finish-load', () => r()) : r()
    )
    await wait(1200)
    check('welcome screen shows', (await text()).includes('Welcome to Tidy'))
    check('nothing moved before setup', existsSync(join(dl, 'Old notes.pdf')))
    check('tray icon created', hasTray())

    check(
      'automatic sorting is off until chosen',
      !tidy.settings.autoSort && tidy.status().watching.length === 0
    )
    await js(
      `[...document.querySelectorAll('label')].find(l => l.innerText.includes('Sort new files automatically')).click()`
    )
    await wait(300)
    check('press Start', await click(`b.textContent.includes('Start using Tidy')`))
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
    check('guide opens after setup', (await text()).includes('1 of 8'))
    await snap('guide-1')
    for (let n = 0; n < 4; n++) {
      await click(`b.textContent.trim() === 'Next'`)
      await wait(350)
    }
    const t5 = await text()
    check('guide moves to the Rules screen', t5.includes('5 of 8') && t5.includes('Find any file'))
    await snap('guide-5')
    check('guide closes', await click(`b.getAttribute('aria-label') === 'Close the guide'`))
    await wait(400)
    check('guide gone after closing', !(await text()).includes('of 8'))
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
      check('desk lists it under Just filed', t.includes('week1-notes.pdf'), t.slice(0, 900))
    }

    // Undo from the window.
    const undone = await js<boolean>(`(() => {
      const li = [...document.querySelectorAll('li')].find(l => l.innerText.includes('week1-notes.pdf'))
      const b = li && [...li.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || '').startsWith('Undo'))
      if (b) b.click(); return !!b })()`)
    check('press Undo in the window', undone)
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
    check('press Sort N files', await click(`/^Sort \\d+ files?$/.test(b.textContent.trim())`))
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
    check('press Edit on a rule card', await click(`b.getAttribute('aria-label') === 'Edit card'`))
    await wait(300)
    await js(
      `(() => { const el = document.querySelector('input[id$="-name"]:not(#tester-name)'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, 'Screens by month (edited)'); el.dispatchEvent(new Event('input', { bubbles: true })) })()`
    )
    await wait(1800)
    const saved = JSON.parse(readFileSync(join(dirname(dl), '..', 'data', 'settings.json'), 'utf8'))
    check(
      'rule edit saved to disk',
      saved.rules[0].name === 'Screens by month (edited)',
      saved.rules[0].name
    )

    // Switch to "Ask me first" in Settings, then a new file waits in the in-tray.
    go('settings')
    await wait(800)
    await js(
      `[...document.querySelectorAll('label')].find(l => l.innerText.includes('Ask me first'))?.querySelector('input')?.click()`
    )
    await wait(800)
    check('setting changed from the window', tidy.settings.mode === 'ask')
    writeFileSync(join(dl, 'cv-draft.docx'), 'cv')
    await settle()
    check(
      'ask mode: new file waits',
      existsSync(join(dl, 'cv-draft.docx')) && tidy.inbox().length === 1
    )
    go('home')
    await wait(1000)
    check('home says a file is waiting', (await text()).includes('Waiting for your yes'))
    check('press Check them', await click(`b.textContent.trim() === 'Check them'`))
    await wait(900)
    check('the waiting file is listed', (await text()).includes('cv-draft.docx'))
    check('press Sort 1 file', await click(`/^Sort 1 file$/.test(b.textContent.trim())`))
    await wait(1200)
    check('in-tray file filed', existsSync(join(dl, '..', 'Documents', 'CVs', 'cv-draft.docx')))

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
    process.env['TIDY_PICK'] = drive
    go('drive')
    await wait(800)
    check('drive screen opens', (await text()).includes('Sort a whole drive'))
    check('choose the drive', await click(`b.textContent.includes('Choose a drive or folder')`))
    const until = Date.now() + 20000
    while (!(await text()).includes('papers') && Date.now() < until) await wait(300)
    const t = await text()
    check(
      'drive looked through',
      t.includes('to file') && t.includes('Left alone'),
      t.slice(0, 600)
    )
    await wait(500)
    writeFileSync(
      join(dirname(e2eReport), 'drive.png'),
      (await win.webContents.capturePage()).toPNG()
    )
    check('file the drive', await click(`/^File \\d+ papers?$/.test(b.textContent.trim())`))
    await wait(2000)
    check(
      'lab filed into the existing Networking folder',
      existsSync(join(drive, 'School', 'Y4', 'Networking', 'Labs', 'Networking Lab 3.txt'))
    )
    check('code project left alone', existsSync(join(drive, 'Projects', 'App', 'README.pdf')))
    check(
      'drive is watched afterwards',
      tidy.settings.folders.some((f) => f.drive && f.path.toLowerCase() === drive.toLowerCase())
    )
    make('Downloads/Networking Lab 4.txt', 'lab four')
    await settle()
    await wait(1500)
    // "Ask me first" is still on from earlier: it waits in the in-tray, headed the right way.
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
      'press Undo this whole clean-up',
      await click(`b.textContent.includes('Undo this whole clean-up')`)
    )
    await wait(1500)
    check(
      'clean-up undone: the lab is back in Downloads',
      existsSync(join(drive, 'Downloads', 'Networking Lab 3.txt'))
    )
    check('and the undo is reported', (await text()).includes('back where they were'))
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
      await click(`b.textContent.includes('Look in my watched folders')`)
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
    check('press Clean up', await click(`b.textContent.trim().startsWith('Clean up')`))
    await wait(2000)
    check(
      'one copy kept, the extra binned',
      existsSync(join(dl, 'Space test', 'big notes.txt')) !==
        existsSync(join(dl, 'Space test', 'big notes (1).txt'))
    )
    check('empty folder removed', !existsSync(join(dl, 'Left empty')))
    check('freed space reported', (await text()).includes('Freed'))
    go('home')
    await wait(600)

    const picked = join(dirname(dirname(dl)), 'picked')
    mkdirSync(picked, { recursive: true })
    writeFileSync(join(picked, 'holiday.mp4'), 'v')
    process.env['TIDY_PICK'] = picked
    check('choose a folder to sort', await click(`b.textContent.includes('Choose a folder')`))
    await wait(1200)
    check('its files are listed, not moved', existsSync(join(picked, 'holiday.mp4')))
    check('press Sort for that folder', await click(`/^Sort 1 file$/.test(b.textContent.trim())`))
    await wait(1200)
    check(
      'sorted into a named folder in the sort place',
      existsSync(
        join(tidy.status().sortTo, 'Videos', String(new Date().getFullYear()), 'holiday.mp4')
      )
    )
    go('home')
    await wait(600)

    // Pause from the header.
    check('press Pause', await click(`b.textContent.trim() === 'Pause'`))
    await wait(600)
    writeFileSync(join(dl, 'while-paused.pdf'), 'paused')
    await settle()
    check(
      'paused: nothing is touched',
      tidy.settings.paused && existsSync(join(dl, 'while-paused.pdf')) && tidy.inbox().length === 0
    )
  } catch (e) {
    check('run finished without a crash', false, (e as Error).stack)
  }
  writeFileSync(e2eReport, JSON.stringify(steps, null, 2))
  app.exit(0)
}
