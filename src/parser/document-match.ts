// Checks that a progress report and transcript belong together: the same student,
// from about the same point in their progress. Reads only the numbers both print.

import type { TextLine } from './lines.ts'

const first = (lines: TextLine[], pattern: RegExp) =>
  lines.map((line) => line.text.match(pattern)).find(Boolean) ?? null

export function compareDocuments(report?: TextLine[], transcript?: TextLine[]): { rejected?: string; warning?: string } {
  if (!report || !transcript) return {}

  const reportId = first(report, /^.+ \((\d+)\)$/)?.[1]
  const transcriptId = first(transcript, /^ID Number: (\d+)/)?.[1]
  if (reportId !== transcriptId) return { rejected: 'the progress report and transcript are for different students.' }

  // The transcript's last Cum row: attempted, earned, points, divisor, GPA
  const cum = transcript.map((line) => line.text.match(/^Cum [\d.]+ ([\d.]+) [\d.]+ [\d.]+ ([\d.]+)/)).findLast(Boolean)
  const gpa = first(report, /^Institution GPA: ([\d.]+)/)?.[1]
  // The line after "Total Credits 130 of 126" starts with completed credits: "106 12 12"
  const credits = report[report.findIndex((line) => line.text.startsWith('Total Credits ')) + 1]?.text.match(/^[\d.]+/)?.[0]

  // The transcript rounds GPA to two places
  if (Math.abs(Number(gpa) - Number(cum?.[2])) <= 0.0051 && Number(credits) === Number(cum?.[1])) return {}

  const reportPrinted = first(report, /^(\d+\/\d+\/\d+),/)?.[1]
  const transcriptPrinted = first(transcript, /^Printed on (\S+)/)?.[1]
  return {
    warning: `The progress report (printed ${reportPrinted}) and transcript (printed ${transcriptPrinted}) show different GPA or credits, so one may be out of date.`,
  }
}
