// Upload boxes: a square to click or drop a PDF on.

import './drop-zone.css'

// Drawn rather than typed, since a typed one looks different on every computer
const CHECK_MARK = '<svg viewBox="0 0 24 24" width="48" height="48"><path d="M5 13l5 5L19 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

export function dropZone(zone: HTMLElement, onFile: (file: File) => void) {
  const input = zone.querySelector('input')!
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    input.value = '' // so choosing the same file again still counts as a change
    if (file) onFile(file)
  })

  const locked = () => zone.classList.contains('locked')
  zone.addEventListener('dragover', () => zone.classList.toggle('dragging', !locked()))
  zone.addEventListener('dragleave', () => zone.classList.remove('dragging'))
  zone.addEventListener('drop', (event) => {
    zone.classList.remove('dragging')
    const file = event.dataTransfer?.files[0]
    if (file && !locked()) onFile(file)
  })
}

export function showLoaded(zone: HTMLElement, fileName: string) {
  zone.classList.add('loaded')
  zone.querySelector('.icon')!.innerHTML = CHECK_MARK
  zone.querySelector('.file-name')!.textContent = fileName
}

export function unlock(zone: HTMLElement) {
  if (!zone.classList.contains('locked')) return
  zone.classList.remove('locked')
  zone.querySelector('input')!.disabled = false
  zone.querySelector('.file-name')!.textContent = 'Drop a PDF here or click to choose'
}

// Otherwise a file dropped anywhere on the page makes the browser open it and leave the app
for (const event of ['dragover', 'drop']) {
  window.addEventListener(event, (e) => e.preventDefault())
}
