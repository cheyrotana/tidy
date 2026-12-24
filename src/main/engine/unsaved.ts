import { execFile } from 'node:child_process'
import { existsSync, promises as fs } from 'original-fs'
import path from 'node:path'

export interface Saved {
  /** Changed files, and commits that are only here. */
  changes: number
  commits: number
  /** Where the rest is, such as github.com. Null when the project is on this computer only. */
  host: string | null
}

// On a Mac without developer tools, running plain `git` opens a window that offers to install them.
const MAC_GIT = [
  '/opt/homebrew/bin/git',
  '/usr/local/bin/git',
  '/Library/Developer/CommandLineTools/usr/bin/git',
  '/Applications/Xcode.app/Contents/Developer/usr/bin/git'
]
const program = (): string | undefined =>
  process.platform === 'darwin' ? MAC_GIT.find((p) => existsSync(p)) : 'git'

const git = (repo: string, ...args: string[]): Promise<string | null> =>
  new Promise((done) => {
    const exe = program()
    if (!exe) return done(null)
    execFile(
      exe,
      ['-c', 'core.fsmonitor=false', '-C', repo, ...args],
      {
        windowsHide: true,
        timeout: 5_000,
        maxBuffer: 16 * 1024 * 1024,
        env: {
          ...process.env,
          GIT_OPTIONAL_LOCKS: '0',
          GIT_TERMINAL_PROMPT: '0',
          GIT_NO_LAZY_FETCH: '1'
        }
      },
      (error, stdout) => done(error ? null : stdout)
    )
  })

// A project's own settings can name programs that Git then runs, and the project may have been
// downloaded: with any of these set, Git must not be asked about its files.
const RUNS_PROGRAMS =
  /^(filter\.|include|gpg\.|core\.(fsmonitor|worktree|sshcommand|hookspath)|extensions\.(worktreeconfig|partialclone)|remote\..*\.(promisor|uploadpack|vcs))/i

export const isRepo = (dir: string): Promise<boolean> =>
  fs.stat(path.join(dir, '.git')).then(
    () => true,
    () => false
  )

// "work:me/site" is a computer named in the SSH settings; "D:/site" and "../site" are folders here.
export const hostOf = (url: string): string | undefined =>
  (/^(?!file:)\w+:\/\/(?:[^@/]*@)?([\w.-]+)/i.exec(url) ??
    /^(?:[^@/\\:]+@)?([\w.-]{2,}):(?!\/\/)/.exec(url))?.[1]

/** What would be lost with this Git project, or null when Git cannot tell. */
export async function savedElsewhere(repo: string): Promise<Saved | null> {
  const listed = await git(repo, 'config', '--local', '--includes', '--list', '-z')
  if (listed === null) return null
  const settings = listed.split('\0').map((s): [string, string] => {
    const cut = s.indexOf('\n')
    return cut < 0 ? [s, ''] : [s.slice(0, cut), s.slice(cut + 1)]
  })
  if (settings.some(([name]) => RUNS_PROGRAMS.test(name))) return null
  const hosts = settings
    .filter(([name]) => /^remote\..*\.url$/i.test(name))
    .map(([, url]) => hostOf(url))
  const host = hosts.find(Boolean)
  if (!host) return { changes: 0, commits: 0, host: null }
  const [status, ahead, stashed] = await Promise.all([
    git(repo, 'status', '--porcelain', '--ignore-submodules=all'),
    git(repo, 'rev-list', '--count', '--branches', 'HEAD', '--not', '--remotes'),
    git(repo, 'rev-list', '--walk-reflogs', '--count', 'refs/stash', '--')
  ])
  if (status === null || ahead === null) return null
  return {
    changes: status.split('\n').filter(Boolean).length,
    commits: Number(ahead) + Number(stashed ?? 0),
    host
  }
}
