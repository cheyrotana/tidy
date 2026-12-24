export interface Release {
  tag_name: string
  assets: { name: string; browser_download_url: string }[]
}

const DOWNLOADS = 'https://github.com/cheyrotana/tidy/releases/download/'

export function newer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((v) => v.split('.').map(Number))
  const at = a.findIndex((n, i) => n !== (b[i] ?? 0))
  return at >= 0 && a[at] > (b[at] ?? 0)
}

export function macDownload(
  release: Release,
  current: string,
  arch: 'arm64' | 'x64'
): { version: string; url: string } | null {
  const version = release.tag_name.replace(/^v/, '')
  const url = release.assets.find((a) => a.name.endsWith(`-${arch}.dmg`))?.browser_download_url
  return newer(version, current) && url?.startsWith(DOWNLOADS) ? { version, url } : null
}
