# Degree-Audit

A browser tool that turns a Colleague progress report, and optionally an unofficial
transcript, into a one- to three-page degree audit. Every requirement is listed once,
met requirements are filled in with the course that satisfied them, unmet ones are left
blank, and alternatives are marked with OR. The audit shows on the page and downloads as a PDF.

Everything runs in the browser. No server, no accounts, and no student data leaves
the machine.

**For students checking their own records.** Faculty and staff should not use this
site with student records.

By Skyler Fritz and Brandon Bryant for COSC4303 Software Engineering II, FA 2026.

## Using it

Open **https://letu-degree-audit.github.io/Degree-Audit/**, then:

1. **Progress report:** in Colleague, click Student Planning, go to My Progress, click
   **Expand All**, then click Print and choose **Save as PDF** as the destination.
   Without Expand All, finished sections print without their courses. "Microsoft Print
   to PDF" makes a file with no readable text.
2. **Transcript (optional, adds the term each course was taken):** in Colleague, go to
   Academics, then Unofficial Transcript. Click the PDF link and save the file.
3. Drop the progress report on the page, then the transcript. Use **Download PDF** to
   save the audit.

## Development

Requires [Node](https://nodejs.org) 22.13 or newer (the PDF library needs it) and Git.

```bash
git clone https://github.com/letu-degree-audit/Degree-Audit.git
cd Degree-Audit
npm install
npm run dev
```

Open the address it prints. Add `?debug` to the address to see the text lines the
parser reads from each PDF.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server with hot reload |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

How the code fits together:

- `src/parser/`: `pdf-text.ts` and `lines.ts` turn a PDF into positioned lines of text.
  `document-type.ts` and `document-match.ts` check uploads. `progress-report.ts` reads
  the report level by level (headings, lettered sections, numbered groups, courses) into
  a `ProgressReport`, and `transcript.ts` reads the transcript.
- `src/model/build-audit.ts` turns a `ProgressReport`, plus the transcript, into an
  `Audit` (`audit.ts`): the course that fills each requirement, options, and electives.
- `src/render/`: `audit-pdf.ts` draws the audit as a PDF, `pdf-preview.ts` shows that
  PDF on the page, and `drop-zone.ts` runs the upload boxes.
- `src/data/`: catalog course titles, below.

## Deploying

`.github/workflows/deploy.yml` builds the site and publishes it to GitHub Pages on every
push to `main`; Actions → Deploy to GitHub Pages → Run workflow redeploys by hand. The
repo belongs to the `letu-degree-audit` organization so the project doesn't depend on
any one person's account, and it has to stay public: a free organization only
publishes Pages sites from public repos. If Pages ever gets turned off, turn it back on
under Settings → Pages → Source: **GitHub Actions**.

Commit history from before the move to the organization (December 2026) is in a private
archive; ask the organization's owners for access.

`npm run build` makes plain static files in `dist/`, so the site can also be hosted
anywhere else that serves files, as long as it serves `.mjs` files as JavaScript (GitHub
Pages does). Otherwise the PDF reader can't start.

## Course titles

`src/data/course-titles.ts` looks up a course's title in one JSON file per catalog
year in `src/data/course-titles/`. It checks the student's own catalog year first,
then the others. A course the catalog only lists as part of a range, like
`HNRS 4003-4993 - Special Topics`, gets the range's title.

`scripts/extract-titles.js` builds those JSON files from copies of the catalog kept
in `catalog-src/<year>/`. Git ignores that folder. To add a catalog year:

1. Create a folder for it, like `catalog-src/2027-2028/`.
2. Put the catalog in it, in either form:
   - **Web pages.** On [catalog.letu.edu](https://catalog.letu.edu), pick the year,
     open **Course Descriptions**, and save every page of the list (Ctrl+S). The site
     blocks scripted downloads, so this has to be done by hand. Names like
     `page-01.html`, `page-02.html`, … make a missing page easy to spot. If the year
     has an addendum, save its Course Descriptions page too.
   - **A Word file** of the whole catalog, like the Registrar's "Print Catalog". The
     script reads the section under its "Course Descriptions" heading.
3. From the repo root, run `node scripts/extract-titles.js`.
4. Check the output. Each year should come out to roughly 1,000–1,100 courses.
   "Could not read" lists anything that was skipped. A description paragraph that
   starts with a course code is expected to show up there.
5. Commit the new JSON file.

Keep the JSON for older years. The catalog site only keeps the last three, and
students on older catalogs still need them.

## Do not commit student records

Audit and transcript exports contain names, student IDs, GPAs, and full course
histories. `.gitignore` excludes `*.pdf` and `samples/`, but the rule only helps if
you leave it alone. Share test files directly, or strip the identifying header
before adding one to the repo.
