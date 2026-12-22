import type { Category } from '../../shared/types'

export const CATEGORY_LABELS: Record<Category, string> = {
  screenshots: 'Screenshots',
  images: 'Images',
  pdfs: 'PDFs',
  documents: 'Documents',
  slides: 'Slides',
  spreadsheets: 'Spreadsheets',
  ebooks: 'eBooks',
  archives: 'Archives',
  installers: 'Installers',
  videos: 'Videos',
  audio: 'Audio',
  code: 'Code',
  fonts: 'Fonts',
  design: 'Design',
  other: 'Other'
}

const EXTENSIONS: Partial<Record<Category, string[]>> = {
  images: [
    'jpg',
    'jpeg',
    'png',
    'gif',
    'webp',
    'bmp',
    'tif',
    'tiff',
    'heic',
    'heif',
    'avif',
    'svg',
    'ico',
    'raw',
    'cr2',
    'nef',
    'arw',
    'dng'
  ],
  pdfs: ['pdf'],
  documents: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'pages', 'wpd', 'tex', 'docm', 'dotx'],
  slides: ['ppt', 'pptx', 'odp', 'key', 'pps', 'ppsx', 'potx'],
  spreadsheets: ['xls', 'xlsx', 'xlsm', 'ods', 'csv', 'tsv', 'numbers'],
  ebooks: ['epub', 'mobi', 'azw', 'azw3', 'djvu', 'fb2'],
  archives: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'cab'],
  installers: [
    'exe',
    'msi',
    'msix',
    'appx',
    'appxbundle',
    'dmg',
    'pkg',
    'deb',
    'rpm',
    'apk',
    'aab',
    'appimage',
    'xapk'
  ],
  videos: ['mp4', 'mkv', 'mov', 'avi', 'wmv', 'webm', 'flv', 'm4v', '3gp', 'mpeg', 'mpg', 'm2ts'],
  audio: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma', 'opus', 'aiff', 'mid', 'midi'],
  code: [
    'js',
    'mjs',
    'cjs',
    'ts',
    'tsx',
    'jsx',
    'py',
    'ipynb',
    'java',
    'kt',
    'c',
    'cpp',
    'h',
    'hpp',
    'cs',
    'go',
    'rs',
    'php',
    'rb',
    'swift',
    'dart',
    'sql',
    'json',
    'xml',
    'yaml',
    'yml',
    'html',
    'css',
    'scss',
    'sh',
    'ps1',
    'bat',
    'lua',
    'r',
    'm'
  ],
  fonts: ['ttf', 'otf', 'woff', 'woff2', 'eot'],
  design: [
    'psd',
    'ai',
    'fig',
    'sketch',
    'xd',
    'indd',
    'eps',
    'blend',
    'fbx',
    'obj',
    'stl',
    'dwg',
    'dxf',
    'aep',
    'prproj',
    'afdesign',
    'afphoto'
  ]
}

const BY_EXTENSION = new Map<string, Category>()
for (const [category, exts] of Object.entries(EXTENSIONS) as [Category, string[]][]) {
  for (const ext of exts) BY_EXTENSION.set(ext, category)
}

// "Screenshot 2026-12-22 104512.png", "Screen Shot ...", "Capture.PNG", "Snip ...",
// "Screenshot_20261222-104512_Chrome.jpg" (Android), "スクリーンショット", "截图".
const SCREENSHOT_NAME =
  /^(screenshot|screen shot|screen_shot|screen-shot|capture|snip|snipping|cleanshot|スクリーンショット|截图|截屏|屏幕截图|រូបថតអេក្រង់)/i

export function categoryOf(name: string, ext: string): Category {
  const category = BY_EXTENSION.get(ext) ?? 'other'
  if (category === 'images' && SCREENSHOT_NAME.test(name)) return 'screenshots'
  return category
}

/**
 * "report.final.PDF" -> { base: "report.final", ext: "pdf", suffix: ".PDF" }.
 * "logs.tar.gz" -> { base: "logs", ext: "gz", suffix: ".tar.gz" }, so a rename keeps ".tar.gz".
 * Dotfiles (".env") have no extension.
 */
export function splitName(name: string): { base: string; ext: string; suffix: string } {
  const double = /\.tar\.(gz|bz2|xz|zst)$/i.exec(name)
  if (double && double.index > 0) {
    return { base: name.slice(0, double.index), ext: double[1].toLowerCase(), suffix: double[0] }
  }
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return { base: name, ext: '', suffix: '' }
  return {
    base: name.slice(0, dot),
    ext: name.slice(dot + 1).toLowerCase(),
    suffix: name.slice(dot)
  }
}
