# Prepare and study a Markdown package

Desk can open a Study Markdown v1 folder alongside its original PDF. The learner's AI prepares the study material. Preparation checks the reviewed revisions, files, references and citations before the learner opens them. Desk reads the outline and navigation first, then opens each reading on demand.

## Try the one-slide example

Run these commands in the project directory with Node 22 or newer and the dependencies installed. Use a new output directory for each command that writes a package or copy.

```sh
node study-package.cjs prepare tests/fixtures/markdown/seminar tests/fixtures/study-package/Seminar.pdf seminar-v1
node study-package.cjs check seminar-v1 tests/fixtures/study-package/Seminar.pdf
node study-package.cjs export seminar-v1 tests/fixtures/study-package/Seminar.pdf seminar-copy
npm start
```

Open **Study Desk → Open study package**. Select the prepared `seminar-v1` folder and the same slide PDF. The slide asks about thermal lag. Expect a mention, a gap and no percentage. Open its source, return, star the item or save a note. Keep the original PDF and previous packages. Browser storage holds your notes, attempts, stars and reading progress. When a new edition or ambiguous citation prevents a safe match, inspect the earlier package and its original records.

## Prepare your material

Keep private working material outside your repository. The [slide draft](../tests/fixtures/markdown/seminar/) shows each required input. The [complete measurement example](../tests/markdown-fixture.cjs) generates a six-page PDF, chart and chapter for tests. It simulates reviewer judgments for synthetic cases only.

1. Start [the outline](../skills/study-outline/SKILL.md) and a [blind inventory](../skills/study-gap-detection/SKILL.md) in independent contexts. Keep the original PDF separate. Record the chosen edition, scope, page count and physical boundaries. Freeze the inventory before showing any candidate to the reviewer.
2. Request only the [concepts](../skills/study-concepts/SKILL.md), [equations](../skills/study-equations/SKILL.md), [exercises](../skills/study-exercises/SKILL.md) and [visuals](../skills/study-visuals/SKILL.md) needed for this section. Preserve the author's order. Verify the selected source and identify the owner of every item.
3. Integrate [connections](../skills/study-connections/SKILL.md) and the [reading plan](../skills/study-reading-plan/SKILL.md). Follow `study:` references to the prepared edition. Use a readable pending label for an optional destination outside this scope.
4. Run `node study-package.cjs inspect DRAFT PDF` to obtain the item fingerprints for [independent review](../skills/study-content-review/SKILL.md) and [cross-validation](../skills/study-cross-validation/SKILL.md). Have the responsible owner apply [one targeted correction](../skills/study-refinement/SKILL.md) when needed. Record the actual judgments. Fingerprints cannot establish educational accuracy or reviewer independence.
5. Compare the reviewed items with the inventory. Ask once about all critical learning gaps. Only the [gap research role](../skills/study-gap-research/SKILL.md) may check a supplied response following approval with web access enabled. Desk never sends the question.
6. Follow the [private review and revision instructions](markdown-review.md) for `reference.json`, `checks.json`, `decision.json` and, for a replacement, `changes.json`. Use `prepare`, `check` and optionally `export` as above. Review files and raw responses stay private. The learner receives a summary, Markdown, inert PNG assets, a manifest and generated navigation. Explicitly open a replacement. A failed check leaves the previous package available.

## Authoring contract

Use UTF-8. Paths have lowercase letters, digits, hyphens and underscores with slash-separated directories. Files are limited to 2 MiB each. Use stable lowercase IDs of 1–80 characters starting with a letter or digit. Within one edition keep retired IDs reserved. Choose one document for each content type present in a section. Only put authored Markdown and referenced PNG assets into the draft alongside the private JSON inputs.

Every file uses a scalar header as in [book.md](../tests/fixtures/markdown/seminar/book.md) and [concepts.md](../tests/fixtures/markdown/seminar/concepts.md). A single title precedes second-level headings ending in `{#permanent-id}`. The outline has chapters followed by their readings or one direct reading. Each entry has `Type`, `Provisional` and `Overview`. A heading-only overview stays provisional. The book revision starts at 1. A goal is optional.

For partial pages use `start_anchor` and `end_anchor` with unique text. Record the same strings as `startAnchor` and `endAnchor` in the frozen source inventory. For a region on a partially selected page also record the top or bottom cutoff as `start_y` or `end_y`, mirrored as numeric `startY` and `endY`. Fractions run down the page from zero to one. Inspect the original visually to verify a highlighted region. A coordinate check alone cannot confirm its meaning.

Content headers add `reading_id`, `section_id` and `section_title`. Each item supplies the `Type` matching its document, positive `Revision`, and `Origin` (`textbook`, `ai` or `generated`). Use the exact subsection names in the corresponding skill. A `Source` subsection contains one labeled physical PDF reference. Count the cover as page 1.

```markdown
### Source

- [Density formula](#page=4&box=0.07,0.17,0.50,0.21)

### Relationships

- uses: [Density](study:concept-density)
```

Use `match` with URL-encoded text for a distinctive passage. A box gives left, top, right and bottom coordinates. A bare page link is possible when evidence cannot be isolated reliably. Use a local path such as `assets/chart.png` in the visual's `Asset` subsection. Keep HTML, remote images and arbitrary embedded links out of the package. The standalone Markdown export generates relative links, item anchors and local image references while retaining printed page labels.

Source-only or uncertain equations remain available for inspection and earn no extraction credit. Incomplete coverage, lost independence and empty inventories omit the percentage. Only checked and reconciled exercises can contribute to correctness. Keep the comparison of skill versions separate from the score for a request.

## Verification

Run `npm run test:markdown` with a Playwright browser installed. Use `npm run test:all` to include earlier formats. On Windows set `STUDY_CHROME` to an installed Chrome executable if the headless shell cannot open a PDF. For a private evaluation use the [two-version comparison guide](compare-study-skills.md). Synthetic results test the machinery and leave actual skill quality unmeasured.
