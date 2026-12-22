import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { strToU8, zipSync } from 'fflate'

const require = createRequire(import.meta.url)
const ffmpeg = process.env.FFMPEG
const out = resolve(process.argv[2] ?? 'Tidy demo.mp4')
const root = resolve('.record')
rmSync(root, { recursive: true, force: true })
const dl = join(root, 'home', 'Downloads')
const drive = join(root, 'drive')
const frames = join(root, 'frames')
for (const d of ['Desktop', 'Documents', 'Pictures'])
  mkdirSync(join(root, 'home', d), { recursive: true })

function pdf(text) {
  const lines = text.split('\n')
  const stream =
    'BT /F1 13 Tf 60 740 Td ' +
    lines.map((l) => `(${l.replace(/[()\\]/g, '')}) Tj 0 -20 Td`).join(' ') +
    ' ET'
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ]
  let s = '%PDF-1.4\n'
  const at = []
  objs.forEach((o, i) => {
    at.push(s.length)
    s += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const x = s.length
  s +=
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`
  return Buffer.from(s, 'latin1')
}
const docx = (text) =>
  Buffer.from(
    zipSync({
      'word/document.xml': strToU8(
        `<w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`
      )
    })
  )
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGP4z8BAEmIY1TCqYfhqAAB6yv8BA2CL2wAAAABJRU5ErkJggg==',
  'base64'
)
const put = (dir, name, body, ageDays = 0) => {
  const p = join(dir, name)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, body)
  if (ageDays) {
    const t = Date.now() / 1000 - ageDays * 86400
    utimesSync(p, t, t)
  }
}
const junk = (kb) => Buffer.alloc(kb * 1024, Math.floor(Math.random() * 255))

put(
  dl,
  'Lecture 5 - OSI model.pdf',
  pdf('Lecture 5\nThe OSI model and TCP\nEvery network has seven layers\nA router forwards packets')
)
copyFileSync(join(dl, 'Lecture 5 - OSI model.pdf'), join(dl, 'Lecture 5 - OSI model (1).pdf'))
put(
  dl,
  'scan0042.pdf',
  pdf(
    'ACME Motors\nINVOICE No 2291\nToyota Vios service\nAmount due 120 USD\nInvoice date 3 Dec 2026'
  )
)
put(
  dl,
  'Database Assignment 2.pdf',
  pdf('Assignment 2\nWrite SQL queries for the database\nNormalization exercise')
)
put(dl, 'Internship report week 6.pdf', pdf('Internship report\nWeek 6\nWhat I did this week'))
put(dl, 'My CV 2026.pdf', pdf('Curriculum vitae\nResume\nEducation and experience'))
put(
  dl,
  'Boarding pass PNH-BKK.pdf',
  pdf('Boarding pass\nPhnom Penh to Bangkok\nE-ticket and itinerary')
)
put(
  dl,
  'Rental agreement 2026.pdf',
  pdf('Rental agreement\nTerms and conditions\nThis contract is between')
)
put(dl, 'Networking tutorial 3.docx', docx('Tutorial 3: subnet the network and set up the router'))
put(dl, 'vlc-3.0.21-win64.exe', junk(900))
put(dl, 'node-v22.12.0-x64.msi', junk(700), 60)
put(dl, 'project-files.zip', junk(400))
put(dl, 'Screenshot 2026-12-20 091233.png', PNG)
put(dl, 'Screenshot 2026-12-22 104512.png', PNG)
put(dl, 'holiday photo.jpg', junk(300))
put(dl, 'song.mp3', junk(500))
put(dl, 'clip.mp4', junk(800))
put(dl, 'grades.csv', 'name,score\nme,91\n')
put(dl, 'notes.md', '# Notes\nRemember the SQL database exam on Friday')
put(dl, 'movie.mkv.crdownload', junk(200))
put(dl, 'old stuff/Report.docx', docx('Quarterly report draft one'), 30)
put(dl, 'old stuff/Report-final.docx', docx('Quarterly report draft two'), 20)
put(dl, 'old stuff/Report_v2.docx', docx('Quarterly report draft three'), 2)
put(dl, 'old stuff/photo.jpg', junk(250))
copyFileSync(join(dl, 'old stuff', 'photo.jpg'), join(dl, 'old stuff', 'photo (1).jpg'))
mkdirSync(join(dl, 'old stuff', 'empty folder', 'also empty'), { recursive: true })
mkdirSync(join(dl, 'Telegram Desktop'), { recursive: true })
put(dl, 'Telegram Desktop/Database Lecture 6.pdf', pdf('Lecture 6\nSQL joins and database indexes'))

put(drive, 'School/Year-4/Networking/Lectures/Lecture 1.txt', 'OSI model')
put(drive, 'School/Year-4/Database/Lectures/Lecture 1.txt', 'SQL basics')
put(drive, 'Internship/Report/Month 1.txt', 'First month report')
put(drive, 'Installers/node-setup.msi', 'msi')
put(drive, 'Games/Some Game/game.exe', 'exe')
put(drive, 'Games/Some Game/engine.dll', 'dll')
put(drive, 'Projects/My App/package.json', '{}')
put(drive, 'Projects/My App/docs/spec.pdf', pdf('Spec'))
put(drive, 'Downloads/Networking Lab 3.txt', 'Lab 3: configure the router on the network')
put(drive, 'Downloads/Database Lecture 7.txt', 'Lecture 7: SQL views')
put(drive, 'Downloads/Internship report month 2.txt', 'Second month internship report')
put(drive, 'Downloads/setup-tool.exe', 'exe')
put(drive, 'Downloads/Networking/tcp handshake.png', PNG)
put(drive, 'Cloning Voice.rar', junk(100))

const electron = require('electron')
const run = spawnSync(electron, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, TIDY_SANDBOX: root, TIDY_RECORD: frames }
})
if (run.status !== 0) process.exit(run.status ?? 1)
console.log(`${readdirSync(frames).length} frames`)
if (!ffmpeg) {
  console.log(`Frames are in ${frames}; set FFMPEG to make a video.`)
  process.exit(0)
}
execFileSync(
  ffmpeg,
  [
    '-y',
    '-framerate',
    '10',
    '-i',
    join(frames, 'frame_%05d.jpg'),
    '-vf',
    'scale=1280:-2:flags=lanczos,format=yuv420p',
    '-c:v',
    'libx264',
    '-crf',
    '20',
    '-movflags',
    '+faststart',
    out
  ],
  { stdio: 'inherit' }
)
console.log(`Saved ${out}`)
