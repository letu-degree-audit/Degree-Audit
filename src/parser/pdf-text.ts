// Positioned text extraction from a PDF using pdf.js.

import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { TextItem, TextMarkedContent } from 'pdfjs-dist/types/src/display/api'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

/** One run of text as pdf.js reports it, in top-left-origin page coordinates. */
export interface PositionedText {
  /** 1-based page number. */
  page: number
  /** Left edge, in PDF points from the left of the page. */
  x: number
  /** Baseline, in PDF points from the top of the page. */
  y: number
  width: number
  height: number
  fontSize: number
  fontName: string
  str: string
  /** pdf.js says a line break follows this item. */
  hasEOL: boolean
}

export interface PageText {
  page: number
  width: number
  height: number
  items: PositionedText[]
}

function isTextItem(item: TextItem | TextMarkedContent): item is TextItem {
  return 'str' in item
}

/**
 * Extract every text item from every page of a PDF.
 *
 * Coordinates are converted from PDF user space (origin bottom-left, y up) to
 * viewport space at scale 1 (origin top-left, y down), so `y` increases as you
 * read down the page.
 */
export async function extractPositionedText(data: ArrayBuffer): Promise<PageText[]> {
  const task = pdfjs.getDocument({ data })
  const doc = await task.promise
  const pages: PageText[] = []

  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()

      const items: PositionedText[] = []
      for (const item of content.items) {
        if (!isTextItem(item)) continue
        if (item.str.length === 0) continue

        // Map the item's transform into viewport space. [a b c d e f]:
        // e/f are the origin (x, y); a/b carry the font scale.
        const [a, b, , , x, y] = pdfjs.Util.transform(viewport.transform, item.transform)

        items.push({
          page: pageNumber,
          x,
          y,
          width: item.width,
          height: item.height,
          fontSize: Math.hypot(a, b),
          fontName: item.fontName,
          str: item.str,
          hasEOL: item.hasEOL,
        })
      }

      pages.push({ page: pageNumber, width: viewport.width, height: viewport.height, items })
      page.cleanup()
    }
  } finally {
    await task.destroy()
  }

  return pages
}
