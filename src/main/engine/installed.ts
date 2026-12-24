const NOISE =
  /^(setup|install|installer|user|system|win|win32|win64|windows|mac|macos|osx|darwin|universal|x64|x86|x86_64|amd64|arm64|aarch64|ia32|bit|64|32|latest|stable|release|full|offline|online|web|exe|msi|dmg|pkg|v?\d[\d.]*[a-z]?\d*)$/
const MAKERS = new Set(
  'microsoft google adobe apple intel nvidia amd oracle mozilla autodesk hp dell lenovo the'.split(
    ' '
  )
)

const wordsOf = (name: string): string[] =>
  name
    .replace(/\.(exe|msi|msix|appx|dmg|pkg)$/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/([a-z])(Setup|Install)/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\d.+#]+/u)
    .filter((w) => w && !NOISE.test(w))

export function installedApp(installer: string, apps: string[]): string | null {
  const wanted = wordsOf(installer)
  if (!wanted.length || wanted.every((w) => MAKERS.has(w)) || wanted.join('').length < 3)
    return null
  const own = (words: string[]): string => words.slice(MAKERS.has(words[0]) ? 1 : 0).join('')
  return apps.find((a) => own(wordsOf(a)) === own(wanted)) ?? null
}
