import './threads'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray
} from 'electron'
import { existsSync, statSync } from 'original-fs'
import { execFile } from 'node:child_process'
import { access, constants, readdir, realpath, stat, statfs, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import trayIcon from '../../resources/tray.png?asset'
import { CHANNELS, EVENTS, type Screen } from '../shared/ipc'
import { categoryOf, splitName } from '../shared/classify'
import type {
  Category,
  DriveProgress,
  FileLook,
  Plan,
  Rule,
  Settings,
  Suggestion
} from '../shared/types'
import { READABLE, readText, setReader } from './engine/content'
import { asksFirst, fullAccess } from './engine/access'
import { browse, makeFolder } from './engine/browse'
import { countKinds } from './engine/kinds'
import { effectsOf } from './engine/effects'
import { BIN, binOn, isMac, onlineOnly } from './engine/platform'
import { readerIn } from './engine/reader'
import startReader from './engine/readWorker?nodeWorker'
import { recentRecords, runningPrograms } from './engine/records'
import { whyKeep } from './engine/removable'
import { measure, Sizes } from './engine/sizes'
import { stillFits, suggest, type Places } from './engine/suggest'
import { TEMPLATE_TOKENS, type KnownFolders } from './engine/template'
import { Tidy } from './engine/tidy'
import { unsafeFolder } from './engine/unsafe'
import {
  capture,
  endToEnd,
  sandbox,
  sandboxFolders,
  sandboxNotes,
  sandboxTrash
} from './devCapture'
import { record } from './devRecord'
import { applyUpdate, nextUpdate, watchForUpdates } from './updates'

let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let saved = false
const SAVE_MS = 3000
const PICTURED = new Set<Category>(['images', 'screenshots', 'videos', 'pdfs', 'design'])

function showWindow(screen?: Screen): void {
  if (!window) createWindow()
  const w = window!
  if (w.isMinimized()) w.restore()
  w.show()
  w.focus()
  if (screen) {
    const send = (): void => w.webContents.send(EVENTS.navigate, screen)
    if (w.webContents.isLoading()) w.webContents.once('did-finish-load', send)
    else send()
  }
}

function createWindow(show = true): void {
  window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 860,
    minHeight: 540,
    title: 'Tidy',
    show: false,
    autoHideMenuBar: true,
    icon,
    backgroundColor: '#1d2925',
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? {}
      : { titleBarOverlay: { color: '#1d2925', symbolColor: '#e7eadd', height: 44 } }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })
  if (show) window.on('ready-to-show', () => window?.show())
  // Closing the window keeps Tidy running in the tray; Quit is in the tray menu.
  window.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      // Hiding a full-screen window on a Mac leaves a black screen behind.
      if (isMac && window?.isFullScreen()) {
        window.once('leave-full-screen', () => window?.hide())
        window.setFullScreen(false)
      } else window?.hide()
    }
  })
  window.on('closed', () => (window = null))
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function knownFolders(): KnownFolders {
  if (sandbox) return sandboxFolders(sandbox)
  const home = app.getPath('home')
  // Windows has no answer for a standard folder that was removed.
  const get = (name: Exclude<keyof KnownFolders, 'home'>): string => {
    try {
      return app.getPath(name)
    } catch {
      return join(home, name[0].toUpperCase() + name.slice(1))
    }
  }
  return {
    home,
    downloads: get('downloads'),
    desktop: get('desktop'),
    documents: get('documents'),
    pictures: get('pictures'),
    videos: get('videos'),
    music: get('music')
  }
}

async function usualFolders(): Promise<string[]> {
  const known = knownFolders()
  const { downloads, desktop, documents, pictures, videos, music } = known
  const all = [...new Set([downloads, desktop, documents, pictures, videos, music])]
  const there = await Promise.all(
    all.map((p) =>
      stat(p).then(
        (s) => s.isDirectory(),
        () => false
      )
    )
  )
  return all.filter((p, i) => there[i] && !unsafeFolder(p, known))
}

async function offerNativeVersion(): Promise<void> {
  if (!isMac || !app.runningUnderARM64Translation) return
  const { response } = await dialog.showMessageBox({
    message: 'This is Tidy for Intel Macs',
    detail: 'It runs slowly on this Mac. Get the arm64 file instead.',
    buttons: ['Get it', 'Later'],
    cancelId: 1
  })
  if (response === 0) await shell.openExternal('https://github.com/cheyrotana/tidy/releases/latest')
}

const everyFolder = async (): Promise<boolean> => !!sandbox || fullAccess(app.getPath('home'))

async function macVolumes(): Promise<string[]> {
  const names = await readdir('/Volumes', { withFileTypes: true }).catch(() => [])
  // The Mac's own disk is only a link in here.
  const real = names.filter((d) => d.isDirectory() && !/^(\.|com\.apple\.)/.test(d.name))
  return real.map((d) => join('/Volumes', d.name))
}

/** Places to sort into. A Mac's own disk cannot be one, so there it is Documents. */
async function drives(): Promise<string[]> {
  if (!sandbox && isMac) {
    const volumes = await macVolumes()
    // An opened .dmg is listed like a drive, but nothing can be put on it.
    const writable = await Promise.all(
      volumes.map((v) =>
        access(v, constants.W_OK).then(
          () => true,
          () => false
        )
      )
    )
    return [knownFolders().documents, ...volumes.filter((_, i) => writable[i])]
  }
  return disks()
}

async function disks(): Promise<string[]> {
  if (sandbox) return ['Drive D', 'Drive E'].map((d) => join(sandbox!, d))
  if (process.platform !== 'win32') return ['/', ...(await macVolumes())]
  const letters = [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`)
  const there = await Promise.all(
    letters.map((d) =>
      stat(d).then(
        () => true,
        () => false
      )
    )
  )
  return letters.filter((_, i) => there[i])
}

function buildTrayMenu(tidy: Tidy): void {
  if (!tray) return
  const s = tidy.settings
  const inbox = tidy.status().inbox
  const update = nextUpdate()
  tray.setToolTip(
    !s.autoSort ? 'Tidy' : s.paused ? 'Tidy (paused)' : 'Tidy is keeping your folders tidy'
  )
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Tidy', click: () => showWindow('home') },
      { label: 'Sort watched folders…', click: () => showWindow('preview') },
      ...(inbox
        ? [{ label: `Waiting for your yes (${inbox})`, click: () => showWindow('home') }]
        : []),
      ...(s.autoSort
        ? [
            { type: 'separator' as const },
            {
              label: s.paused ? 'Resume' : 'Pause',
              click: () =>
                void tidy.saveSettings({ ...tidy.settings, paused: !tidy.settings.paused })
            }
          ]
        : []),
      { type: 'separator' },
      ...(update
        ? [{ label: `Update to ${update.version}`, click: () => void applyUpdate() }]
        : []),
      {
        label: 'Quit Tidy',
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )
}

function registerIpc(tidy: Tidy): void {
  const handle = <A extends unknown[]>(channel: string, fn: (...args: A) => unknown): void => {
    ipcMain.handle(channel, (_e, ...args) => fn(...(args as A)))
  }
  type Report<P> = (progress: P) => void
  const tracked = <P, A extends unknown[]>(
    channel: string,
    fn: (report: Report<P>, ...args: A) => unknown
  ): void => {
    ipcMain.handle(channel, (e, job: string, ...args) =>
      fn(
        (p) => {
          if (!e.sender.isDestroyed()) e.sender.send(EVENTS.jobProgress, job, p)
        },
        ...(args as A)
      )
    )
  }
  handle(CHANNELS.getSettings, () => tidy.settings)
  handle(CHANNELS.saveSettings, (next: Settings) => tidy.saveSettings(next))
  handle(CHANNELS.status, () => tidy.status())
  handle(CHANNELS.activity, (limit?: number) => tidy.store.entries(limit ?? 200))
  handle(CHANNELS.undo, (id: string) => tidy.undo(id))
  tracked(CHANNELS.undoBatch, (report: Report<number>, batch: string) =>
    tidy.undoBatch(batch, report)
  )
  tracked(CHANNELS.undoAll, (report: Report<number>) => tidy.undoAll(report))
  handle(CHANNELS.refile, (id: string, folder: string) => tidy.refile(id, folder))
  tracked(CHANNELS.preview, (report: Report<DriveProgress>, folder?: string, into?: string) => {
    for (const p of [folder, into]) if (p) demoOnly(p)
    return tidy.preview(folder, report, into)
  })
  tracked(CHANNELS.apply, (report: Report<number>, plans: Plan[]) =>
    tidy.apply(plans, false, report)
  )
  handle(CHANNELS.inbox, () => tidy.inbox())
  handle(CHANNELS.shelves, () => tidy.shelves())
  handle(CHANNELS.dismissInbox, (paths: string[]) => tidy.dismiss(paths))
  handle(CHANNELS.leftAlone, () => tidy.leftAlone())
  handle(
    CHANNELS.testRule,
    (name: string, folder: string, sizeMB: number, ageDays: number, rules?: Rule[]) =>
      tidy.testRule(name, folder, sizeMB, ageDays, rules)
  )
  // The demo's Recycle Bin is a folder that is wiped on the next run: real files stay out.
  const demoOnly = (root: string): void => {
    const inside = (resolve(root) + sep)
      .toLowerCase()
      .startsWith((resolve(sandbox ?? '') + sep).toLowerCase())
    if (sandbox && !inside) {
      throw new Error('The demo only opens its own folders')
    }
  }
  const scans = new Map<string, AbortController>()
  const stoppable = async <T>(
    which: string,
    scan: (signal: AbortSignal) => Promise<T>
  ): Promise<T | null> => {
    scans.get(which)?.abort()
    const mine = new AbortController()
    scans.set(which, mine)
    try {
      return await scan(mine.signal)
    } catch (e) {
      if (mine.signal.aborted) return null
      throw e
    } finally {
      if (scans.get(which) === mine) scans.delete(which)
    }
  }
  tracked(CHANNELS.scanDrive, (report: Report<DriveProgress>, root: string) => {
    demoOnly(root)
    return stoppable('drive', (signal) => tidy.scanDrive(root, report, signal))
  })
  tracked(CHANNELS.scanSpace, (report: Report<DriveProgress>, root: string | null) => {
    if (root) demoOnly(root)
    return stoppable('space', (signal) => tidy.scanSpace(root, report, signal))
  })
  handle(CHANNELS.stopScan, (which: string) => scans.get(which)?.abort())
  handle(CHANNELS.look, async (p: string): Promise<FileLook> => {
    demoOnly(p)
    const st = await stat(p)
    const { size, mtimeMs } = st
    const { ext } = splitName(basename(p))
    const kind = categoryOf(basename(p), ext)
    const online = onlineOnly(st)
    const image =
      !online && PICTURED.has(kind)
        ? await nativeImage.createThumbnailFromPath(p, { width: 900, height: 900 }).then(
            (i) => (i.isEmpty() ? null : i.toDataURL()),
            () => null
          )
        : null
    const readable = !image && !online && READABLE.has(ext) && size < 25 * 1024 * 1024
    return { image, text: readable ? (await readText(p, ext)).slice(0, 3000) : '', size, mtimeMs }
  })
  handle(CHANNELS.removeFolders, (paths: string[]) => tidy.removeFolders(paths))
  handle(CHANNELS.search, (query: string) => tidy.find(query))
  handle(CHANNELS.openFile, async (p: string) => {
    if (!existsSync(p)) throw new Error('That file is no longer there.')
    const failed = await shell.openPath(p)
    if (failed) throw new Error(failed)
  })
  handle(CHANNELS.drives, drives)
  handle(CHANNELS.driveSpace, async () => {
    const known = await Promise.all(
      (await disks()).map(async (path) => {
        const s = await statfs(path).catch(() => null)
        return s && { path, total: s.blocks * s.bsize, free: s.bfree * s.bsize }
      })
    )
    return known.filter((d) => d !== null)
  })
  const sizes = new Sizes()
  const picked = new Set<string>()
  handle(CHANNELS.scanSizes, async (root: string) => {
    demoOnly(root)
    if (!picked.has(root) && !(await disks()).includes(root))
      throw new Error('That drive is no longer there.')
    void recentRecords()
    const all = await everyFolder()
    return sizes.scan(
      root,
      (p) => window?.webContents.send(EVENTS.sizeProgress, p),
      all ? undefined : asksFirst
    )
  })
  handle(CHANNELS.stopSizes, () => sizes.stop())
  handle(CHANNELS.openSize, (folder: string, root: string) => sizes.open(folder, root))
  const ownFolders = (): string[] => [app.getPath('userData'), dirname(app.getPath('exe'))]
  const keepReason = (p: string): string | null => {
    demoOnly(p)
    if (!sizes.covers(p)) return 'Scan it first'
    return whyKeep(p, knownFolders(), ownFolders())
  }
  handle(CHANNELS.keepReason, keepReason)
  handle(CHANNELS.deleteEffects, async (p: string) => {
    demoOnly(p)
    const { folders, learned } = tidy.settings
    const sorted = [
      tidy.status().sortTo,
      ...folders.map((f) => f.path),
      ...learned.map((l) => l.folder)
    ]
    const [records, running] = await Promise.all([recentRecords(), runningPrograms()])
    return effectsOf(p, knownFolders(), sorted, { records, running })
  })
  handle(CHANNELS.removeSize, async (p: string) => {
    const why = keepReason(p)
    if (why) throw new Error(why)
    const { size, forget } = await sizes.weigh(p)
    await tidy.remove(p, size)
    forget()
  })
  const places = async (): Promise<Places> => {
    const temp = sandbox ? join(sandbox, 'Drive D', 'Temp') : app.getPath('temp')
    const windows = process.platform === 'win32'
    const apps = sandbox
      ? []
      : isMac
        ? (await readdir('/Applications').catch(() => []))
            .filter((n) => n.endsWith('.app'))
            .map((n) => n.slice(0, -4))
        : ((await recentRecords())?.apps.filter((a) => a.root).map((a) => a.name) ?? [])
    return {
      apps,
      known: knownFolders(),
      own: ownFolders(),
      temp: await realpath(temp).catch(() => temp),
      local: sandbox
        ? join(sandbox, 'Drive D', 'AppLocal')
        : (windows && process.env['LOCALAPPDATA']) || null,
      roaming: !sandbox && windows ? app.getPath('appData') : null,
      macHome: !sandbox && isMac ? app.getPath('home') : null,
      home: sandbox ? null : app.getPath('home')
    }
  }
  const offered = new Map<string, Suggestion[]>()
  handle(CHANNELS.suggestSizes, async (root: string) => {
    demoOnly(root)
    const list = await suggest(sizes.worth(root), (p) => sizes.open(p, root), await places())
    offered.set(root, list)
    return list
  })
  handle(CHANNELS.removeSuggested, async (root: string, paths: string[]) => {
    const wanted = new Set(paths)
    const gone: string[] = []
    let freed = 0
    for (const s of offered.get(root)?.filter((o) => wanted.has(o.path)) ?? []) {
      try {
        if (!(await stillFits(s))) continue
        const { size, forget } = await sizes.weigh(s.path)
        await tidy.remove(s.path, size)
        forget()
        gone.push(s.path)
        freed += size
      } catch {
        // In use: it stays, and the window says how many stayed.
      }
    }
    return { gone, freed }
  })
  handle(
    CHANNELS.sizeMenu,
    (p: string) =>
      new Promise<'show' | 'delete' | null>((done) => {
        let chosen: 'show' | 'delete' | null = null
        Menu.buildFromTemplate([
          ...(statSync(p, { throwIfNoEntry: false })?.isDirectory()
            ? []
            : [{ label: 'Open', click: () => void shell.openPath(p) }]),
          { label: 'Show in folder', click: () => (chosen = 'show') },
          { label: 'Copy path', click: () => clipboard.writeText(p) },
          { type: 'separator' },
          {
            label: `Move to the ${BIN}`,
            enabled: keepReason(p) === null,
            click: () => (chosen = 'delete')
          }
        ]).popup({ window: window!, callback: () => setTimeout(() => done(chosen), 50) })
      })
  )
  handle(CHANNELS.exportSizes, async (name: string, csv: string) => {
    const r = await dialog.showSaveDialog(window!, {
      defaultPath: join(knownFolders().documents, `${name}.csv`),
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (r.canceled || !r.filePath) return false
    await writeFile(r.filePath, '\ufeff' + csv, 'utf8')
    return true
  })
  handle(CHANNELS.binSize, async (root: string) => {
    demoOnly(root)
    const bin = binOn(root, app.getPath('home'), !!sandbox)
    return bin ? (await measure(bin)).size : 0
  })
  handle(CHANNELS.openBin, async () => {
    if (sandbox) return
    if (isMac) await shell.openPath(join(app.getPath('home'), '.Trash'))
    else execFile('explorer.exe', ['shell:RecycleBinFolder'], () => {})
  })
  handle(CHANNELS.sizeReport, (root: string) => sizes.report(root))
  handle(CHANNELS.pickPlaces, async () => ({
    places: [...(await usualFolders()), ...(await disks())],
    system: !!sandbox && !!process.env['TIDY_PICK']
  }))
  handle(CHANNELS.choose, async (folder: string) => {
    demoOnly(folder)
    if (!(await stat(folder)).isDirectory()) throw new Error('That is not a folder.')
    picked.add(folder)
    return folder
  })
  handle(CHANNELS.makeFolder, (parent: string, name: string) => {
    demoOnly(parent)
    return makeFolder(parent, name)
  })
  handle(CHANNELS.pickFolder, async () => {
    // The end-to-end check cannot click a system dialog.
    if (sandbox && process.env['TIDY_PICK']) {
      picked.add(process.env['TIDY_PICK'])
      return process.env['TIDY_PICK']
    }
    const r = await dialog.showOpenDialog(window!, {
      title: 'Choose a folder',
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled) return null
    picked.add(r.filePaths[0])
    return r.filePaths[0]
  })
  handle(CHANNELS.browse, async (p: string) => {
    demoOnly(p)
    const level = await browse(p)
    demoOnly(level.folder)
    return level
  })
  // A folder opens; a file is shown selected in its folder.
  handle(CHANNELS.showInFolder, (p: string) => {
    if (!existsSync(p)) return void shell.openPath(dirname(p))
    if (statSync(p).isDirectory()) return void shell.openPath(p)
    shell.showItemInFolder(p)
  })
  handle(CHANNELS.fullAccess, () => everyFolder())
  handle(CHANNELS.allowAll, () =>
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles')
  )
  handle(CHANNELS.knownFolders, () => ({ folders: knownFolders(), tokens: TEMPLATE_TOKENS }))
  handle(CHANNELS.version, () => ({ current: app.getVersion(), next: nextUpdate() }))
  handle(CHANNELS.applyUpdate, applyUpdate)
  handle(CHANNELS.usualFolders, usualFolders)
  handle(CHANNELS.countKinds, countKinds)
  handle(CHANNELS.setupDone, () => tidy.isSetUp)
}

if (sandbox) app.setPath('userData', join(sandbox, 'data'))

if (!sandbox && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())

  app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.cheyrotana.tidy')
    app.on('browser-window-created', (_, w) => optimizer.watchWindowShortcuts(w))

    setReader(readerIn(() => startReader({})))
    const tidy = new Tidy({
      known: knownFolders(),
      sortTo: sandbox
        ? join(sandbox, 'Drive D')
        : process.platform === 'win32' && existsSync('D:\\')
          ? 'D:\\'
          : undefined,
      drives,
      fullAccess: everyFolder,
      dataDir: sandbox ? join(sandbox, 'data') : app.getPath('userData'),
      trash: sandbox ? (p) => sandboxTrash(sandbox!, p) : (p) => shell.trashItem(p),
      notify: (title, body) => {
        if (sandbox) sandboxNotes.push(`${title}: ${body}`)
        if (!Notification.isSupported()) return
        const n = new Notification({ title, body, icon, silent: true })
        n.on('click', () => showWindow('home'))
        n.show()
      },
      changed: () => {
        window?.webContents.send(EVENTS.changed)
        buildTrayMenu(tidy)
      },
      setRunAtLogin: (on) => {
        // Only the installed app registers itself; `npm run dev` must not.
        if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] })
      }
    })

    registerIpc(tidy)
    tidy.start()
    watchForUpdates(() => {
      window?.webContents.send(EVENTS.changed)
      buildTrayMenu(tidy)
    })

    globalShortcut.register('CommandOrControl+Alt+F', () => showWindow('search'))

    // The picture is 32 pixels, and a Mac's menu bar has room for 16 points.
    const picture = nativeImage.createFromPath(trayIcon)
    tray = new Tray(
      isMac ? nativeImage.createFromBuffer(picture.toPNG(), { scaleFactor: 2 }) : picture
    )
    tray.on('click', () => showWindow())
    buildTrayMenu(tidy)

    const atLogin =
      process.argv.includes('--hidden') ||
      (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin)
    const hidden = atLogin && tidy.isSetUp
    createWindow(!hidden)
    if (!hidden) void offerNativeVersion()
    if (window) void capture(window, tidy)
    if (window) void endToEnd(window, tidy, () => !!tray && !tray.isDestroyed())
    if (window) void record(window, tidy)

    app.on('will-quit', () => globalShortcut.unregisterAll())
    app.on('before-quit', (e) => {
      quitting = true
      if (saved) return
      e.preventDefault()
      void Promise.race([tidy.stop(), new Promise((r) => setTimeout(r, SAVE_MS))])
        .catch((error) => console.error('Could not save before closing', error))
        .finally(() => {
          saved = true
          app.quit()
        })
    })
    app.on('activate', () => showWindow())
  })

  // Tidy lives in the tray: closing every window does not quit it.
  app.on('window-all-closed', () => {})
}
