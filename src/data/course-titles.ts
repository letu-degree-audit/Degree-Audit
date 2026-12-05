// Look up a course's title in the saved catalog data.
//
// The data comes from scripts/extract-titles.js, one JSON file per catalog
// year in course-titles/.

import { normalizeCourseCode } from '../model/course-code.ts'

interface CourseRange {
  subject: string
  from: number
  to: number
  title: string
}

interface CatalogTitles {
  courses: Record<string, string>
  ranges: Record<string, CourseRange>
}

// Load every year's file, so a new catalog year needs no code change.
const files = import.meta.glob<CatalogTitles>('./course-titles/*.json', {
  eager: true,
  import: 'default',
})

// [{ year: '2026-2027', data }, ...], newest first
const catalogs = Object.entries(files)
  .map(([path, data]) => ({ year: path.match(/(\d{4}-\d{4})\.json$/)![1], data }))
  .sort((a, b) => b.year.localeCompare(a.year))

/**
 * Find a course's title, or undefined if no catalog has it. Accepts the code
 * the way the progress report ("COSC-3403"), transcript ("COSC1303"), or
 * catalog ("COSC 1303") writes it.
 *
 * The student's own catalog year is checked first, then the others, newest
 * first. An exact match in any year wins over a range, so a real title always
 * beats a generic one like "Special Topics".
 */
export function courseTitle(code: string, catalogYear?: string): string | undefined {
  const normalized = normalizeCourseCode(code)
  if (!normalized) return undefined

  const [subject, number] = normalized.split(' ')

  const ordered = [
    ...catalogs.filter((c) => c.year === catalogYear),
    ...catalogs.filter((c) => c.year !== catalogYear),
  ]

  for (const { data } of ordered) {
    const title = data.courses[normalized]
    if (title) return title
  }

  for (const { data } of ordered) {
    for (const range of Object.values(data.ranges)) {
      if (range.subject === subject && inRange(Number(number), range)) return range.title
    }
  }

  return undefined
}

/**
 * The number must fall between the range's ends, and so must its last digit
 * (the credit hours). That puts HNRS 3031 in "Seminar Topics" (3001-3991,
 * 1 hour) rather than "Special Topics" (3003-3993, 3 hours).
 */
function inRange(number: number, range: CourseRange): boolean {
  const hours = number % 10
  return (
    number >= range.from &&
    number <= range.to &&
    hours >= range.from % 10 &&
    hours <= range.to % 10
  )
}
