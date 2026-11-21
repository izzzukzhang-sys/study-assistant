# Textbook study assistant

Open [the study desk](index.html) in a desktop browser. The pilot runs locally and uses seven verified passages from the 2027 SchweserNotes Level I Book 1 PDF. It opens with the passage-focused concept map.

Choose a study goal and a starting point. For money-weighted return, **Start with discounting** brings pages 71–72, 431–432, and 433 forward before pages 47–48. Select a connection to inspect its evidence. Select a neighboring concept to explore its passage. **Finish and continue** records completion and advances the reading plan.

Choose the original Book 1 PDF on first use. The app checks the edition so its references match the printed content on each PDF page. The browser keeps the attachment, reading preferences, visits, and completions on this device. Open the same study desk in the same browser to resume.

The [pilot specification](.scratch/first-reading-plan/spec.md) describes the wider book-mapping, coverage, and assessment design. This build uses the verified CFA concept map and calculates routes from its prerequisite relationships.

Run the route tests with `node --test study.test.cjs`.
With Playwright installed, run `node --test tests/browser.cjs` for the offline browser test. It uses a temporary browser profile and the local Book 1 PDF. Set `STUDY_CHROME` for a system Chromium executable or `CFA_BOOK1_PDF` for another location of that edition.
