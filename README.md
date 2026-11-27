# Textbook study assistant

Run `npm start` in this folder with Node.js 22 or newer and open [Study Desk](http://127.0.0.1:4173) in Chrome. Choose **Open textbook PDF** or select **Open textbook folder** to list its PDFs in the **Bookshelf**. The desk indexes each selected book locally and saves the PDF and index in this browser. The bookshelf keeps opened books across restarts. To see unopened files from a folder again after restarting, select that folder again.

## Carry your reading position to another device

With a textbook open, choose **Reading position**. Enter a PDF page and click the sentence or formula you want to return to. You can also focus the preview and move the marker with the arrow keys. **Export identity file** downloads a small JSON bookmark containing the PDF fingerprint, page, relative marker position, study route and revision.

On the other device, open the same PDF, choose **Reading position → Import identity file**, and inspect the marked spot. **Save and resume** keeps that position locally and restores the passage and route when available. To keep your existing place, close the preview or select **Local bookmark**. Notebook edits and practice history have separate storage.

## Extract formulas

In **Reading route**, choose **Extract formulas** for the current passage. You can also open **Page formulas** under a notebook citation when Desk finds a candidate on that page. Change the PDF page number to inspect another page.

Desk suggests crops for recognizable math symbols in selectable text and for visible material following phrases that introduce an equation. Each suggestion shows the original page pixels, so fractions, subscripts and image-based symbols retain their printed arrangement. Check the crop against the page and choose **Download PNG** to keep it. For a missed or incomplete formula, choose **Select formula region** and select two opposite corners on the preview. This also works on scanned pages and vector drawings. Crops are generated locally from the PDF. Image-based equations are exported as images.

## Book notebook

1. Choose a PDF in **Bookshelf** and open **Book notebook**. The first visit prepares a local draft from the book’s text. Select a concept and expand **Textbook evidence** to read its cited PDF page.
2. Choose **Edit explanation** to paste an explanation you want to keep, then **Save explanation**. **Add idea** appends a thought, and **Add concept** creates your own entry. Reopen the same PDF to return to its notes.
3. **Set goal** records what you want to learn and how much detail you want. Use the relevance selector or pin a concept to change its position. Changing the goal clears the old relevance adjustments while retaining pins and edits.

### Discuss a concept in your usual chat

In Codex, open this project and ask “Use my CFA Book 1 notes to explain covariance. Show me which page uses it.” Codex can read the saved explanation, ideas, learning goal and cited passages. After discussing it, say “Replace the explanation with the last paragraph” or “Append that example as an idea.” Refresh Desk and open **Book notebook** to review the saved version. The original PDF references stay with the concept.

In a chat that accepts attachments, select the concept in Desk and choose **Notebook file → Export concept for chat**. Attach that file and discuss it. To keep an answer, ask for a downloadable JSON file containing the completed `editTemplate`. Choose **Notebook file → Import notebook** and select the returned file. Desk applies the change to the indicated book and concept. If the notebook has changed since export, export the current concept before applying an edit.

The local server saves each book under `notebooks/<PDF SHA-256>.json`. Set `DESK_NOTEBOOK_DIR` to change the directory and `DESK_PORT` to change the port. Run one server per notebook directory. If two windows edit the same revision, the second window shows a conflict and loads the current saved data for review. **Notebook file** exports a backup or merges one for the same PDF. An import keeps existing personal edits and combines ideas.

You can also open [index.html](index.html) directly to work offline. In that mode the browser saves notes in IndexedDB. Use notebook export and import to transfer between browser and server storage. For direct Codex writes, use the local server's book notebook.

## Reading an uploaded book

- Expand a contents entry to see a chapter summary and choose a section to study. For the recognized CFA edition, each Reading has a summary based on its modules. Other books use their section headings or an opening sentence when the extracted text supports one. Bookmarks supply the structure when available. The fallback uses chapter headings, then page ranges.
- Use **Search all pages** to find a term across the book. **Explanations first** prioritizes passages with simple definition wording, then typographically emphasized occurrences. **Page order** shows the same matches in their original sequence. Each result includes a source excerpt and PDF page.
- Select a section in search results to explore it while keeping your study goal and reading order. **Return to next passage** and **Finish and continue** take you back to that route. Selecting a section in the contents still changes the study goal. Progress updates from another window preserve your search cursor and sort selection.
- From an indexed section, select an emphasized term to trace its uses. Select a shared-term connection to compare extracts from two different sections at their cited pages. These connections show vocabulary in common. A confirmed prerequisite requires additional evidence.
- **Possible explanations** brings up to three definition-like passages from other sections into the reading view. Each suggestion pairs the current use with a possible explanation, cites both PDF pages, and explains the match. Open the explanation in a new tab while keeping your current passage and reading order. Opening a source records a visit, not a completed reading.
- **Finish and continue** marks a visited passage as read. Each PDF has its own progress and starting preferences. Reopening the desk restores the last book; opening a previous PDF reuses its saved index and progress.

While the study desk stays open, PDF source links remain usable when you switch books. Closing or reloading the desk ends those temporary links; open the source from the desk again to obtain a new one.

Open **Concept map** for any indexed textbook. Chapters group the concepts extracted from that PDF. Expand a concept to see its explanation, source pages, and any supported relationships or shared uses in other chapters. Chapters with little extractable text still link to the source.

The original 2027 CFA Level I SchweserNotes Book 1 keeps its hand-mapped topics and two hand-mapped goals, money-weighted return and dividend yield in valuation. Their prerequisite routes supplement the full-book index.

On the discounting passage in the money-weighted return route, the pilot offers two original keyed questions. A missed answer shows the calculation and offers a fresh variant. Two correct applications pause repetition. A later browser session offers a fresh project question before the NPV passage, when NPV is next. A miss brings the discounting review forward and preserves earlier practice and reading progress. Practice results stay in this browser.

If damaged practice records require you to complete the benchmark again, the desk schedules a fresh later check. An earlier check or review acknowledgement does not count toward that new check.

Answers from concurrent windows are saved separately and merged in a consistent order. Each completed review belongs to its answer, so a late answer requires its own review and an old window cannot undo a completed review. Existing practice history remains available after upgrading.

## Local processing

Mozilla PDF.js extracts selectable text, bookmarks and font information locally. The desk builds page-grounded links from emphasized terms, section titles and terms defined in plain English prose. Chat discussions use the context you select in your chat client. A PDF with image-only pages needs a selectable OCR text layer for those pages to be searchable. Page references use one-based PDF page numbers.

The desk checks saved indexes before using them. A damaged index is rebuilt from the saved PDF while keeping your reading history. If book-storage reads fail, you can open a PDF for the current session. That temporary import leaves the previously saved book available when storage works again.

When sections share a PDF page, excerpts, term links and search navigation use their heading boundaries. A passage retains its continuation on the following page when the next heading appears farther down that page. Chapter headings also stop the preceding passage from absorbing the next chapter's introduction. If the text cannot establish those boundaries, search still links to the PDF page without assigning it to a section. The updated index is rebuilt from the saved PDF automatically.

Explanation suggestions use English definition wording to identify terms in ordinary paragraphs, alongside vocabulary from emphasized text and section titles. They are possible explanations, not verified prerequisites: the same term can have different meanings. A shared term alone does not produce a suggestion or change the reading plan. Terms already defined within the current section do not receive an outside suggestion. Books without suitable text or vocabulary may have no suggestions; full-book search remains available.

The [pilot specification](.scratch/first-reading-plan/spec.md) describes the wider design. The offline PDF.js modules and their license are under [vendor/pdfjs](vendor/pdfjs/).

## Tests

Use Node.js 22 or newer. Install the locked development dependencies and a browser once:

```sh
npm ci
npx playwright install chromium
```

Alternatively, set `STUDY_CHROME` to an installed Chromium executable. The app itself still opens directly from `index.html`; these dependencies support development tests.

| Command | Coverage |
| --- | --- |
| `npm test` | Reading plans, passage ownership, explanation matching, search offsets, practice phases, concurrent persistence and recovery. |
| `npm run test:browser` | Generated textbooks: PDF extraction, Unicode search, shared-page and continued-passage navigation, source links across book switches, cache recovery, concurrent answers across restart, reading-goal preservation, keyboard continuity, reload, mobile layout and per-book progress when storage is unavailable. No private PDF is needed. |
| `npm run test:cfa` | The recognized CFA edition: reading routes, practice and delayed review, concurrent review acknowledgements, explanation citations, and fresh checks after recovery from damaged practice records. |
| `npm run test:all` | All of the above; requires the CFA fixture. |

Set `CFA_BOOK1_PDF` to the supplied 2027 Book 1 before running the CFA checks, for example in PowerShell:

```powershell
$env:CFA_BOOK1_PDF = 'C:\path\to\CFA 2027 Level I Schweser Notes Book 1.pdf'
npm run test:all
```

Browser tests use isolated temporary profiles. Static-mode tests run offline. Notebook integration tests use temporary disk storage and loopback HTTP to check first saves, conflicts, disk failures, Codex writeback and the attachment round trip. The CFA notebook test checks local extraction and reopens a saved edit. A missing CFA fixture fails the explicit CFA test command.

## Engineering reference

[Poteto's pstack](docs/pstack.md) is imported as project-local agent skills, with its upstream revision and license recorded. This project uses its boundary-validation, reader-load and behavior-testing principles to guide changes.
