# Textbook study assistant

Open [the study desk](index.html) in Chrome and choose **Open textbook PDF**. The desk reads the PDF locally, opens **Whole book**, and saves the file and its index in this browser. An existing Book 1 attachment is indexed automatically when the updated desk opens.

## Reading an uploaded book

- Expand a contents entry and select a section to study it. The study-goal menu also lists the book’s entries. Bookmarks supply the structure when available. The fallback uses chapter headings, then page ranges.
- Use **Search all pages** to find a term across the book. **Explanations first** prioritizes passages with simple definition wording, then typographically emphasized occurrences. **Page order** shows the same matches in their original sequence. Each result includes a source excerpt and PDF page.
- From an indexed section, select an emphasized term to trace its uses. Select a shared-term connection to compare extracts from two different sections at their cited pages. These connections show vocabulary in common. A confirmed prerequisite requires additional evidence.
- **Finish and continue** marks a visited passage as read. Each PDF has its own progress and starting preferences. Reopening the desk restores the last book; opening a previous PDF reuses its saved index and progress.

The original 2027 CFA Level I SchweserNotes Book 1 also has two hand-mapped goals, money-weighted return and dividend yield in valuation. Their prerequisite routes supplement the full-book index. Before the first import, the desk previews these worked routes.

On the discounting passage in the money-weighted return route, the pilot offers two original keyed questions. A missed answer shows the calculation and offers a fresh variant. Two correct applications pause repetition. A later browser session offers a fresh project question before the NPV passage, when NPV is next. A miss brings the discounting review forward and preserves earlier practice and reading progress. Practice results stay in this browser.

## Local processing

Mozilla PDF.js extracts selectable text, bookmarks and font information. The desk builds page-grounded links from emphasized terms and section titles. It does not upload the PDF or use an LLM. A PDF with image-only pages needs a selectable OCR text layer for those pages to be searchable. Page references use one-based PDF page numbers.

The [pilot specification](.scratch/first-reading-plan/spec.md) describes the wider design. The offline PDF.js modules and their license are under [vendor/pdfjs](vendor/pdfjs/).

## Tests

Run `node --test study.test.cjs` for the planning, indexing and search tests. With Playwright available to Node, run `node --test tests/browser.cjs` for the offline browser checks. They use a temporary browser profile, the learner's CFA Book 1, and a small generated second textbook. Set `STUDY_CHROME` for a system Chromium executable or `CFA_BOOK1_PDF` for another location of the CFA fixture.
