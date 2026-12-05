import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import mammoth from 'mammoth'

// Reads one saved Course Descriptions web page and returns each course as a
// line of text: "COSC 1303 - Computer Science I"
function readWebPage(path) {
  const html = readFileSync(path, 'utf8')

  // Every course in the list is a link whose text is "CODE - Title"
  const links = html.matchAll(/preview_course_nopop[^>]*>([^<]*)<\/a>/g)

  const lines = []
  for (const match of links) {
    lines.push(match[1].replaceAll('&nbsp;', ' ').replaceAll('&amp;', '&'))
  }
  return lines
}

// Reads a whole catalog saved as a Word file and returns each course as a line of text, the same as readWebPage
async function readWordFile(path) {
  // mammoth turns the Word file into HTML, so headings become <h1> and bold
  // text becomes <strong>
  const { value: html } = await mammoth.convertToHtml({ path })

  // The courses are everything from the "Course Descriptions" heading to the
  // next heading. Word puts invisible bookmarks (<a id="...">) inside headings.
  const start = html.search(/<h1>(?:<a [^>]*><\/a>)*Course Descriptions<\/h1>/)
  if (start < 0) throw new Error(`${path} has no "Course Descriptions" heading`)
  const end = html.indexOf('<h1>', start + 1)
  const section = html.slice(start, end < 0 ? undefined : end)

  const lines = []
  for (const [, paragraph] of section.matchAll(/<p>(.*?)<\/p>/g)) {
    // A course's code and title are bold and its description isn't. Some
    // paragraphs hold both, so when one starts in bold, keep only that part.
    const bold = paragraph.match(/^(?:<a [^>]*><\/a>)*((?:<strong>.*?<\/strong>)+)/)
    const text = (bold ? bold[1] : paragraph)
      .replace(/<[^>]*>/g, '')
      .replaceAll('&amp;', '&')
      .replace(/[\s ]+/g, ' ') // tabs and non-breaking spaces become one space
      .trim()

    // Descriptions are skipped; only lines that start like a course code are kept
    if (/^[A-Z]{2,5} ?\d{4}/.test(text)) lines.push(text)
  }
  return lines
}

const outputFolder = 'src/data/course-titles'
mkdirSync(outputFolder, { recursive: true })

// Each folder in catalog-src is one catalog year ("2026-2027")
for (const year of readdirSync('catalog-src')) {
  const folder = `catalog-src/${year}`
  const courses = {}
  const ranges = {}

  for (const file of readdirSync(folder)) {
    let lines
    if (file.endsWith('.html')) lines = readWebPage(`${folder}/${file}`)
    else if (file.endsWith('.docx')) lines = await readWordFile(`${folder}/${file}`)
    else continue

    for (const line of lines) {
      // Some hand-typed entries use a long dash (–) instead of a hyphen
      const text = line.replace(/[–—]/g, '-')

      const range = text.match(/^([A-Z]+) (\d{4}) ?- ?(\d{4}) ?- ?(.+)$/)
      if (range) {
        const key = `${range[1]} ${range[2]}-${range[3]}`
        const title  = range[4]
        if (ranges[key] && ranges[key].title !== title) {
          // Several topics share this range so keep only the shared part
          ranges[key].title = title.split(':')[0]
        } else {
          ranges[key] = { subject: range[1], from: Number(range[2]), to: Number(range[3]), title }
        }
        continue
      }

      // A code is letters, a space, and 4 digits, or a few codes separated by
      // commas ("LANG 1113,1114"). The title is everything after the dash.
      // A few hand-typed entries leave the dash out ("ACCT 4213 Advanced
      // Accounting"), so if there's no dash, the title must start with a
      // capital letter. That keeps a sentence like "LETU 1101 is required for
      // all..." from being read as a course.
      const parts =
        text.match(/^([A-Z]+) (\d{4}(?:,\d{4})*) ?- ?(.+)$/) ??
        text.match(/^([A-Z]+) (\d{4}(?:,\d{4})*) ?([A-Z].*)$/)
      if (!parts) {
        console.log('Could not read:', text)
        continue
      }

      const subject = parts[1]
      const numbers = parts[2]
      const title = parts[3]
      for (const number of numbers.split(',')) {
        courses[`${subject} ${number}`] = title
      }
    }
  }

  console.log(`--- ${year} ---`)
  console.log(Object.keys(courses).length, 'courses')
  console.log(Object.keys(ranges).length, 'ranges')
  console.log('COSC 4303 is', courses['COSC 4303'])
  console.log('ENGL 4203-4253 is', ranges['ENGL 4203-4253'])
  console.log('LANG 1113 is', courses['LANG 1113'])
  console.log('LANG 1114 is', courses['LANG 1114'])
  console.log('HNRS 4003-4993 is', ranges['HNRS 4003-4993'])
  console.log('HNRS 3001-3991 is', ranges['HNRS 3001-3991'])

  // Save the results for the app to load
  writeFileSync(`${outputFolder}/${year}.json`, JSON.stringify({ courses, ranges }, null, 2))
  console.log(`Saved ${outputFolder}/${year}.json`)
}
