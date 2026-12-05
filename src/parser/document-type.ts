// Tells what kind of document a PDF is by checking for the lines every document
// of that kind has. Only requires lines every student's copy should have.

import type { TextLine } from './lines.ts'

const TRANSCRIPT_TITLE = 'LeTourneau University Unofficial Transcript'

const TRANSCRIPT_LINES = [/^Name: /, /^ID Number: \d+/, /^Term [\d.]+/, /^Cum [\d.]+/, /^End of Transcript$/]

const PROGRESS_REPORT_LINES = [
  /^.+ \(\d+\)$/, // "Name (1234567)"
  /^Cumulative GPA: [\d.]+ \([\d.]+ required\)$/,
  /^Degree: /,
  /^Catalog: \d{4}$/,
  /^Total Credits [\d.]+ of [\d.]+$/,
  /^Credit details for/,
  /^[A-Z]{3,5}-\d{3,4}$/, // "COSC-1303"
]

export function documentType(lines: TextLine[]): 'progress report' | 'transcript' | 'unknown' {
  const hasAll = (patterns: RegExp[]) => patterns.every((p) => lines.some((line) => p.test(line.text)))

  if (lines[0]?.text === TRANSCRIPT_TITLE && hasAll(TRANSCRIPT_LINES)) return 'transcript'
  if (hasAll(PROGRESS_REPORT_LINES)) return 'progress report'
  return 'unknown'
}
