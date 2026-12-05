// Turns a progress report, and optionally a transcript, into the audit the page
// draws: which course filled each requirement, with substitutes paired up and
// options the student no longer needs dropped.

import type { ProgressReport, ReportEntry, ReportGroup, ReportRequirement, ReportSubrequirement } from '../parser/progress-report.ts'
import { formatSemester, type TranscriptCourse } from '../parser/transcript.ts'
import type { Audit, AuditSection, CourseTaken, Requirement } from './audit.ts'
import { normalizeCourseCode } from './course-code.ts'

type CourseRequirement = Extract<Requirement, { kind: 'course' }>
type Take = (entry: ReportEntry) => CourseTaken | null

const OR: Requirement = { kind: 'text', text: 'OR' }

// Not Started and Fulfilled courses haven't filled anything
const STATUS: Partial<Record<ReportEntry['status'], CourseTaken['status']>> = {
  'Completed': 'Completed',
  'Transfer Equivalency': 'Completed',
  'In-Progress': 'In progress',
  'Planned': 'Planned',
  'Registered': 'Planned',
}

export function buildAudit(report: ProgressReport, transcript?: TranscriptCourse[]): Audit {
  const take = (entry: ReportEntry) => toTaken(entry, transcript)

  // A major's block takes every heading until a minor's or another major's.
  // "Other Courses" counts toward nothing.
  const [firstMajor = '', ...otherMajors] = report.student.majors
  const blocks = [{ title: firstMajor, requirements: [] as ReportRequirement[] }]
  let major = blocks[0]
  const unused: CourseTaken[] = []
  for (const requirement of report.requirements) {
    const nextMajor = otherMajors.find((m) => requirement.title.includes(m)) // "BS Theological Studies (On Campus)"
    if (requirement.title === 'Other Courses') unused.push(...entriesOf(requirement).flatMap((e) => take(e) ?? []))
    else if (requirement.title.endsWith(' Minor')) blocks.push({ title: requirement.title, requirements: [requirement] })
    else if (nextMajor) blocks.push((major = { title: nextMajor, requirements: [requirement] }))
    else major.requirements.push(requirement)
  }

  const programs = blocks.map((block) => {
    const subs = block.requirements.flatMap((r) => r.subrequirements.map((sub) => ({ parent: r.title, sub })))
    return {
      title: block.title,
      sections: subs.map(({ parent, sub }) => {
        // A heading used twice ("Math") gets its requirement's name in front
        const repeated = subs.filter((s) => s.sub.title === sub.title).length > 1
        return buildSection(repeated ? `${parent}: ${sub.title}` : sub.title, sub, take)
      }),
    }
  })

  return {
    student: report.student,
    totalHours: report.totalCredits?.required ?? null,
    hasTranscript: transcript !== undefined,
    notes: report.requirements.flatMap(notesOf),
    programs,
    unused,
  }
}

function buildSection(title: string, sub: ReportSubrequirement, take: Take): AuditSection {
  // Without Expand All, a finished section prints with none of its courses
  if (!sub.groups.length) {
    return { title, hours: null, complete: true, requirements: [{ kind: 'text', text: 'Courses not printed. Click Expand All in My Progress before printing.' }] }
  }

  // Groups marked Fulfilled are options the student didn't need
  const groups = sub.groups.filter((g) => !g.fulfilled)

  // "Complete 1 of the following 2 items": until the report marks the extra options
  // Fulfilled, each one shows with OR between them
  if (sub.choose && groups.length > sub.choose) {
    const options = groups.map((g) => requirementsOf([g], title, sub, take))
    return {
      title,
      hours: sum(options.map((o) => o.hours).sort((a, b) => a - b).slice(0, sub.choose)),
      complete: options.filter((o) => o.complete).length >= sub.choose,
      requirements: options.flatMap((o, i) => (i ? [OR, ...o.requirements] : o.requirements)),
    }
  }
  return { title, ...requirementsOf(groups, title, sub, take) }
}

// The rows for some of a section's groups, with their hours and whether they're done
function requirementsOf(groups: ReportGroup[], title: string, sub: ReportSubrequirement, take: Take) {
  const taken: CourseTaken[] = [] // from groups where every listed course is required
  const courses: CourseRequirement[] = []
  const choices: CourseRequirement[] = []
  const electives: Requirement[] = []
  const allOf: ReportGroup[] = []
  let electivesDone = true

  for (const group of groups) {
    const listed = codesOf(group)
    const counter = group.counter
    if (counter?.unit === 'credits') {
      // The report's own counter says how far along it is, which covers transfer credit and waivers
      const filledBy = group.courses.flatMap((e) => take(e) ?? [])
      electives.push({ kind: 'elective', label: group.title ?? title, hours: counter.needed, filledBy, open: counter.done < counter.needed && !counter.fullyPlanned })
      electivesDone &&= counter.done >= counter.needed
    } else if (counter && counter.needed < listed.length) {
      choices.push(...choose(counter.needed, listed, group.courses.flatMap((e) => take(e) ?? [])))
    } else {
      allOf.push(group)
      taken.push(...group.courses.flatMap((e) => take(e) ?? []))
    }
  }

  if (allOf.length) {
    // Required codes are the ones the description names plus any listed but not
    // started, minus codes that belong to this subrequirement's other groups
    const elsewhere = new Set(sub.groups.filter((g) => !allOf.includes(g)).flatMap(codesOf))
    const notStarted = allOf.flatMap((g) => g.courses.filter((e) => e.status === 'Not Started')).flatMap((e) => (e.code && normalizeCourseCode(e.code)) || [])
    const codes = [...new Set([...codesIn(sub.description), ...notStarted])].filter((c) => !elsewhere.has(c))

    const rows: CourseRequirement[] = codes.map((code) => ({ kind: 'course', code, alternatives: [], filledBy: taken.find((t) => t.code === code) ?? null }))

    // A course taken that the description doesn't name is a substitute. It fills the open
    // row with the same course number (EEGR 2053 for ENGR 2053), then a lone leftover
    // fills a lone open row. Any others get rows of their own rather than a guess.
    const leftover = taken.filter((t) => !codes.includes(t.code))
    for (const r of rows.filter((r) => !r.filledBy)) {
      const same = leftover.filter((t) => t.code.slice(-4) === r.code.slice(-4))
      if (same.length === 1) r.filledBy = leftover.splice(leftover.indexOf(same[0]), 1)[0]
    }
    const open = rows.filter((r) => !r.filledBy)
    if (open.length === 1 && leftover.length === 1) open[0].filledBy = leftover.pop() ?? null
    rows.push(...leftover.map((t): CourseRequirement => ({ kind: 'course', code: t.code, alternatives: [], filledBy: t })))
    courses.push(...rows)
  }

  const requirements = [...courses, ...choices, ...electives]
  return {
    hours: sum(requirements.map((r) => (r.kind === 'course' ? hoursOf(r.code) ?? 0 : r.kind === 'elective' ? r.hours ?? 0 : 0))),
    complete: electivesDone && [...courses, ...choices].every((r) => r.filledBy?.status === 'Completed'),
    requirements,
  }
}

// "COSC 4503 or COSC 4153": as many rows as courses required, filled first by
// what's been taken. Open rows list the remaining courses as alternatives.
function choose(count: number, listed: string[], taken: CourseTaken[]): CourseRequirement[] {
  const chosen = taken.slice(0, count)
  const open = listed.filter((code) => !chosen.some((t) => t.code === code))
  const rows: CourseRequirement[] = chosen.map((t) => ({ kind: 'course', code: t.code, alternatives: [], filledBy: t }))
  for (let i = 0; rows.length < count && i < open.length; i++) {
    rows.push({ kind: 'course', code: open[i], alternatives: open.slice(count - chosen.length), filledBy: null })
  }
  return rows
}

function toTaken(entry: ReportEntry, transcript?: TranscriptCourse[]): CourseTaken | null {
  const status = STATUS[entry.status]
  const code = entry.code && normalizeCourseCode(entry.code)
  if (!status || !code) return null

  const row = transcript?.find((t) => normalizeCourseCode(t.code) === code)
  return {
    code,
    term: row ? formatSemester(row.semester) : null,
    hours: row ? Number(row.credits) : hoursOf(code),
    grade: entry.grade,
    status,
  }
}

// LETU course numbers end in their credit hours: COSC 1303 is 3 hours. "HIST ELEC" doesn't say.
const hoursOf = (code: string) => (/\d$/.test(code) ? Number(code.slice(-1)) : null)

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0)

const codesIn = (text: string) =>
  [...text.matchAll(/\b[A-Z]{2,5}[\s-]?\d{4}\b/g)].flatMap((m) => normalizeCourseCode(m[0]) ?? [])

const codesOf = (group: ReportGroup) =>
  [...new Set(group.courses.flatMap((e) => (e.code && normalizeCourseCode(e.code)) || []))]

const entriesOf = (r: ReportRequirement) => r.subrequirements.flatMap((s) => s.groups.flatMap((g) => g.courses))

const notesOf = (r: ReportRequirement) => r.subrequirements.flatMap((s) => s.groups.flatMap((g) => g.notes))
