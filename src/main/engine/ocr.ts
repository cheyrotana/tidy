import { execFile } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'original-fs'
import os from 'node:os'
import path from 'node:path'

export const SCANNABLE = new Set(['png', 'jpg', 'jpeg', 'bmp', 'tif', 'tiff', 'gif'])

const SCRIPT =
  String.raw`param([string]$List)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` +
  '`' +
  String.raw`1' } | Select-Object -First 1
$asAction = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
function AwaitAction($op) { $t = $asAction.Invoke($null, @($op)); $t.Wait(-1) | Out-Null }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$out = @{}
foreach ($path in (Get-Content -LiteralPath $List -Encoding UTF8)) {
  try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
    $streams = @()
    if ($path.ToLower().EndsWith('.pdf')) {
      $pdf = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
      for ($i = 0; $i -lt [Math]::Min($pdf.PageCount, 2); $i++) {
        $s = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        AwaitAction ($pdf.GetPage($i).RenderToStreamAsync($s))
        $streams += $s
      }
    } else {
      $streams += Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    }
    $text = ''
    foreach ($s in $streams) {
      $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $bmp = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
      $res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
      $text += ($res.Lines | ForEach-Object { $_.Text }) -join "` +
  '`' +
  String.raw`n"
      $text += "` +
  '`' +
  String.raw`n"
    }
    $out[$path] = $text
  } catch { $out[$path] = '' }
}
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$out | ConvertTo-Json -Compress
`

const MAC_SCRIPT = String.raw`ObjC.import('Foundation')
ObjC.import('AppKit')
ObjC.import('Vision')
ObjC.import('PDFKit')
// Vision fails on a Mac whose graphics chip it cannot use, unless it is told not to try.
const ways = [
  () => {},
  (ask) => (ask.usesCPUOnly = true),
  (ask) => {
    ask.usesCPUOnly = true
    ask.recognitionLevel = 1
  }
]
let first = 0
function words(handler) {
  for (let i = first; i < ways.length; i++) {
    const ask = $.VNRecognizeTextRequest.alloc.init
    ask.usesLanguageCorrection = true
    ways[i](ask)
    const why = Ref()
    if (handler.performRequestsError($.NSArray.arrayWithObject(ask), why)) {
      first = i
      return linesOf(ask)
    }
    console.log('Way ' + i + ': ' + ObjC.unwrap(why[0].localizedDescription))
  }
  return ''
}
function linesOf(ask) {
  const lines = []
  for (let i = 0; i < ask.results.count; i++) {
    const best = ask.results.objectAtIndex(i).topCandidates(1)
    if (best.count) lines.push(ObjC.unwrap(best.objectAtIndex(0).string))
  }
  return lines.join('\n')
}
function read(path) {
  const url = $.NSURL.fileURLWithPath(path)
  const none = $.NSDictionary.dictionary
  if (!path.toLowerCase().endsWith('.pdf'))
    return words($.VNImageRequestHandler.alloc.initWithURLOptions(url, none))
  const pdf = $.PDFDocument.alloc.initWithURL(url)
  let text = ''
  for (let i = 0; i < Math.min(pdf.pageCount, 2); i++) {
    const page = pdf.pageAtIndex(i).thumbnailOfSizeForBox({ width: 1700, height: 2200 }, 0)
    text += words($.VNImageRequestHandler.alloc.initWithDataOptions(page.TIFFRepresentation, none)) + '\n'
  }
  return text
}
function run(argv) {
  const list = $.NSString.stringWithContentsOfFileEncodingError(argv[0], $.NSUTF8StringEncoding, null)
  const out = {}
  for (const path of ObjC.unwrap(list).split('\n').filter(Boolean)) {
    try {
      out[path] = read(path)
    } catch (e) {
      console.log(e)
      out[path] = ''
    }
  }
  return JSON.stringify(out)
}
`

const isMac = process.platform === 'darwin'
const CAN_READ = isMac || process.platform === 'win32'
let enabled = CAN_READ
let dir: string | null = null
let queue: { file: string; done: (text: string) => void }[] = []
let timer: NodeJS.Timeout | null = null
let running = Promise.resolve()

export function setOcr(on: boolean): void {
  enabled = on && CAN_READ
}

export const ocrOn = (): boolean => enabled

export function ocr(file: string): Promise<string> {
  if (!enabled) return Promise.resolve('')
  return new Promise((done) => {
    queue.push({ file, done })
    if (queue.length >= 20) flush()
    else if (!timer) timer = setTimeout(flush, 80)
  })
}

function flush(): void {
  if (timer) clearTimeout(timer)
  timer = null
  const batch = queue
  queue = []
  if (!batch.length) return
  running = running.then(() => run(batch))
}

type Texts = Record<string, string>

async function run(batch: { file: string; done: (text: string) => void }[]): Promise<void> {
  const texts = await readApart(
    batch.map((b) => b.file),
    readTogether
  )
  for (const b of batch) b.done(texts[b.file] ?? '')
}

/** One damaged picture can end the whole reader, so the others are read again without it. */
export async function readApart(
  files: string[],
  read: (files: string[]) => Promise<Texts | null>
): Promise<Texts> {
  const texts = await read(files)
  if (texts || files.length < 2) return texts ?? {}
  const half = Math.ceil(files.length / 2)
  return {
    ...(await readApart(files.slice(0, half), read)),
    ...(await readApart(files.slice(half), read))
  }
}

function readTogether(files: string[]): Promise<Texts | null> {
  return new Promise((resolve) => {
    try {
      dir ??= mkdtempSync(path.join(os.tmpdir(), 'tidy-ocr-'))
      const script = path.join(dir, isMac ? 'ocr.js' : 'ocr.ps1')
      const list = path.join(dir, `list-${Date.now()}.txt`)
      writeFileSync(script, isMac ? MAC_SCRIPT : '\ufeff' + SCRIPT, 'utf8')
      writeFileSync(list, isMac ? files.join('\n') : '\ufeff' + files.join('\r\n'), 'utf8')
      execFile(
        isMac ? '/usr/bin/osascript' : 'powershell.exe',
        isMac
          ? ['-l', 'JavaScript', script, list]
          : [
              '-NoProfile',
              '-NonInteractive',
              '-ExecutionPolicy',
              'Bypass',
              '-File',
              script,
              '-List',
              list
            ],
        {
          windowsHide: true,
          timeout: (isMac ? 40_000 : 20_000) + files.length * 8_000,
          maxBuffer: 32 * 1024 * 1024
        },
        (error, stdout, stderr) => {
          if (error || stderr)
            console.error('Could not read a picture', error?.signal ?? error?.code ?? '', stderr)
          if (error) return resolve(isMac && !error.killed ? null : {})
          try {
            resolve(JSON.parse(stdout.trim() || '{}') as Texts)
          } catch {
            resolve({})
          }
        }
      )
    } catch {
      resolve({})
    }
  })
}
