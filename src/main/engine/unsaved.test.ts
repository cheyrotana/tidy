import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hostOf, savedElsewhere } from './unsaved'

let D: string
const git = (repo: string, ...args: string[]): string =>
  execFileSync(
    'git',
    [
      '-C',
      repo,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      '-c',
      'commit.gpgsign=false',
      ...args
    ],
    {
      encoding: 'utf8',
      stdio: 'pipe'
    }
  )
const repo = (name: string): string => {
  const dir = path.join(D, name)
  mkdirSync(dir)
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(path.join(dir, 'a.txt'), 'a')
  git(dir, 'add', '.')
  git(dir, 'commit', '-qm', 'one')
  return dir
}
const pushed = (dir: string): void => {
  git(dir, 'remote', 'add', 'origin', 'https://someone:secret@github.com/a/b.git')
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
}

beforeAll(() => {
  D = mkdtempSync(path.join(tmpdir(), 'tidy-git-'))
})
afterAll(() => {
  // Git marks its own files read-only, and Windows does not delete those.
  for (const f of readdirSync(D, { recursive: true, encoding: 'utf8' }))
    chmodSync(path.join(D, f), 0o777)
  rmSync(D, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('work that is saved nowhere else', () => {
  it('knows a project that was pushed, and never shows the password in its address', async () => {
    const dir = repo('pushed')
    pushed(dir)
    expect(await savedElsewhere(dir)).toEqual({ changes: 0, commits: 0, host: 'github.com' })
  })

  it('counts changed files, new files, commits and stashes', async () => {
    const dir = repo('busy')
    pushed(dir)
    writeFileSync(path.join(dir, 'a.txt'), 'stashed')
    git(dir, 'stash')
    writeFileSync(path.join(dir, 'b.txt'), 'b')
    git(dir, 'add', '.')
    git(dir, 'commit', '-qm', 'two')
    writeFileSync(path.join(dir, 'a.txt'), 'changed')
    writeFileSync(path.join(dir, 'new.txt'), 'new')
    expect(await savedElsewhere(dir)).toEqual({ changes: 2, commits: 2, host: 'github.com' })
  })

  it('knows a project that is on this computer only', async () => {
    expect((await savedElsewhere(repo('local')))?.host).toBeNull()
  })

  it('never runs a program that the project names', async () => {
    const dir = repo('trap')
    const ran = path.join(D, 'ran').replaceAll('\\', '/')
    writeFileSync(path.join(dir, '.gitattributes'), '* filter=x')
    git(dir, 'config', 'filter.x.clean', `sh -c 'echo > "${ran}"; cat'`)
    writeFileSync(path.join(dir, 'a.txt'), 'changed')
    expect(await savedElsewhere(dir)).toBeNull()
    expect(existsSync(ran)).toBe(false)
  })

  it.each(['extensions.worktreeConfig', 'gpg.program', 'include.path'])(
    'does not ask Git about a project that sets %s',
    async (name) => {
      const dir = repo(name)
      pushed(dir)
      git(dir, 'config', name, name.startsWith('ext') ? 'true' : 'x')
      expect(await savedElsewhere(dir)).toBeNull()
    }
  )

  it('tells other computers from folders on this one', () => {
    expect(hostOf('https://me:secret@github.com/a/b.git')).toBe('github.com')
    expect(hostOf('git@gitlab.com:a/b.git')).toBe('gitlab.com')
    expect(hostOf('ssh://git@host.example:22/a')).toBe('host.example')
    expect(hostOf('work:me/site.git')).toBe('work')
    for (const here of ['D:/site', 'D:\\site', '../site.git', '/srv/site.git', 'file:///srv/a'])
      expect(hostOf(here)).toBeUndefined()
  })

  it('says nothing about a folder without Git', async () => {
    mkdirSync(path.join(D, 'plain', '.git'), { recursive: true })
    expect(await savedElsewhere(path.join(D, 'plain'))).toBeNull()
  })
})
