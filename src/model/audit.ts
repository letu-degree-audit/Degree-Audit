// The audit as the page draws it, laid out like the old MyLETU degree audit.
// buildAudit() makes one from a progress report and, optionally, a transcript.

import type { StudentInfo } from '../parser/progress-report.ts'

export interface Audit {
  student: StudentInfo
  totalHours: number | null // hours the degree requires
  hasTranscript: boolean // the page only shows the Term column with one
  notes: string[]
  programs: AuditProgram[] // each major and minor, in the report's order
  unused: CourseTaken[] // courses that count toward nothing
}

export interface AuditProgram {
  title: string
  sections: AuditSection[]
}

// "Major Courses 82 Hrs ... INCOMPLETE"
export interface AuditSection {
  title: string
  hours: number | null
  complete: boolean
  requirements: Requirement[]
}

export type Requirement =
  // One required course: "MATH1423", filled by MATH1342. alternatives are "OR 1 of the following" options.
  | { kind: 'course'; code: string; alternatives: string[]; filledBy: CourseTaken | null }
  // "Civic Engagement 6 Hrs": every course counting toward it that's at least planned.
  // open: the report doesn't show it done or fully planned, so it gets a blank.
  | { kind: 'elective'; label: string; hours: number | null; filledBy: CourseTaken[]; open: boolean }
  // A line in place of courses: "OR" between options, or why a section shows none
  | { kind: 'text'; text: string }

export interface CourseTaken {
  code: string // "COSC 1303"
  term: string | null // "FA24", from the transcript
  hours: number | null
  grade: string | null
  status: 'Completed' | 'In progress' | 'Planned' | null // null shows nothing
}
