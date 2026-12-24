import { describe, expect, it } from 'vitest'
import { parseRecords, plainName, readRecords, runningPrograms } from './records'

describe('what Windows says is installed', () => {
  it('finds the app’s own folder, also when only its icon or uninstaller is listed', () => {
    const { apps } = parseRecords([
      ['installed', 'Shark 4.6.0 x64', 'D:\\Shark\\', 'D:\\Shark\\Shark.exe,0', ''],
      ['installed', 'Studio', '', 'D:\\Emu\\bin\\studio.exe', '"D:\\Emu\\uninstall.exe" /S'],
      ['installed', 'Whole Drive', 'D:\\', '', 'MsiExec.exe /X{1}'],
      ['installed', 'Runtime', '', 'C:\\Users\\me\\AppData\\Local\\Package Cache\\{1}\\r.exe', ''],
      ['installed', '', 'D:\\Nameless', '', '']
    ])
    expect(apps.map((a) => [a.name, a.root])).toEqual([
      ['Shark', 'D:\\Shark'],
      ['Studio', 'D:\\Emu']
    ])
  })

  it('takes shortcuts to programs only', () => {
    const { apps } = parseRecords([
      ['shortcut', 'Editor 2024.3.2.2', 'D:\\Tools\\Editor\\bin\\editor64.exe'],
      ['shortcut', 'Uninstall Editor', 'D:\\Tools\\Editor\\remove.exe'],
      ['shortcut', 'Notes', 'D:\\Study\\notes.docx'],
      ['shortcut', 'Electron', 'D:\\Code\\app\\node_modules\\electron\\electron.exe']
    ])
    expect(apps).toEqual([{ name: 'Editor', exe: 'D:\\Tools\\Editor\\bin\\editor64.exe' }])
  })

  it('reads commands, variables, services and cloud folders', () => {
    const r = parseRecords([
      ['env', 'Path', 'D:\\terra;C:\\Windows\\system32;;D:\\dev\\bin\\'],
      ['env', 'SDK_HOME', 'D:\\Sdk'],
      ['env', 'TEMP', 'D:\\Temp'],
      ['env', 'LEVEL', '3'],
      ['service', 'Updater', '"D:\\Up\\up.exe" -k run'],
      ['service', 'Disk', '\\SystemRoot\\System32\\drivers\\disk.sys'],
      ['cloud', 'OneDrive!S-1-5!Personal', 'D:\\My Files']
    ])
    expect(r.commands).toEqual(['D:\\terra', 'C:\\Windows\\system32', 'D:\\dev\\bin'])
    expect(r.variables).toEqual([{ name: 'SDK_HOME', path: 'D:\\Sdk' }])
    expect(r.services).toEqual([{ name: 'Updater', exe: 'D:\\Up\\up.exe' }])
    expect(r.cloud).toEqual([{ name: 'OneDrive', path: 'D:\\My Files' }])
  })

  it('uses the names people use', () => {
    expect(plainName('Cursor (User)')).toBe('Cursor')
    expect(plainName('Python 3.13.1 (64-bit)')).toBe('Python')
    expect(plainName('7-Zip 24.08 (x64)')).toBe('7-Zip')
    expect(plainName('Notepad++')).toBe('Notepad++')
  })

  it.runIf(process.platform === 'win32')('can be read on this computer', async () => {
    const [records, running] = await Promise.all([readRecords(), runningPrograms()])
    expect(records!.commands.length).toBeGreaterThan(0)
    expect(running.length).toBeGreaterThan(0)
  })
})
