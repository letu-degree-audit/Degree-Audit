// Shows a PDF's pages on screen, and offers the same file for download, so what
// you see is exactly what you get.

import './pdf-preview.css'
import * as pdfjs from 'pdfjs-dist'
import '../parser/pdf-text.ts' // sets up the pdf.js worker
import type { jsPDF } from 'jspdf'

// Sharper than the size the pages are shown at, so they stay clear when zoomed in
const RENDER_SCALE = 3

let downloadUrl = ''

export function pdfPreview(doc: jsPDF, fileName: string): HTMLElement {
  URL.revokeObjectURL(downloadUrl)
  downloadUrl = URL.createObjectURL(doc.output('blob'))

  const link = document.createElement('a')
  link.className = 'pdf-download'
  link.href = downloadUrl
  link.download = fileName
  link.textContent = 'Download PDF'

  const pages = document.createElement('div')
  pages.className = 'pdf-pages'
  drawPages(doc.output('arraybuffer'), pages).catch((err) => {
    pages.textContent = `Could not show the preview: ${err instanceof Error ? err.message : String(err)}`
  })

  const preview = document.createElement('section')
  preview.className = 'pdf-preview'
  preview.append(link, pages)
  return preview
}

async function drawPages(data: ArrayBuffer, container: HTMLElement) {
  const task = pdfjs.getDocument({ data })
  try {
    const pdf = await task.promise
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const viewport = page.getViewport({ scale: RENDER_SCALE })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      canvas.setAttribute('aria-hidden', 'true') // the text layer below is what gets read out

      // Invisible real text over the image, so it can be searched, selected, and read out
      const textLayer = document.createElement('div')
      textLayer.className = 'textLayer'

      const pageElement = document.createElement('div')
      pageElement.className = 'pdf-page'
      pageElement.append(canvas, textLayer)
      container.append(pageElement)

      // The text is sized from how large the page is currently shown
      const unscaled = page.getViewport({ scale: 1 })
      const fitText = () => container.style.setProperty('--total-scale-factor', String(canvas.clientWidth / unscaled.width))
      fitText()
      new ResizeObserver(fitText).observe(container)

      await page.render({ canvas, viewport }).promise
      await new pdfjs.TextLayer({ textContentSource: await page.getTextContent(), container: textLayer, viewport: unscaled }).render()
    }
  } finally {
    await task.destroy()
  }
}
