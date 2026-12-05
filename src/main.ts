import '@fontsource-variable/libre-franklin'
import './style.css'
import { extractPositionedText, type PageText } from './parser/pdf-text.ts'
import { groupLines, type TextLine } from './parser/lines.ts'
import { documentType } from './parser/document-type.ts'
import { compareDocuments } from './parser/document-match.ts'
import { extractTranscriptData } from './parser/transcript.ts'
import { extractProgressReport, hasCollapsedSections } from './parser/progress-report.ts'
import type { ProgressReport } from './parser/progress-report.ts'
import { buildAudit } from './model/build-audit.ts'
import { auditPdf, pdfFileName } from './render/audit-pdf.ts'
import { pdfPreview } from './render/pdf-preview.ts'
import { dropZone, showLoaded, unlock } from './render/drop-zone.ts'

type TranscriptData = ReturnType<typeof extractTranscriptData>

const app = document.querySelector<HTMLDivElement>('#app')!

// Adding ?debug to the address shows the raw data views
const debug = new URLSearchParams(location.search).has('debug')

// ---------- Saved state ----------
let savedTranscriptData: TranscriptData | null = null
let savedTranscriptFile = ''
let savedReport: ProgressReport | null = null
let savedReportFile = ''

// Raw data kept so the Lines / Raw items view can be redrawn
let transcriptRaw: { pages: PageText[]; lines: TextLine[] } | null = null
let reportRaw: { pages: PageText[]; lines: TextLine[] } | null = null

// ---------- Page layout ----------
app.innerHTML = `
  <header class="site-header"><h1>LETU Degree Audit</h1></header>
  <p class="audience"><strong>For students checking their own records.</strong> Faculty and staff should not use this site with student records.</p>

  <main>
  <div class="uploads">
    <label class="drop-zone" id="reportBox">
      <input type="file" accept="application/pdf">
      <span class="icon" aria-hidden="true">+</span>
      <strong>Progress report</strong>
      <span class="file-name" aria-live="polite">Drop a PDF here or click to choose</span>
    </label>

    <label class="drop-zone locked" id="transcriptBox">
      <input type="file" accept="application/pdf" disabled>
      <span class="icon" aria-hidden="true">+</span>
      <strong>Transcript</strong>
      <span class="note">Optional. Adds the term each course was taken.</span>
      <span class="file-name" aria-live="polite">Add the progress report first</span>
    </label>

    <section class="help">
      <h2>Where to get the files</h2>
      <p id="reportHelp"><strong>Progress report:</strong> In Colleague, click on Student Planning, Go to My Progress, click Expand All, then click Print, and choose Save as PDF as the destination.</p>
      <p id="transcriptHelp"><strong>Transcript:</strong> In Colleague, go to Academics, then Unofficial Transcript. Click the PDF link and save the file.</p>
    </section>
  </div>

  <p class="privacy">Student records are protected by FERPA. Files uploaded to this site are not saved.</p>

  ${debug ? `<p>
    <label><input type="radio" name="view" value="lines" checked> Lines</label>
    <label><input type="radio" name="view" value="items"> Raw items</label>
  </p>` : ''}

  <p id="status" role="status"></p>

  <div id="output">
    <section id="auditOut"></section>
    <section id="transcriptOut"></section>
  </div>
  </main>

  <footer class="site-footer">
    Not an official record. Program completion must be verified by the Registrar.
    Built by Skyler Fritz and Brandon Bryant for COSC 4303, Fall 2026.
  </footer>
`

const reportBox = app.querySelector<HTMLElement>('#reportBox')!
const transcriptBox = app.querySelector<HTMLElement>('#transcriptBox')!
const status = app.querySelector<HTMLParagraphElement>('#status')!
const auditOut = app.querySelector<HTMLElement>('#auditOut')!
const transcriptOut = app.querySelector<HTMLElement>('#transcriptOut')!

// ---------- Events ----------
dropZone(reportBox, processReportPdf)
dropZone(transcriptBox, processTranscriptPdf)

// Switching Lines / Raw items redraws both sections
app.querySelectorAll<HTMLInputElement>('input[name=view]').forEach((radio) => {
  radio.addEventListener('change', () => {
    refreshTranscript()
    refreshAudit()
  })
})

// ---------- Processing ----------
async function processTranscriptPdf(file: File) {
  showStatus(`Reading ${file.name}…`)

  try {
    const pages = await extractPositionedText(await file.arrayBuffer())
    const lines = groupLines(pages)

    if (documentType(lines) !== 'transcript') {
      showStatus(`${file.name} isn't an unofficial transcript, so it wasn't loaded.`, 'error')
      return
    }

    const { rejected, warning } = compareDocuments(reportRaw?.lines, lines)
    if (rejected) {
      showStatus(`${file.name} wasn't loaded: ${rejected}`, 'error')
      return
    }

    savedTranscriptData = extractTranscriptData(lines)
    savedTranscriptFile = file.name
    transcriptRaw = { pages, lines }

    showLoaded(transcriptBox, file.name)
    removeHelp('#transcriptHelp')
    refreshTranscript()
    // The audit shows completed terms from the transcript, so redraw it too
    refreshAudit()

    const message = loadWarnings(warning)
    showStatus(message, message ? 'warning' : '')
  } catch (err) {
    showStatus(readFailure(file, err), 'error')
  }
}

async function processReportPdf(file: File) {
  showStatus(`Reading ${file.name}…`)

  try {
    const pages = await extractPositionedText(await file.arrayBuffer())
    const lines = groupLines(pages)

    // Microsoft Print to PDF turns the text into drawn shapes, leaving nothing to read
    if (!lines.length) {
      showStatus(`${file.name} has no readable text. It was probably saved with Microsoft Print to PDF. Print it again and choose Save as PDF as the destination.`, 'error')
      return
    }

    if (documentType(lines) !== 'progress report') {
      showStatus(`${file.name} isn't a progress report, so it wasn't loaded.`, 'error')
      return
    }

    const { rejected, warning } = compareDocuments(lines, transcriptRaw?.lines)
    if (rejected) {
      showStatus(`${file.name} wasn't loaded: ${rejected}`, 'error')
      return
    }

    savedReport = extractProgressReport(lines)
    savedReportFile = file.name
    reportRaw = { pages, lines }

    showLoaded(reportBox, file.name)
    removeHelp('#reportHelp')
    unlock(transcriptBox)
    refreshAudit()

    const message = loadWarnings(warning)
    showStatus(message, message ? 'warning' : '')
  } catch (err) {
    showStatus(readFailure(file, err), 'error')
  }
}

// Warnings that still apply after either file loads
function loadWarnings(matchWarning?: string): string {
  const collapsed = reportRaw && hasCollapsedSections(reportRaw.lines) && 'Some completed sections are collapsed, so their courses are missing. Click Expand All in My Progress, then print again.'
  return [matchWarning, collapsed].filter(Boolean).join(' ')
}

function showStatus(text: string, kind: 'error' | 'warning' | '' = '') {
  status.textContent = text
  status.className = kind
}

// Instructions for a file go away once it's loaded, and the section with the last of them
function removeHelp(selector: string) {
  app.querySelector(selector)?.remove()
  if (!app.querySelector('.help p')) app.querySelector('.help')?.remove()
}

function readFailure(file: File, err: unknown): string {
  if (err instanceof Error && err.name === 'InvalidPDFException') return `${file.name} couldn't be opened as a PDF.`
  return `Could not read ${file.name}: ${err instanceof Error ? err.message : String(err)}`
}

// ---------- Refresh (redraws a whole section, so nothing duplicates) ----------
function refreshTranscript() {
  if (!debug || !savedTranscriptData || !transcriptRaw) return

  const header = document.createElement('h2')
  header.textContent = `Transcript: ${savedTranscriptFile}`

  transcriptOut.replaceChildren(
    header,
    renderTranscriptData('Transcript', savedTranscriptData),
    renderCounts(transcriptRaw.pages, transcriptRaw.lines),
    renderRaw(transcriptRaw.pages, transcriptRaw.lines)
  )
}

function refreshAudit() {
  if (!savedReport || !reportRaw) return

  const audit = buildAudit(savedReport, savedTranscriptData?.courses)
  const page = pdfPreview(auditPdf(audit), pdfFileName(audit))
  if (!debug) {
    auditOut.replaceChildren(page)
    return
  }

  const header = document.createElement('h2')
  header.textContent = `Progress report: ${savedReportFile}`

  auditOut.replaceChildren(header, page, renderCounts(reportRaw.pages, reportRaw.lines), renderRaw(reportRaw.pages, reportRaw.lines))
}

// ---------- Renderers ----------
function renderTranscriptData(label: string, data: TranscriptData): HTMLElement {
  const section = document.createElement('section')

  const title = document.createElement('h3')
  title.textContent = `${label} Extracted Data`
  section.appendChild(title)

  const courseDiv = document.createElement('div')
  const heading = document.createElement('h4')
  heading.textContent = 'Courses'
  const pre = document.createElement('pre')
  pre.textContent = JSON.stringify(data.courses, null, 2) // textContent: no HTML injection
  courseDiv.append(heading, pre)
  section.appendChild(courseDiv)

  return section
}

function renderCounts(pages: PageText[], lines: TextLine[]): HTMLElement {
  const count = pages.reduce((n, p) => n + p.items.length, 0)
  const info = document.createElement('p')
  info.textContent = `${pages.length} page(s), ${count} text item(s), ${lines.length} line(s)`
  return info
}

// Lines or raw items, depending on the selected radio button
function renderRaw(pages: PageText[], lines: TextLine[]): HTMLElement {
  const wrapper = document.createElement('div')
  const view = app.querySelector<HTMLInputElement>('input[name=view]:checked')!.value

  if (view === 'lines') {
    wrapper.appendChild(renderLines(lines))
  } else {
    for (const page of pages) wrapper.appendChild(renderPage(page))
  }

  return wrapper
}

function renderLines(lines: TextLine[]): HTMLElement {
  const section = document.createElement('section')
  section.innerHTML = `
    <table class="dump">
      <thead><tr><th>pg</th><th>y</th><th>x</th><th>size</th><th>font</th><th>text</th></tr></thead>
      <tbody></tbody>
    </table>
  `
  const tbody = section.querySelector('tbody')!
  for (const line of lines) {
    const tr = tbody.insertRow()
    tr.insertCell().textContent = String(line.page)
    tr.insertCell().textContent = line.y.toFixed(1)
    tr.insertCell().textContent = line.x.toFixed(1)
    tr.insertCell().textContent = line.fontSize.toFixed(1)
    tr.insertCell().textContent = line.fontName
    const text = tr.insertCell()
    text.textContent = line.text
    text.style.paddingLeft = `${line.x / 4}px`
  }
  return section
}

function renderPage(page: PageText): HTMLElement {
  const section = document.createElement('section')
  section.innerHTML = `
    <h3>Page ${page.page} <small>${page.width.toFixed(0)} × ${page.height.toFixed(0)} pt</small></h3>
    <table class="dump">
      <thead><tr><th>x</th><th>y</th><th>w</th><th>h</th><th>size</th><th>font</th><th>text</th></tr></thead>
      <tbody></tbody>
    </table>
  `
  const tbody = section.querySelector('tbody')!
  for (const item of page.items) {
    const tr = tbody.insertRow()
    for (const v of [item.x, item.y, item.width, item.height, item.fontSize]) {
      tr.insertCell().textContent = v.toFixed(1)
    }
    tr.insertCell().textContent = item.fontName
    const text = tr.insertCell()
    text.textContent = item.str
    if (item.hasEOL) text.classList.add('eol')
  }
  return section
}