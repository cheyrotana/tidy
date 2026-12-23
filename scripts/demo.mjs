// `npm run demo`: opens Tidy on a demo Downloads folder full of sample files, in .demo/,
// so every button can be tried without touching your real files. Starts fresh each time.
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'

const root = resolve('.demo')
rmSync(root, { recursive: true, force: true })
const dl = join(root, 'home', 'Downloads')
mkdirSync(dl, { recursive: true })
mkdirSync(join(root, 'home', 'Desktop'), { recursive: true })

const file = (name, kb) => writeFileSync(join(dl, name), randomBytes(kb * 1024))
file('Lecture_05 (1).pdf', 2300)
copyFileSync(join(dl, 'Lecture_05 (1).pdf'), join(dl, 'Lecture_05.pdf')) // an exact copy
file('Lecture_06.pdf', 1700)
file('CV_2026.pdf', 120)
file('Screenshot 2026-12-22 104512.png', 380)
file('Screenshot 2026-12-20 091233.png', 410)
file('VSCodeUserSetup-x64-1.96.2.exe', 9000)
file('app-release.apk', 3100)
file('Assignment2_Report_final.docx', 54)
file('Budget 2026.xlsx', 22)
file('project-files.zip', 1500)
file('Thesis Defense.pptx', 880)
file('song.mp3', 420)
file('movie.mp4.crdownload', 300) // still "downloading": Tidy leaves it alone
file('data.xyz', 1)
// Sorted by what they are about (Settings › Sort by what's inside). Add topics such as
// Networking (network, tcp, router) and Database (sql, query) to see Topic › Type folders.
file('Networking Lab 3.pdf', 90)
file('Database Lecture 5.pptx', 400)
file('SQL exercise sheet.docx', 30)
file('Invoice-2291.pdf', 60)
file('Boarding pass PNH-BKK.pdf', 40)
file('Rental agreement 2026.pdf', 210) // a kind Tidy has no folder for

// A pretend drive for Settings › Sort a whole drive…: organised folders, a program, a code
// project, and a messy Downloads.
const drive = join(root, 'pretend drive D')
const onDrive = (rel, kb = 20) => {
  mkdirSync(join(drive, rel, '..'), { recursive: true })
  writeFileSync(join(drive, rel), randomBytes(kb * 1024))
}
onDrive('School/Year-4/Networking/Lectures/Lecture 1 - OSI model.pdf')
onDrive('School/Year-4/Database/Lectures/Lecture 1 - SQL.pdf')
onDrive('School/Year-4/Machine Learning/Lectures/Lecture 1.pdf')
onDrive('Internship/Report/First month report.pdf')
onDrive('Installers/node-v22.msi')
onDrive('Documents/CV/Old CV.pdf')
onDrive('Games/Some Game/game.exe')
onDrive('Games/Some Game/engine.dll')
onDrive('Projects/My App/package.json', 1)
onDrive('Projects/My App/docs/spec.pdf')
onDrive('Downloads/Networking Lab 3.pdf')
onDrive('Downloads/Database Assignment 2.docx')
onDrive('Downloads/Machine Learning Lecture 4.pptx')
onDrive('Downloads/Internship report week 6.pdf')
onDrive('Downloads/My CV 2026.pdf')
onDrive('Downloads/Invoice-2291.pdf')
onDrive('Downloads/vlc-3.0.21-win64.exe')
onDrive('Downloads/Networking/tcp handshake.png')
onDrive('Downloads/holiday photo.jpg')
onDrive('Cloning Voice.rar')

console.log(`Demo Downloads: ${dl}`)
console.log(`Pretend drive for "Sort a whole drive": ${drive}`)
console.log(
  'Press "Choose a folder" in Tidy to sort it, or switch on automatic sorting in Settings.'
)
const electron = (await import('electron')).default
spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, TIDY_SANDBOX: root } }).on(
  'exit',
  (c) => process.exit(c ?? 0)
)
