// Reads a Colleague progress report: the student details at the top, and the
// courses listed under each requirement.

import type { TextLine } from './lines.ts'

// The date line at the top of each printed page, and the "about:blank" footer
const PAGE_MARGIN = /^about:blank|^\d+\/\d+\/\d+, \d+:\d+/

// What a requirement or section needs: "Complete all of the following items." or
// "Complete 2 of the following 9 items.", then its progress
const RULE_LINE = /^Complete (all|\d+) of the following (?:\d+ )?items\./

// The details at the top of the report
export interface StudentInfo {
  name: string | null
  cumulativeGPA: string | null
  degree: string | null
  majors: string[]
  minors: string[]
  specializations: string[] // concentrations
  catalogYear: string | null // "2023", from "Catalog: 2023"
}

// Everything the report says, as printed, before any interpretation. Levels are
// told apart by font size and indentation, not by their names.
export interface ProgressReport {
  student: StudentInfo
  totalCredits: { earned: number; required: number } | null // "Total Credits 130 of 126"
  requirements: ReportRequirement[] // "Required Courses", "Mathematics Minor", "Other Courses", …
}

export interface ReportRequirement {
  title: string
  subrequirements: ReportSubrequirement[]
}

// "A. Major Courses"
export interface ReportSubrequirement {
  title: string
  description: string // "Complete COSC-3303, … and Complete COSC-4503 or COSC-4153."
  choose: number | null // "Complete 2 of the following 9 items." -> 2; null for "all"
  groups: ReportGroup[]
}

// "1. Required Courses", or the unnumbered group of a subrequirement that has just one
export interface ReportGroup {
  title: string | null
  fulfilled: boolean // marked "Fulfilled": not needed, another option satisfied it
  // "Fully Planned 3 of 6 Credits Completed." -> { done: 3, needed: 6, unit: 'credits', fullyPlanned: true }.
  // Fewer courses needed than listed ("0 of 1 Courses" for two courses) means a choice.
  counter: { done: number; needed: number; unit: 'courses' | 'credits'; fullyPlanned: boolean } | null
  notes: string[] // "HNRS 3003 to count for Biblical Engagement"
  courses: ReportEntry[]
}

const STATUSES = ['Completed', 'In-Progress', 'Planned', 'Registered', 'Not Started', 'Fulfilled', 'Transfer Equivalency'] as const

export interface ReportEntry {
  code: string | null // "COSC-3603", or "HIST-ELEC" for transfer credit; null for an empty "Not Started" slot
  status: (typeof STATUSES)[number]
  grade: string | null
}

const isStatus = (text: string): text is ReportEntry['status'] => (STATUSES as readonly string[]).includes(text)

const newGroup = (title: string | null, fulfilled = false): ReportGroup => ({ title, fulfilled, counter: null, notes: [], courses: [] })

// Reads the whole report, level by level. Levels are told apart by font size and
// indentation compared with each other, never fixed numbers, since the print
// scale varies: top headings were 9.7, 13.5 and 9.0 pt on three reports.
export function extractProgressReport(lines: TextLine[]): ProgressReport {
  // Everything before "Total Credits 130 of 126" is the student header
  const totalIndex = lines.findIndex((l) => /^Total Credits [\d.]+ of [\d.]+$/.test(l.text.trim()))
  const total = lines[totalIndex]?.text.match(/([\d.]+) of ([\d.]+)/)
  const body = lines.slice(totalIndex + 1).filter((l) => !PAGE_MARGIN.test(l.text.trim()))

  // Top headings ("General Education", "Mathematics Minor", "Other Courses") are in the largest font
  const headingSize = Math.max(...body.map((l) => l.fontSize))
  const isHeading = (l: TextLine) => l.fontSize > headingSize - 0.3

  const requirements: ReportRequirement[] = []
  let section: ReportSubrequirement | null = null
  let group: ReportGroup | null = null
  let entry: ReportEntry | null = null
  let describing = false // between a section's title and its rule line
  let listing = false // after a group's "Credit details for" line, where its courses are

  for (const line of body) {
    const text = line.text.trim()

    if (isHeading(line)) {
      requirements.push({ title: text, subrequirements: [] })
      section = group = entry = null
      continue
    }

    // "A. Major Courses" starts a section; its description runs until its rule line
    const lettered = text.match(/^[A-Z]\.\s+(.+)$/)
    if (lettered && requirements.length) {
      section = { title: lettered[1], description: '', choose: null, groups: [] }
      requirements[requirements.length - 1].subrequirements.push(section)
      group = entry = null
      describing = true
      continue
    }

    // A course is its status, then its code, then its grade if it has one
    if (isStatus(text) && requirements.length && !describing) {
      // "Other Courses" lists its courses straight under the heading, with no section or group
      if (!section) {
        section = { title: requirements[requirements.length - 1].title, description: '', choose: null, groups: [] }
        requirements[requirements.length - 1].subrequirements.push(section)
      }
      if (!group) section.groups.push((group = newGroup(null)))
      entry = { code: null, status: text, grade: null }
      group.courses.push(entry)
      continue
    }
    if (entry && !entry.code && /^[A-Z]{3,5}-(\d{3,4}|ELEC)$/.test(text)) {
      entry.code = text
      continue
    }
    if (entry?.code && !entry.grade && /^([A-D][+-]?|F|P|S|U|T|IP|W)$/.test(text)) {
      entry.grade = text
      continue
    }

    if (!section) continue

    if (describing) {
      const rule = text.match(RULE_LINE)
      if (rule) {
        section.choose = rule[1] === 'all' ? null : Number(rule[1])
        describing = false
      } else {
        section.description = `${section.description} ${text}`.trim()
      }
      continue
    }

    // "1. Required Courses", or "2. EEGR Courses Fulfilled" for an option that wasn't needed
    const numbered = text.match(/^\d+\.\s+(.+?)(\s+Fulfilled)?$/)
    // "Fully Planned 14 of 16 Courses Completed." or "3 of 6 Credits Completed."
    const counter = text.match(/([\d.]+) of ([\d.]+) (Courses|Credits) Completed\b/)

    if (numbered) {
      section.groups.push((group = newGroup(numbered[1], !!numbered[2])))
      entry = null
      listing = false
    } else if (counter) {
      // A section with only one group skips its "1." line
      if (!group) {
        section.groups.push((group = newGroup(null)))
        listing = false
      }
      const unit = counter[3] === 'Courses' ? 'courses' : 'credits'
      group.counter = { done: Number(counter[1]), needed: Number(counter[2]), unit, fullyPlanned: text.startsWith('Fully Planned') }
    } else if (text.startsWith('Credit details for')) {
      listing = true
    } else if (group && !listing) {
      group.notes.push(text) // "HNRS 2043 = THEO 2043"
    }
  }

  return {
    student: extractStudentInfo(lines),
    totalCredits: total ? { earned: Number(total[1]), required: Number(total[2]) } : null,
    requirements,
  }
}

// Extracts the student details at the top of the report
function extractStudentInfo(lines: { text: string; x: number }[]): StudentInfo {
  const info: StudentInfo = {
    name: null,
    cumulativeGPA: null,
    degree: null,
    majors: [],
    minors: [],
    specializations: [],
    catalogYear: null,
  }

  const lists = new Map([
    ['Majors:', info.majors],
    ['Minors:', info.minors],
    ['Specializations:', info.specializations],
  ])

  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].text.trim()

    // NAME
    // Example:
    // John Doe (1234567)
    const nameMatch = text.match(/^(.+?)\s+\(\d+\)$/)

    if (nameMatch) {
      info.name = nameMatch[1].trim()
      continue
    }

    // CUMULATIVE GPA
    // Example:
    // Cumulative GPA: 3.333 (2.000 required)
    const gpaMatch = text.match(/^Cumulative GPA:\s*([\d.]+)/i)

    if (gpaMatch) {
      info.cumulativeGPA = gpaMatch[1]
      continue
    }

    // DEGREE
    // Example:
    // Degree: Bachelor of Science
    const degreeMatch = text.match(/^Degree:\s*(.+)$/i)

    if (degreeMatch) {
      info.degree = degreeMatch[1].trim()
      continue
    }

    // CATALOG YEAR
    // Example:
    // Catalog: 2023
    const catalogMatch = text.match(/^Catalog:\s*(\d{4})$/i)

    if (catalogMatch) {
      info.catalogYear = catalogMatch[1]
      continue
    }

    // MAJORS, MINORS, SPECIALIZATIONS, DEPARTMENTS
    // Each one is on its own indented line under its label:
    //
    // Minors:
    //   Mathematics
    const list = lists.get(text)

    if (list) {
      const label = lines[i]
      while (lines[i + 1]?.x > label.x) list.push(lines[++i].text.trim())
      continue
    }
  }

  return info
}

// A finished section prints as just its rule line ("Complete all of the following
// items. 2 of 2 Completed. Show Details") unless Expand All was clicked first.
// Whatever belongs to a rule line is indented under it, so a rule line followed by
// a line that isn't indented further printed without its courses.
export function hasCollapsedSections(lines: { text: string; x: number }[]): boolean {
  const content = lines.filter((l) => !PAGE_MARGIN.test(l.text.trim()))
  return content.some((line, i) => RULE_LINE.test(line.text.trim()) && content[i + 1] && content[i + 1].x < line.x + 5)
}
