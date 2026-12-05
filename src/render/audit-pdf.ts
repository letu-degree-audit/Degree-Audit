// Draws an audit as a letter-size PDF, laid out like the old MyLETU degree audit:
// the student's details, then each program's sections, with the course that filled
// each requirement next to it, or a blank.

import { jsPDF } from 'jspdf'
import autoTable, { type CellDef, type RowInput } from 'jspdf-autotable'
import type { Audit, AuditSection, CourseTaken } from '../model/audit.ts'
import { courseTitle } from '../data/course-titles.ts'

const NAVY = '#001439'
const GOLD = '#f8b435'
const GREY = '#555555'
const RED = '#b91c1c'
const DARK_GREEN = '#14532d'
const STATUS_COLORS: Record<string, string> = {
  'Completed': DARK_GREEN,
  'In progress': '#2f855a',
  'Planned': '#92600a',
}

const MARGIN = 40
const TOP = 56
const BOTTOM = 44

// Marks the cell that gets a line drawn in it for a course to fill in
const BLANK: CellDef = { content: '' }

export function auditPdf(audit: Audit): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const { student } = audit
  doc.setProperties({ title: pdfTitle(audit) })

  const year = catalogName(student)
  const named = (code: string) => `${code} ${courseTitle(code, year) ?? ''}`.trim()
  const columns = ['Course needed', 'Completed', ...(audit.hasTranscript ? ['Term'] : []), 'Hrs', 'Grd', 'Status']

  // One row: what's needed, then the course that filled it, or a blank
  const row = (needed: string, taken: CourseTaken | null): RowInput => {
    const textColor = taken?.status ? STATUS_COLORS[taken.status] : RED
    // A completed course missing from the transcript was transferred in
    const term = taken?.term ?? (taken?.status === 'Completed' ? 'OTHER' : '')
    return [
      needed,
      taken ? taken.code : BLANK,
      ...(audit.hasTranscript ? [term] : []),
      String(taken?.hours ?? ''),
      taken?.grade ?? '',
      taken?.status ?? '',
    ].map((cell): CellDef => (cell === BLANK ? BLANK : { content: cell as string, styles: { textColor } }))
  }

  const sectionRows = (s: AuditSection): RowInput[] => {
    const rows: RowInput[] = [[
      { content: s.hours ? `${s.title}, ${s.hours} hrs` : s.title, colSpan: columns.length - 1, styles: { fontStyle: 'bold', cellPadding: { top: 8, bottom: 2, left: 3, right: 3 } } },
      { content: s.complete ? 'COMPLETE' : 'INCOMPLETE', styles: { fontStyle: 'bold', fontSize: 7.5, textColor: s.complete ? DARK_GREEN : RED, halign: 'right', valign: 'bottom' } },
    ]]

    for (const r of s.requirements) {
      if (r.kind === 'text') {
        rows.push([{ content: r.text, colSpan: columns.length, styles: { fontStyle: 'bolditalic', textColor: GREY, cellPadding: { top: 3, bottom: 1, left: 10, right: 3 } } }])
        continue
      }
      if (r.kind === 'course') {
        // Titles can have spaces and "&", so a bar sets the options apart more clearly than "or"
        rows.push(row([r.code, ...r.alternatives].map(named).join('  |  '), r.filledBy))
        continue
      }
      // An elective lists every course counting toward it, then a blank if it's still open.
      // Its label only needs a line when it differs from the section's.
      if (r.label !== s.title) {
        rows.push([{ content: `${r.label}, ${r.hours} hrs`, colSpan: columns.length, styles: { fontStyle: 'italic', cellPadding: { top: 3, bottom: 1, left: 10, right: 3 } } }])
      }
      for (const t of r.filledBy) rows.push(row(named(t.code), t))
      if (r.open) rows.push(row('', null))
    }
    return rows
  }

  // The program's name is part of the table's head, so it repeats on every page the table reaches
  const table = (title: string, body: RowInput[], startY: number) => {
    autoTable(doc, {
      startY,
      theme: 'plain',
      margin: { top: TOP, bottom: BOTTOM, left: MARGIN, right: MARGIN },
      rowPageBreak: 'avoid',
      styles: { fontSize: 9, cellPadding: 2.5, textColor: '#1a1a1a' },
      columnStyles: Object.fromEntries(columns.slice(1).map((name, i) => [i + 1, { cellWidth: COLUMN_WIDTHS[name] }])),
      head: [
        [{ content: title, colSpan: columns.length, styles: { fontSize: 11, fontStyle: 'bold', textColor: NAVY, lineColor: NAVY, lineWidth: { bottom: 1 } } }],
        columns.map((name) => ({ content: name, styles: { fontSize: 8, fontStyle: 'normal', textColor: GREY } })),
      ],
      body,
      didDrawCell: ({ cell }) => {
        if (cell.raw !== BLANK) return
        doc.setDrawColor(RED).setLineWidth(0.75)
        doc.line(cell.x + 3, cell.y + cell.height - 2, cell.x + cell.width - 3, cell.y + cell.height - 2)
      },
    })
    return lastTableEnd(doc) + 14
  }

  let y = drawStudentDetails(doc, audit)
  for (const program of audit.programs) y = table(program.title, program.sections.flatMap(sectionRows), y)
  if (audit.unused.length) table('Courses unused in audit', audit.unused.map((t) => row(named(t.code), t)), y)

  drawPageFrames(doc, student.name)
  return doc
}

export function pdfFileName(audit: Audit): string {
  return `${pdfTitle(audit).replace(/[\\/:*?"<>|]/g, '')}.pdf`
}

const COLUMN_WIDTHS: Record<string, number> = { Completed: 58, Term: 38, Hrs: 24, Grd: 24, Status: 58 }

const pdfTitle = (audit: Audit) => (audit.student.name ? `Degree Audit - ${audit.student.name}` : 'Degree Audit')

const lastTableEnd = (doc: jsPDF) => (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY

// The report prints "2023"; the catalog it means is "2023-2024"
const catalogName = ({ catalogYear }: Audit['student']) => (catalogYear ? `${catalogYear}-${Number(catalogYear) + 1}` : undefined)

// "Minor: Mathematics", or "Minors: Mathematics, Physics"
const listed = (label: string, items: string[]) => (items.length ? `${label}${items.length > 1 ? 's' : ''}: ${items.join(', ')}` : '')

// Returns where the tables should start
function drawStudentDetails(doc: jsPDF, audit: Audit): number {
  const { student, totalHours, notes } = audit
  const width = doc.internal.pageSize.getWidth() - MARGIN * 2
  const leftWidth = width * 0.62

  let y = TOP + 8
  doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(NAVY)
  doc.text(student.name ?? 'Degree Audit', MARGIN, y)

  // Two columns of "Label: value" lines. Anything the student doesn't have is left out.
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor('#1a1a1a')
  const column = (x: number, columnWidth: number, details: string[]) => {
    const wrapped = details.filter(Boolean).flatMap((d) => doc.splitTextToSize(d, columnWidth) as string[])
    wrapped.forEach((line, i) => doc.text(line, x, y + 13 * (i + 1)))
    return y + 13 * wrapped.length
  }
  y = Math.max(
    column(MARGIN, leftWidth - 12, [
      student.degree ? `Degree: ${student.degree}` : '',
      listed('Major', student.majors),
      listed('Concentration', student.specializations),
      listed('Minor', student.minors),
    ]),
    column(MARGIN + leftWidth, width - leftWidth, [
      student.catalogYear ? `Catalog: ${catalogName(student)}` : '',
      student.cumulativeGPA ? `GPA: ${student.cumulativeGPA}` : '',
      totalHours ? `Hours required: ${totalHours}` : '',
    ]),
  )

  doc.setFont('helvetica', 'italic')
  for (const line of notes.flatMap((n) => doc.splitTextToSize(`* ${n}`, width) as string[])) doc.text(line, MARGIN, (y += 13))

  return y + 14
}

// Drawn last, once the page count is known
function drawPageFrames(doc: jsPDF, name: string | null) {
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()
  const pages = doc.getNumberOfPages()
  const generated = new Date().toLocaleDateString()

  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(NAVY)
    doc.text('LETU Degree Audit', MARGIN, 32)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(GREY)
    if (name) doc.text(name, width - MARGIN, 32, { align: 'right' })
    doc.setDrawColor(GOLD).setLineWidth(2)
    doc.line(MARGIN, 39, width - MARGIN, 39)

    doc.setFontSize(7)
    doc.text('Not an official record. Program completion must be verified by the Registrar.', MARGIN, height - 24)
    doc.text(`Generated ${generated} · Page ${page} of ${pages}`, width - MARGIN, height - 24, { align: 'right' })
  }
}
