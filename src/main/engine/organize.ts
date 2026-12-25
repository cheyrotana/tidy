import path from 'node:path'
import type { Category, FileInfo, Plan, WordList } from '../../shared/types'
import { BUILT_IN } from '../../shared/planIds'
import { CATEGORY_LABELS, categoryOf, splitName } from '../../shared/classify'
import { norm, phrases } from './content'
import { sameName, type Existing } from './existing'
import { planBeside, planWith } from './learn'
import { trainer, wordsOf, type Example, type Words } from './similar'
import { cleanName, safeSegment } from './template'

const list = (name: string, words: string): WordList => ({ name, keywords: words.split(', ') })

const SUBJECTS: WordList[] = [
  list(
    'Quantum Computing',
    'quantum, qubit, qiskit, quantum computing, quantum algorithm, quantum mechanics, quantum fourier transform, qft, bell state, bb84, pqc'
  ),
  list(
    'Machine Learning',
    'machine learning, ml, deep learning, neural network, linear regression, logistic regression, gradient descent, scikit, sklearn, confusion matrix, cost function, data preprocessing, tensorflow, pytorch, classifier, training data, k means, kmeans, clustering, digit recognition, mnist, multiclass, support vector, svm, soft margin, decision tree, random forest, naive bayes, k nearest, knn, overfitting'
  ),
  list(
    'Information Retrieval',
    'information retrieval, inverted index, text to index, tf idf, tfidf, search engine, bm25, posting list, query expansion, stemming, tokenization'
  ),
  list(
    'Artificial Intelligence',
    'artificial intelligence, large language model, llm, generative ai, prompt engineering, computer vision, natural language processing, nlp'
  ),
  list(
    'Data Science',
    'data science, data analysis, data analytics, data visualization, pandas, big data, data mining, web scraping, web scrape'
  ),
  list(
    'Remote Sensing and GIS',
    'remote sensing, gis, qgis, landsat, sentinel 2, ndvi, satellite image, satellite imagery, sensors, layer stacking, band composite, raster'
  ),
  list(
    'Space and Satellites',
    'space operation, satellite regulation, spacecraft, spaceflight, space law, space environment, space sector, outer space, orbit, launch vehicle, aerospace, aircraft'
  ),
  list(
    'Leadership and Management',
    'leadership, managerial, management theory, organizational behavior, path goal, servant leadership, motivation theory, emotional intelligence'
  ),
  list(
    'Networking',
    'computer network, networking, tcp, osi model, subnet, router, routing protocol, vlan, ip address, wireshark'
  ),
  list(
    'Cybersecurity',
    'cybersecurity, cyber security, network security, cryptography, penetration testing, malware, encryption, vulnerability, firewall'
  ),
  list(
    'Databases',
    'database, sql, mysql, postgresql, mongodb, entity relationship, relational model, normal form'
  ),
  list(
    'DevOps and Cloud',
    'devops, ci cd, docker, kubernetes, terraform, jenkins, cloud computing, aws, azure, deployment pipeline'
  ),
  list(
    'Mobile Development',
    'mobile development, mobile app, flutter, android studio, react native, swiftui, kotlin'
  ),
  list(
    'Web Development',
    'web development, html, css, javascript, react, frontend, backend, web design, node js'
  ),
  list(
    'Software Engineering',
    'software engineering, software architecture, design pattern, uml, use case diagram, agile, scrum, unit testing, requirements specification, module spec, mod spec, api endpoint, acceptance criteria'
  ),
  list(
    'Programming',
    'programming, data structure, object oriented, java programming, python programming, c programming, algorithm analysis'
  ),
  list(
    'Operating Systems',
    'operating system, process scheduling, deadlock, virtual memory, semaphore, linux kernel'
  ),
  list(
    'Electronics and IoT',
    'electronics, arduino, raspberry pi, iot, internet of things, embedded system, microcontroller, circuit'
  ),
  list(
    'Mathematics',
    'mathematics, calculus, linear algebra, differential equation, discrete math, geometry, trigonometry, theorem'
  ),
  list(
    'Statistics',
    'statistics, probability, hypothesis test, standard deviation, anova, regression analysis'
  ),
  list(
    'Physics',
    'physics, thermodynamics, electromagnetism, kinematics, newton law, classical mechanics'
  ),
  list('Chemistry', 'chemistry, organic chemistry, periodic table, chemical reaction, molecule'),
  list('Biology', 'biology, genetics, ecology, photosynthesis, anatomy, microbiology'),
  list(
    'Medicine and Health',
    'medical, medicine, patient, diagnosis, prescription, vaccination, hospital, clinical, nursing, pharmacy'
  ),
  list(
    'Architecture and Construction',
    'floor plan, construction, building design, structural, civil engineering, autocad, blueprint'
  ),
  list(
    'Finance and Payments',
    'fintech, digital payment, payment system, banking, investment, stock market, financial statement, budget'
  ),
  list(
    'Accounting and Tax',
    'accounting, tax return, balance sheet, bookkeeping, ledger, vat, income tax'
  ),
  list(
    'Economics',
    'economics, macroeconomics, microeconomics, inflation, supply and demand, monetary policy'
  ),
  list(
    'Marketing',
    'marketing, branding, social media, advertising, customer segmentation, campaign'
  ),
  list(
    'Business and Startups',
    'business plan, business model, startup, entrepreneurship, pitch deck, swot'
  ),
  list(
    'Human Resources',
    'human resource, hrm, payroll, recruitment, employee, leave request, attendance, ធនធានមនុស្ស, គ្រប់គ្រងធនធាន, វត្តមាន, សុំច្បាប់'
  ),
  list(
    'Law and Government',
    'legislation, regulation, ministry, prakas, sub decree, legal, ប្រកាស, អនុក្រឹត្យ, បទបញ្ជា, ក្រសួង'
  ),
  list('English and Languages', 'ielts, toefl, grammar, vocabulary, english language, translation'),
  list('History and Culture', 'history, civilization, archaeology, cultural heritage, museum'),
  list('Psychology', 'psychology, cognitive, personality test, mental health, counseling'),
  list('Internship', 'internship, intern, internship report, internship program'),
  list(
    'Research',
    'literature review, research proposal, research methodology, thesis, dissertation'
  ),
  list('Travel', 'boarding pass, hotel booking, itinerary, visa application, flight, passport'),
  list(
    'Housing',
    'rental agreement, lease, tenant, landlord, mortgage, electricity bill, water bill'
  ),
  list('Vehicle', 'car insurance, vehicle registration, driving license, motorbike'),
  list('Insurance', 'insurance policy, insurance claim, premium, policyholder')
]

const TYPES: WordList[] = [
  list('Specifications', 'module spec, mod spec, specification, technical spec'),
  list(
    'Timetables',
    'timetable, time table, class schedule, interview schedule, presentation schedule, schedule, កាលវិភាគ'
  ),
  list('Agendas', 'agenda, conference agenda, programme, របៀបវារៈ'),
  list(
    'Meeting Notes',
    'meeting detail, meeting minutes, meeting notes, minutes of meeting, កំណត់ហេតុ'
  ),
  list('Name Lists', 'student list, name list, participant list, candidates, បញ្ជីឈ្មោះ, បញ្ជីបេក្ខជន'),
  list(
    'Results and Grades',
    'annual result, transcript, grade report, exam result, results sheet, លទ្ធផល'
  ),
  list(
    'Course Outlines',
    'syllabus, syll, course outline, course orientation, orientation, oreintation, course introduction'
  ),
  list('Attendance', 'attendance, វត្តមាន'),
  list('Leave Requests', 'leave request, សំណើសុំច្បាប់'),
  list('Proposals', 'proposal, project proposal'),
  list(
    'Progress Reports',
    'progress update, progress report, status report, secret sharing progress'
  ),
  list(
    'Guidelines and Policies',
    'guideline, policy, rules and regulations, how to install, បទបញ្ជា'
  ),
  list('Reflection Papers', 'reflection paper, reflection'),
  list('Assignments', 'homework, hw'),
  list('Workshops', 'workshop, seminar, សិក្ខាសាលា'),
  list('Reports', 'report, របាយការណ៍'),
  list(
    'Lessons',
    'lecture, chapter, chatper, lesson, session, topic, introduction, intro, fundamentals, basics'
  ),
  list('Slides', 'slide, slides, presentation, បទបង្ហាញ')
]

const COURSE = new Set([
  'exams',
  'assignments',
  'labs',
  'exercises',
  'lessons',
  'reflection papers'
])

export const STANDALONE = new Set([
  'cvs',
  'timetables',
  'name lists',
  'results and grades',
  'attendance',
  'agendas',
  'tickets',
  'invoices',
  'receipts',
  'statements'
])

const UNSORTED = 'Unsorted Documents'
const BY_KIND: Record<Exclude<Category, 'other'>, string> = {
  screenshots: 'Screenshots',
  images: 'Photos and Pictures',
  pdfs: UNSORTED,
  documents: UNSORTED,
  slides: UNSORTED,
  spreadsheets: UNSORTED,
  ebooks: 'Books',
  archives: 'Zip Files',
  installers: 'Apps and Installers',
  videos: 'Videos',
  audio: 'Music and Recordings',
  code: 'Code and Scripts',
  fonts: 'Fonts',
  design: 'Design Files'
}
const PICTURES = new Set<Category>(['images', 'screenshots'])
const DATED = new Set<Category>(['screenshots', 'images', 'videos'])
const UNREAD_KINDS = new Set<Category>(['installers', 'fonts'])

const COMMON = new Set(
  'the and for from with your you our this that are was not all new old final copy draft version updated edited rev file files document documents doc scan img image photo picture screenshot screen recording video audio page part week day team group class gen student students teacher year term semester demo test sample example untitled download project work task note notes answer answers question questions review data code app dev prod build info detail details january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec morning evening full cover setup readme main index mapping dragged'.split(
    ' '
  )
)

const VAGUE = new Set(
  'junk personal private application feedback study school university college plugin plugins random stuff important exercise lesson lessons program programs'.split(
    ' '
  )
)

const KHMER = /[\u1780-\u17ff]/

const ENOUGH = 150
const READS_LIKE = { score: 0.12, margin: 0.04 }
const TAUGHT = 0.25

export const allTypes = (mine: WordList[]): WordList[] => merged(mine, TYPES)
export const plainWords = (types: WordList[]): Set<string> =>
  new Set([
    ...COMMON,
    ...VAGUE,
    ...types.flatMap((t) => [t.name, ...t.keywords]).flatMap((w) => w.toLowerCase().split(/\s+/))
  ])
const OWN_FOLDERS = new Set([...Object.values(BY_KIND), 'Coursework'].map(sameName))

export const plainFolder = (name: string): boolean =>
  OWN_FOLDERS.has(sameName(name)) ||
  name
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .every((w) => !w || COMMON.has(w) || VAGUE.has(w))

const NUMBERED =
  /^(lab|lecture|lesson|chapter|week|assignment|homework|hw|exercise|tutorial|module|unit)[\s_-]*(\d+)[\s_-].*?([\p{L}\p{M}]+)$/iu

export function series(names: string[]): Map<string, string[]> {
  const groups = new Map<string, Map<string, string>>()
  for (const name of names) {
    const { base, ext } = splitName(name)
    const m = NUMBERED.exec(cleanName(base))
    if (!m) continue
    const k = [m[1], m[3], ext].join('|').toLowerCase()
    const group = groups.get(k) ?? new Map<string, string>()
    group.set(name, m[2])
    groups.set(k, group)
  }
  return new Map(
    [...groups]
      .filter(([, group]) => new Set(group.values()).size >= 4)
      .map(([k, group]) => [k, [...group.keys()]])
  )
}

export interface Taught {
  folder: string
  words: string[]
}

export interface Doc {
  file: FileInfo
  text: string
}

interface Match {
  name: string
  score: number
  inName: boolean
  inCourse: boolean
  solid: boolean
}

const COURSE_LINE = /\bcourse(?:\s+(?:name|title))?[\s*_]*:[\s*_]*([^\n|]{2,80})/i
const courseOf = (text: string): string => COURSE_LINE.exec(text.slice(0, 1500))?.[1] ?? ''

function best(lists: WordList[], doc: Doc, course = ''): Match[] {
  const base = splitName(doc.file.name).base
  const name = phrases(norm(base.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')))
  const text = phrases(norm(doc.text))
  const opening = phrases(norm(doc.text.slice(0, 60)))
  const stated = phrases(norm(course))
  const rawName = base.normalize('NFC')
  const rawText = doc.text.normalize('NFC')
  return lists
    .map((l, order) => {
      let score = 0
      let inName = false
      let inTitle = false
      let inCourse = false
      let hits = 0
      const words = new Set([l.name, ...l.keywords].map((w) => w.toLowerCase().trim()))
      for (const w of words) {
        if (!w) continue
        const khmer = KHMER.test(w)
        const key = norm(w).trim()
        const named = khmer ? rawName.includes(w.normalize('NFC')) : name.has(key)
        const count = khmer ? rawText.split(w.normalize('NFC')).length - 1 : (text.get(key) ?? 0)
        const length = khmer ? 2 : key.split(' ').length
        if (named) {
          inName = true
          score += 8 + length
        }
        if (opening.has(key)) {
          inTitle = true
          score += length > 1 ? 8 + length : 5
        }
        if (stated.has(key)) {
          inTitle = true
          inCourse = true
          score += 8 + length
        }
        if (count) hits++
        score += Math.min(count, length > 1 ? 4 : 8) * (length > 1 ? 1.5 : 0.75)
      }
      return { name: l.name, score, inName, inCourse, solid: inTitle || hits > 1, order }
    })
    .filter((m) => m.score > 0)
    .sort(
      (a, b) => Number(b.inCourse) - Number(a.inCourse) || b.score - a.score || a.order - b.order
    )
}

function merged(mine: WordList[], builtIn: WordList[]): WordList[] {
  const byName = new Map(mine.map((l) => [l.name.toLowerCase(), l]))
  const extra = builtIn.filter((l) => !byName.has(l.name.toLowerCase()))
  const words = new Map(builtIn.map((l) => [l.name.toLowerCase(), l.keywords]))
  return [
    ...mine.map((l) => ({
      ...l,
      keywords: [...l.keywords, ...(words.get(l.name.toLowerCase()) ?? [])]
    })),
    ...extra
  ]
}

const title = (s: string): string =>
  s === s.toLowerCase() ? s.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : s

export function discover(docs: Doc[], typeWords: Set<string>): Map<string, string> {
  const found = new Map<string, string>()
  const byPhrase = new Map<string, { label: string; files: Map<string, string[]> }>()
  for (const { file } of docs) {
    const clean = cleanName(splitName(file.name).base)
    const words = clean.split(/[^\p{L}\p{M}]+/u).filter(Boolean)
    for (let i = 0; i < words.length; i++) {
      for (let n = 1; n <= 3 && i + n <= words.length; n++) {
        const part = words.slice(i, i + n)
        const usable = (w: string): boolean =>
          w.length >= 3 && !COMMON.has(w.toLowerCase()) && !typeWords.has(w.toLowerCase())
        if (!part.every(usable)) break
        const label = part.join(' ')
        const k = label.toLowerCase()
        const entry = byPhrase.get(k) ?? { label, files: new Map<string, string[]>() }
        const one = clean.toLowerCase()
        const paths = entry.files.get(one) ?? []
        if (!paths.includes(file.path)) entry.files.set(one, [...paths, file.path])
        byPhrase.set(k, entry)
      }
    }
  }
  for (;;) {
    let top: { label: string; paths: string[]; score: number } | null = null
    for (const { label, files } of byPhrase.values()) {
      const open = [...files.values()].map((p) => p.filter((x) => !found.has(x)))
      const distinct = open.filter((p) => p.length).length
      if (distinct < 3) continue
      const score = distinct * (1 + 0.6 * (label.split(' ').length - 1))
      if (!top || score > top.score) top = { label, paths: open.flat(), score }
    }
    if (!top) return found
    for (const p of top.paths) found.set(p, title(top.label))
  }
}

const SOURCE = new Set([
  'c',
  'cc',
  'cpp',
  'cxx',
  'h',
  'hpp',
  'cs',
  'java',
  'go',
  'rs',
  'pas',
  'asm'
])
const BUILT = new Set(['exe', 'o', 'obj', 'out', 'class', 'pdb', 'ilk', 'dll', 'lib', 'a'])

export function programs(files: FileInfo[]): Map<string, string> {
  const byName = new Map<string, FileInfo[]>()
  for (const f of files) {
    if (!SOURCE.has(f.ext) && !BUILT.has(f.ext)) continue
    const k = splitName(f.name).base.toLowerCase()
    byName.set(k, [...(byName.get(k) ?? []), f])
  }
  const found = new Map<string, string>()
  for (const group of byName.values()) {
    const exts = new Set(group.map((f) => f.ext))
    const compiled = ['o', 'obj', 'class'].some((e) => exts.has(e))
    const source = [...exts].some((e) => SOURCE.has(e))
    const built = [...exts].some((e) => BUILT.has(e))
    if (exts.size < 2 || !built || !(compiled || source)) continue
    for (const f of group) found.set(f.path, splitName(group[0].name).base)
  }
  return found
}

export function organize(
  docs: Doc[],
  base: string,
  myTopics: WordList[],
  myTypes: WordList[],
  taught: Taught[] = [],
  existing?: Existing,
  shelved: Example[] = []
): Map<string, Plan> {
  const known = merged(myTopics, SUBJECTS)
  const knownNames = new Set(known.map((s) => sameName(s.name)))
  const folderTopics = (existing?.topics ?? []).filter((t) => !knownNames.has(sameName(t.name)))
  const fromFolder = new Set(folderTopics.map((t) => t.name))
  const subjects = [...known, ...folderTopics]
  const types = merged(myTypes, TYPES)
  const typeWords = new Set(
    types.flatMap((t) => [t.name, ...t.keywords]).flatMap((w) => w.toLowerCase().split(/\s+/))
  )
  const programOf = programs(docs.map((d) => d.file))
  const picked = docs.map((doc) => {
    const kind = categoryOf(doc.file.name, doc.file.ext)
    if (UNREAD_KINDS.has(kind))
      return {
        doc,
        kind,
        subject: null,
        byName: false,
        words: null,
        type: null,
        unsure: false,
        second: null
      }
    const matches = best(subjects, doc, courseOf(doc.text)).filter((m) =>
      fromFolder.has(m.name) ? m.inName : m.inName || (m.solid && !PICTURES.has(kind))
    )
    const mine = matches.find((m) => fromFolder.has(m.name))
    if (mine && !existing?.topicHome(matches[0].name))
      matches.sort((a, b) => Number(b === mine) - Number(a === mine))
    const [first, second] = matches
    const kinds = best(types, doc)
    const type = kinds.find((t) => t.inName) ?? (kinds[0]?.score >= 4 ? kinds[0] : null)
    const byText = !STANDALONE.has(type?.name.toLowerCase() ?? '') && first?.score >= 5
    const subject = first && (first.inName || byText) ? first : null
    return {
      doc,
      kind,
      subject: subject?.name ?? null,
      byName: !!subject?.inName,
      words: doc.text.replace(/\s/g, '').length >= ENOUGH ? wordsOf(doc.text) : null,
      type: type?.name ?? null,
      unsure:
        !!subject &&
        !subject.inName &&
        !subject.inCourse &&
        !!second &&
        first.score < second.score * 1.3,
      second: second?.name ?? null
    }
  })
  const corpus = picked.map((p) => p.words).filter((w): w is Words => !!w)
  const examples = new Map<string, { label: string; words: Words }>()
  for (const p of picked)
    if (p.subject && p.byName && p.words)
      examples.set(cleanName(splitName(p.doc.file.name).base).toLowerCase(), {
        label: p.subject,
        words: p.words
      })
  const readsLike = trainer([...examples.values()], corpus)
  const alike = new Set<string>()
  for (const p of picked) {
    if (p.subject || !p.words || PICTURES.has(p.kind)) continue
    if (p.type && STANDALONE.has(p.type.toLowerCase())) continue
    const guess = readsLike(p.words)
    if (!guess || guess.score < READS_LIKE.score || guess.margin < READS_LIKE.margin) continue
    p.subject = guess.label
    alike.add(p.doc.file.path)
  }
  const byFile = new Map(picked.map((p) => [p.doc.file.name, p]))
  for (const names of series([...byFile.keys()]).values()) {
    const members = names.map((n) => byFile.get(n)!)
    const votes = new Map<string, number>()
    for (const { subject } of members)
      if (subject) votes.set(subject, (votes.get(subject) ?? 0) + 1)
    const [top] = [...votes].sort((a, b) => b[1] - a[1])
    if (!top || top[1] < members.length * 0.75) continue
    for (const p of members) if (!p.byName) p.subject = top[0]
  }
  const lessons = taught
    .filter((t) => t.words.length)
    .map((t) => ({ label: t.folder, words: new Map(t.words.map((w) => [w, 1])) }))
  const taughtBy = trainer(lessons, [...corpus, ...lessons.map((l) => l.words)])
  const beside = trainer(shelved, [...corpus, ...shelved.map((s) => s.words)])
  const repeated = discover(
    picked
      .filter((p) => !programOf.has(p.doc.file.path) && !p.subject && !UNREAD_KINDS.has(p.kind))
      .map((p) => p.doc),
    typeWords
  )
  const plans = new Map<string, Plan>()
  for (const p of picked) {
    const { file } = p.doc
    const program = programOf.get(file.path)
    if (program) {
      const named: Doc = { file: { ...file, name: program, ext: '' }, text: '' }
      const about = best(subjects, named).find((m) => m.inName)?.name ?? 'Programming'
      const work = best(types, named).find((m) => m.inName)?.name
      const names = [about, work, program].filter((x): x is string => !!x)
      plans.set(file.path, {
        kind: 'move',
        file,
        to: path.join(
          existing?.topicHome(about) ?? path.join(base, safeSegment(about)),
          ...names.slice(1).map(safeSegment),
          file.name
        ),
        ruleId: BUILT_IN.organize,
        ruleName: `${names.join(' · ')} (program files kept together)`
      })
      continue
    }
    const lesson = p.words && lessons.length ? taughtBy(p.words) : null
    if (lesson && lesson.score >= TAUGHT) {
      plans.set(file.path, planWith(file, lesson.label, 'Reads like files you put in'))
      continue
    }
    const alone = !!p.type && STANDALONE.has(p.type.toLowerCase())
    const kin =
      shelved.length && !p.subject && p.words && !alone && !PICTURES.has(p.kind)
        ? beside(p.words)
        : null
    const besideKin = kin && planBeside(file, kin)
    if (besideKin) {
      plans.set(file.path, besideKin)
      continue
    }
    const subject = p.subject ?? repeated.get(file.path) ?? null
    const media = DATED.has(p.kind)
    const type = media ? null : p.type
    if (!subject && !type && p.kind === 'other') {
      plans.set(file.path, { kind: 'none', file, reason: 'Tidy can’t tell what it is' })
      continue
    }
    const parts = subject
      ? [subject, type]
      : type
        ? [COURSE.has(type.toLowerCase()) ? 'Coursework' : null, type]
        : [
            BY_KIND[p.kind as Exclude<Category, 'other'>],
            media ? String(new Date(file.dateMs ?? file.mtimeMs).getFullYear()) : null
          ]
    const names = parts.filter((x): x is string => !!x)
    const standing = type && STANDALONE.has(type.toLowerCase()) ? existing?.place(null, type) : null
    const home =
      standing ??
      (subject || (type && !COURSE.has(type.toLowerCase())) ? existing?.place(subject, type) : null)
    const shelf = !subject && !type && BY_KIND[p.kind as Exclude<Category, 'other'>]
    const kindHome =
      shelf && shelf !== UNSORTED ? existing?.kindHome([shelf, CATEGORY_LABELS[p.kind]]) : null
    const to = path.join(
      home ??
        (kindHome
          ? path.join(kindHome, ...names.slice(1).map(safeSegment))
          : path.join(base, ...names.map(safeSegment))),
      file.name
    )
    if (to.toLowerCase() === file.path.toLowerCase()) {
      plans.set(file.path, { kind: 'none', file, reason: 'Already in the right folder' })
      continue
    }
    plans.set(file.path, {
      kind: 'move',
      file,
      to,
      subject,
      type,
      ...(p.unsure && {
        unsure: true,
        ...(p.second && {
          other: {
            label: p.second,
            folder:
              existing?.place(p.second, type) ??
              path.join(base, ...[p.second, type].filter((x) => x !== null).map(safeSegment))
          }
        })
      }),
      ruleId: BUILT_IN.organize,
      ruleName:
        names.join(' · ') +
        (alike.has(file.path)
          ? ` (reads like your other ${subject} files)`
          : p.unsure
            ? ' (best guess)'
            : '')
    })
  }
  return plans
}
