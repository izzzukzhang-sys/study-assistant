# Textbook study assistant

Install the dependencies with `npm ci` in this folder with Node.js 22 or newer. Run `npm start` and open [Study Desk](http://127.0.0.1:4173) in Chrome. Choose **Open textbook PDF** or select **Open textbook folder** to list its PDFs in the **Bookshelf**. The desk indexes each selected book locally and saves the PDF and index in this browser. The bookshelf keeps opened books across restarts. To see unopened files from a folder again after restarting, select that folder again.

## Study one reading with your own AI

[Study Markdown v1](docs/study-markdown.md) lets you prepare one section, follow its connections, attempt exercises and export a readable copy. Try the [reviewed slide example](docs/study-markdown.md#try-the-one-slide-example) with its original PDF. The earlier JSON package also opens through the same picker.

### Open a JSON study package

Give your AI the [outline skill](skills/study-outline/SKILL.md), the other [preparation skills](docs/study-package-format.md), a PDF and the section you want to study. Keep the original PDF alongside the package folder. You can try the [Seminar folder](tests/fixtures/study-package/seminar/) with its [one-page slide](tests/fixtures/study-package/Seminar.pdf).

1. Choose **Open study package**. Select the folder containing `book.json`, choose **Matching PDF**, then **Open package**.
2. Choose a reading in the outline. A single slide opens directly. Desk checks the PDF fingerprint and selected citations without indexing the book. Open a citation to check the original and use **Reveal answer** to check your recall.
3. Use **Save note** to keep a personal note. Visit the source, then choose **Mark as read** when finished. Reopen the same pair in this browser to retrieve your work. Clearing site data removes browser records.
4. To update, select the revised folder and matching PDF yourself. Check **Earlier records for review** when an ID or the cited evidence has changed.

The AI reports extraction quality once for the request. A complete review can still reveal a missing explanation. Only your AI can ask whether to research it. Desk makes no AI or research calls. The existing **Import private study pack** command adds curation to an indexed textbook and uses a separate format.

## Carry your reading position to another device

With a textbook open, choose **Reading position**. Enter a PDF page and click the sentence or formula you want to return to. You can also focus the preview and move the marker with the arrow keys. **Export identity file** downloads a small JSON bookmark containing the PDF fingerprint, page, relative marker position, study route and revision.

On the other device, open the same PDF, choose **Reading position → Import identity file**, and inspect the marked spot. **Save and resume** keeps that position locally and restores the passage and route when available. To keep your existing place, close the preview or select **Local bookmark**. Notebook edits and practice history have separate storage.

## Find formulas and exercises in the original PDF

Expand a topic in **Concept map** or open a concept in **Notebook**. A **Formula references** link opens the original PDF page, with the formula location marked when Desk can locate it. Close the preview to return to the topic or notebook entry. **Unverified notation** means Desk located the formula but could not confirm its symbols or grouping. Check the original before using it in a calculation. A chat export carries the same warning.

Open **Exercises** in the sidebar and expand a Reading or chapter. Choose a quiz or question to go to its original page. The PDF remains available in the preview or in a separate tab while you work wherever you prefer.

When you reopen an imported book, Desk adds any missing source links using the local PDF. Choose **Save and resume** in the preview when you want to make an opened page your reading position.

## Notebook

1. Choose a PDF in **Bookshelf** and open **Notebook**. The first visit prepares a local draft from the book’s text. Select a concept and expand **Textbook evidence** to read its cited PDF page.
2. Choose **Edit explanation** to paste an explanation you want to keep, then **Save explanation**. **Add idea** appends a thought, and **Add concept** creates your own entry. Reopen the same PDF to return to its notes.
3. **Set goal** records what you want to learn and how much detail you want. Use the relevance selector or pin a concept to change its position. Changing the goal clears the old relevance adjustments while retaining pins and edits.

### Discuss a concept in your usual chat

In Codex, open this project and ask “Use my CFA Book 1 notes to explain covariance. Show me which page uses it.” Codex can read the saved explanation, ideas, learning goal and cited passages. After discussing it, say “Replace the explanation with the last paragraph” or “Append that example as an idea.” Refresh Desk and open **Notebook** to review the saved version. The original PDF references stay with the concept.

In a chat that accepts attachments, select the concept in Desk and choose **Notebook file → Export concept for chat**. Attach that file and discuss it. To keep an answer, ask for a downloadable JSON file containing the completed `editTemplate`. Choose **Notebook file → Import notebook** and select the returned file. Desk applies the change to the indicated book and concept. If the notebook has changed since export, export the current concept before applying an edit.

The local server saves each book under `notebooks/<PDF SHA-256>.json`. Set `DESK_NOTEBOOK_DIR` to change the directory and `DESK_PORT` to change the port. Run one server per notebook directory. If two windows edit the same revision, the second window shows a conflict and loads the current saved data for review. **Notebook file** exports a backup or merges one for the same PDF. An import keeps existing personal edits and combines ideas.

You can also open [index.html](index.html) directly to work offline. In that mode the browser saves notes in IndexedDB. Use notebook export and import to transfer between browser and server storage. For direct Codex writes, use the local server's Notebook.

## Reading an uploaded book

- While a book is importing, **Open textbook PDF** opens the source. The chapter list shows which parts are ready, still processing, or have pages with unverified text. **Export a concept for chat** lets you search the pages checked so far and download the available evidence and coverage.
- Expand a contents entry to see a chapter summary and choose a section to study. Desk uses PDF bookmarks or printed contents with verified destinations, then estimates boundaries from headings when needed. The recognized CFA edition has a summary of the modules in each Reading.
- Use **Search all pages** to find a term across the book. **Explanations first** prioritizes passages with simple definition wording, then typographically emphasized occurrences. **Page order** shows the same matches in their original sequence. Each result includes a source excerpt and PDF page.
- **Concept correlation**, the **Concept map** and **Notebook** use the same textbook passages. When a term has several meanings, use the cited alternatives to choose one. The labels **Definition**, **Inferred meaning** and **Definition unavailable** describe what the checked pages support. A matching **Prepared summary** can accompany a gap. A **Personal revision** stays separate when you refresh the book.
- Select a section in search results to explore it while keeping your study goal and reading order. **Return to next passage** and **Finish and continue** take you back to that route. Selecting a section in the contents still changes the study goal. Progress updates from another window preserve your search cursor and sort selection.
- From an indexed section, select an emphasized term to trace its uses. Select a shared-term connection to compare extracts from two different sections at their cited pages. These connections show vocabulary in common. A confirmed prerequisite requires additional evidence.
- **Possible explanations** brings up to three definition-like passages from other sections into the reading view. Each suggestion pairs the current use with a possible explanation, cites both PDF pages, and explains the match. Open the explanation in a new tab while keeping your current passage and reading order. Opening a source records a visit, not a completed reading.
- **Finish and continue** marks a visited passage as read. Each PDF has its own progress and starting preferences. Reopening the desk restores the last book; opening a previous PDF reuses its saved index and progress.

While the study desk stays open, PDF source links remain usable when you switch books. Closing or reloading the desk ends those temporary links; open the source from the desk again to obtain a new one.

Open **Concept map** for any indexed textbook. Chapters group the concepts extracted from that PDF. Expand a concept to see its explanation, source pages, and any supported relationships or shared uses in other chapters. Chapters with little extractable text still link to the source.

### Review or change the field profile

Open **Whole book → Field profile** to see the version used for the current extraction. Download a profile to edit its subject match phrases, importance and depth weights, and optional concept cues. Increase `version` when updating the same `id`, or choose a new `id` to add a field. Use **Add or update a profile** to save the JSON in this browser's archive. New imports choose from the latest versions. For an existing book, select a profile and choose **Reprocess textbook**. Saved explanations and ideas keep their source citations, including when Desk needs to retain an earlier entry to preserve an ambiguous match.

For the recognized 2027 CFA Level I SchweserNotes Book 1, **Reading route** lists all 26 textbook Readings under **Study goal**. Choose a Reading, then choose a section of its main text under **Starting point**. Open **Exercises** for quizzes or **Whole book** for review and answer pages. **Guided examples** contains the two prepared routes for money-weighted return and dividend yield in valuation.

### Use a reading plan alongside the PDF

With the original textbook open, choose **Reading route → Import reading plan** and select the Markdown file. Each citation opens the original PDF preview. Desk keeps the imported plan for this PDF in this browser.

The [reading plan format](docs/reading-plan-format.md) describes the Markdown handoff and how Desk checks citations.

### Practice in the money-weighted return route

On the discounting passage in the money-weighted return route, the pilot offers two original keyed questions. A missed answer shows the calculation and offers a fresh variant. Two correct applications pause repetition. A later browser session offers a fresh project question before the NPV passage, when NPV is next. A miss brings the discounting review forward and preserves earlier practice and reading progress. Practice results stay in this browser.

If damaged practice records require you to complete the benchmark again, the desk schedules a fresh later check. An earlier check or review acknowledgement does not count toward that new check.

Answers from concurrent windows are saved separately and merged in a consistent order. Each completed review belongs to its answer, so a late answer requires its own review and an old window cannot undo a completed review. Existing practice history remains available after upgrading.

## Local processing

Mozilla PDF.js extracts selectable text, bookmarks and font information locally. When you open Desk through its local server, it also tries to recover English text from image-only pages using Tesseract in the browser. Chapter coverage identifies recovered pages and unverified pages, with links to the source. The OCR runs without an internet connection once the dependencies are installed. Directly opening `index.html` still indexes selectable text. Page references use one-based PDF page numbers.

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

Alternatively, set `STUDY_CHROME` to an installed Chromium executable. Opening `index.html` directly exercises the offline selectable-text path.

| Command | Coverage |
| --- | --- |
| `npm test` | Reading plans, passage ownership, explanation matching, search offsets, practice phases, concurrent persistence and recovery. |
| `npm run test:browser` | Generated textbooks: PDF extraction, Unicode search, shared-page and continued-passage navigation, source links across book switches, cache recovery, concurrent answers across restart, reading-goal preservation, keyboard continuity, reload, mobile layout and per-book progress when storage is unavailable. No private PDF is needed. |
| `npm run test:package` | Study package preparation, delivery, direct opening, source navigation and personal records across revisions. |
| `npm run test:all` | Runs the unit and browser suites, including package checks, without private PDFs. |

Browser tests use isolated temporary profiles. Static-mode tests run offline. Notebook integration tests use temporary disk storage and loopback HTTP to check first saves, conflicts, disk failures, Codex writeback and the attachment round trip.

## Engineering reference

[Poteto's pstack](docs/pstack.md) is imported as project-local agent skills, with its upstream revision and license recorded. This project uses its boundary-validation, reader-load and behavior-testing principles to guide changes.

### Private study packs

The app does not ship authored study cards or textbook PDFs. Open the matching PDF, then use **Import private study pack** to load your JSON file in the browser. The app checks the exact PDF identity. The pack stays in that browser; without it, Desk uses information from the PDF itself. This public package runs the generic test suite. The textbook-specific fixtures and their regression checks are kept separately.
