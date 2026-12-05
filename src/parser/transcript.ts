// Reads an unofficial transcript: its semesters, the courses taken in each, and
// each semester's term and cumulative totals.

import type { TextLine } from './lines.ts'

export function extractSemesters(lines: TextLine[]) {
  const semesters: { name: string; index: number }[] = []

  lines.forEach((line, i) => {
    const match = line.text.match(/(Fall|Spring|Summer|Winter)\s+Semester\s+(\d{4})/i)
    if (match) {
      semesters.push({
        name: `${match[1]} Semester ${match[2]}`,
        index: i,
      })
    }
  })
  return semesters
}

// Extract course rows under each semester
export function extractCourses(lines: TextLine[]) {
  const courses: {
    semester: string
    code: string
    title: string
    grade: string
    credits: string
    points: string
    gpa: string
  }[] = []

  const semesters = extractSemesters(lines)
  const termCum = extractTermCum(lines)
  for (let s = 0; s < semesters.length; s++) {
    const sem = semesters[s]
    const next = semesters[s + 1]?.index ?? lines.length
    const semTerm = termCum.find((termCum) => termCum.semester === sem.name)
    const gpa = semTerm?.term.gpa ?? ''

    for (let i = sem.index + 1; i < next; i++) {
      const text = lines[i].text.trim()
      const match = text.match(/^([A-Z]{3,4}\d{3,4})\s+(.+?)\s+([A-F][+-]?)\s+(\d+\.\d+)\s+(\d+\.\d+)/)

      if (match) {
        courses.push({
          semester: sem.name,
          code: match[1],
          title: match[2],
          grade: match[3],
          credits: match[4],
          points: match[5],
          gpa,
        })
      }
    }
  }
  return courses
}

export type TranscriptCourse = ReturnType<typeof extractCourses>[number]

// Extract Term and Cum blocks
export function extractTermCum(lines: TextLine[]) {
  const results: {
    semester: string
    term: { attempt: string; earned: string; points: string; divisor: string; gpa: string }
    cum: { attempt: string; earned: string; points: string; divisor: string; gpa: string }
  }[] = []

  const semesters = extractSemesters(lines)

  for (let s = 0; s < semesters.length; s++) {
    const sem = semesters[s]
    const next = semesters[s + 1]?.index ?? lines.length

    let term = null
    let cum = null

    for (let i = sem.index; i < next; i++) {
      const text = lines[i].text.trim()

      // Term row
      if (text.startsWith('Term')) {
        const nums = text.match(/([\d.]+)/g)
        if (nums && nums.length >= 5) {
          term = {
            attempt: nums[0],
            earned: nums[1],
            points: nums[2],
            divisor: nums[3],
            gpa: nums[4],
          }
        }
      }

      // Cum row
      if (text.startsWith('Cum')) {
        const nums = text.match(/([\d.]+)/g)
        if (nums && nums.length >= 5) {
          cum = {
            attempt: nums[0],
            earned: nums[1],
            points: nums[2],
            divisor: nums[3],
            gpa: nums[4],
          }
        }
      }
    }

    if (term || cum) {
      results.push({
        semester: sem.name,
        term: term ?? { attempt: '', earned: '', points: '', divisor: '', gpa: '' },
        cum: cum ?? { attempt: '', earned: '', points: '', divisor: '', gpa: '' },
      })
    }
  }

  return results
}

// Combine it all
export function extractTranscriptData(lines: TextLine[]) {
  return {
    semesters: extractSemesters(lines),
    courses: extractCourses(lines),
    termCum: extractTermCum(lines),
  }
}

// "Fall Semester 2025" -> "FA25"
export function formatSemester(semester: string): string {
  const match = semester.match(/(Fall|Spring|Summer|Winter)\s+Semester\s+(\d{4})/i)

  if (!match) {
    return semester
  }

  const semesterCodes: Record<string, string> = {
    fall: 'FA',
    spring: 'SP',
    summer: 'SU',
    winter: 'WI',
  }

  const season = match[1].toLowerCase()

  // "2025" -> "25"
  const year = match[2].slice(-2)

  return `${semesterCodes[season]}${year}`
}
