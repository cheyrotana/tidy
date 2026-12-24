import { execFile } from 'node:child_process'
import path from 'node:path'

export interface Records {
  /** `root` is the app's own folder, and only known for apps Windows lists as installed. */
  apps: { name: string; exe?: string; root?: string }[]
  services: { name: string; exe: string }[]
  /** Folders in PATH, and other variables that point to a folder. */
  commands: string[]
  variables: { name: string; path: string }[]
  cloud: { name: string; path: string }[]
}

const READ = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$out = New-Object System.Collections.ArrayList
$cv = '\\Microsoft\\Windows\\CurrentVersion'
foreach ($k in ('HKLM:\\SOFTWARE' + $cv), ('HKLM:\\SOFTWARE\\WOW6432Node' + $cv), ('HKCU:\\SOFTWARE' + $cv)) {
  foreach ($a in Get-ChildItem ($k + '\\Uninstall')) {
    [void]$out.Add(@('installed', [string]$a.GetValue('DisplayName'), [string]$a.GetValue('InstallLocation'), [string]$a.GetValue('DisplayIcon'), [string]$a.GetValue('UninstallString')))
  }
}
$sh = New-Object -ComObject WScript.Shell
foreach ($d in 'CommonStartMenu', 'StartMenu', 'CommonDesktopDirectory', 'DesktopDirectory') {
  foreach ($l in Get-ChildItem ([Environment]::GetFolderPath($d)) -Recurse -Filter *.lnk) {
    [void]$out.Add(@('shortcut', $l.BaseName, [string]$sh.CreateShortcut($l.FullName).TargetPath))
  }
}
foreach ($s in Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Services') {
  [void]$out.Add(@('service', $s.PSChildName, [string]$s.GetValue('ImagePath')))
}
foreach ($scope in 'User', 'Machine') {
  $e = [Environment]::GetEnvironmentVariables($scope)
  foreach ($n in $e.Keys) { [void]$out.Add(@('env', $n, [string]$e[$n])) }
}
foreach ($r in Get-ChildItem ('HKLM:\\SOFTWARE' + $cv + '\\Explorer\\SyncRootManager')) {
  $u = $r.OpenSubKey('UserSyncRoots')
  if ($u) { foreach ($n in $u.GetValueNames()) { [void]$out.Add(@('cloud', $r.PSChildName, [string]$u.GetValue($n))) } }
}
[Console]::Out.Write((ConvertTo-Json $out -Compress))
`
const RUNNING = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Get-Process | Where-Object Path | ForEach-Object Path | Sort-Object -Unique
`

const NOISE =
  /uninstall|\bhelp\b|manual|documentation|\bdocs\b|read ?me|release notes|website|licen[cs]e|module docs/i
const SYSTEM_VARIABLES =
  /^(te?mp|onedrive.*|windir|systemroot|comspec|psmodulepath|driverdata|path)$/i

const absolute = (s: string): string | null => {
  const p = s.trim().replace(/^"|"$/g, '')
  return /^[a-z]:[\\/]/i.test(p) ? path.win32.normalize(p).replace(/(?<=[^:])\\$/, '') : null
}
const program = (s: string): string | null => {
  const hit = /^\s*"?(?:\\\?\?\\)?([a-z]:[\\/].*?\.(?:exe|cmd|bat))(?=["\s,]|$)/i.exec(s)
  return hit && absolute(hit[1])
}
const isRoot = (p: string): boolean => path.win32.dirname(p) === p

/** "Wireshark 4.6.0 x64" and "Cursor (User)" as people say them. */
export const plainName = (name: string): string =>
  name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+(x64|x86|64-bit|32-bit)\b/gi, '')
    .replace(/[\s-]+v?\d+(\.\d+)+\S*$/i, '')
    .trim() || name

export function parseRecords(rows: string[][]): Records {
  const out: Records = { apps: [], services: [], commands: [], variables: [], cloud: [] }
  for (const [kind, name = '', ...rest] of rows) {
    const [first = '', icon = '', uninstall = ''] = rest
    if (kind === 'installed' && name) {
      const programs = [program(icon), program(uninstall)].filter(
        (p) => p && !/\\(package cache|windows|installer)\\/i.test(p)
      ) as string[]
      const listed = absolute(first)
      const folders = programs.map((p) => path.win32.dirname(p)).sort((a, b) => a.length - b.length)
      // Some installers write a whole drive as their folder.
      const root = listed && !isRoot(listed) ? listed : folders.find((f) => !isRoot(f))
      if (root) out.apps.push({ name: plainName(name), root, exe: program(icon) ?? undefined })
    } else if (kind === 'shortcut') {
      const exe = program(first)
      if (exe && !NOISE.test(name) && !/\\node_modules\\/i.test(exe))
        out.apps.push({ name: plainName(name), exe })
    } else if (kind === 'service') {
      const exe = program(first)
      if (exe) out.services.push({ name, exe })
    } else if (kind === 'env') {
      const folders = first
        .split(';')
        .map(absolute)
        .filter((p) => p !== null && !isRoot(p)) as string[]
      if (/^path$/i.test(name)) out.commands.push(...folders)
      else if (!SYSTEM_VARIABLES.test(name))
        out.variables.push(...folders.map((p) => ({ name, path: p })))
    } else if (kind === 'cloud') {
      const p = absolute(first)
      if (p) out.cloud.push({ name: name.split('!')[0], path: p })
    }
  }
  return out
}

const ask = (script: string): Promise<string | null> =>
  new Promise((done) => {
    if (process.platform !== 'win32') return done(null)
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 15_000, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => done(error ? null : stdout)
    )
  })

/** What Windows knows about installed apps, or null when it cannot be read. */
export async function readRecords(): Promise<Records | null> {
  try {
    const text = await ask(READ)
    return text ? parseRecords(JSON.parse(text) as string[][]) : null
  } catch {
    return null
  }
}

const onMac = (): Promise<string> =>
  new Promise((done) =>
    execFile('/bin/ps', ['-axo', 'comm='], { timeout: 5_000 }, (error, stdout) =>
      done(error ? '' : stdout)
    )
  )

export const runningPrograms = async (): Promise<string[]> =>
  ((process.platform === 'darwin' ? await onMac() : await ask(RUNNING)) ?? '')
    .split(/\r?\n/)
    .filter(Boolean)

const FRESH = 5 * 60_000
let last: { at: number; records: Promise<Records | null> } | null = null

/** The records, read again at most every few minutes. A failed read is not kept. */
export function recentRecords(): Promise<Records | null> {
  if (last && Date.now() - last.at < FRESH) return last.records
  const mine = { at: Date.now(), records: readRecords() }
  last = mine
  void mine.records.then((r) => {
    if (!r && last === mine) last = null
  })
  return mine.records
}
