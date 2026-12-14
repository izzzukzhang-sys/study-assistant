# Study packages in Desk

Choose **Open study package**, select the folder and the matching PDF, then choose **Open package**. Try the [Seminar folder](../tests/fixtures/study-package/seminar) with [Seminar.pdf](../tests/fixtures/study-package/Seminar.pdf). The slide asks a question. Desk should show a mention, a missing explanation and a self-check with a hidden answer.

Your own AI prepares the folder. Desk reads the outline and report first and checks each reading on selection. Keep the PDF separate and keep previous revisions. Select a revised folder explicitly. Your notes and progress stay in Desk.

## Prepare a request

Give your AI the PDF, exact requested boundaries and an optional goal. Keep the source and review files local. Use the skills in order.

1. Build [one outline](../skills/study-outline/SKILL.md) from the headings. Retain the author's hierarchy. Mark overviews provisional until inspected at the scope they describe.
2. [Extract](../skills/study-section/SKILL.md) one section with its outline entry. [Check each item](../skills/study-extraction-check/SKILL.md) against the surrounding original. Repeat for all requested sections.
3. [Review the source independently](../skills/study-extraction-score/SKILL.md) and give the learner one result. [Resolve research once](../skills/study-research-decision/SKILL.md) for the request. Only an approved critical gap with enabled web access can proceed to [gap research](../skills/study-gap-research/SKILL.md).
4. [Check the entire package](../skills/study-package-delivery/SKILL.md) before delivery. The local commands below require the project's Node dependencies. They make no network requests.

## Independent review

Start a fresh review without candidates. Inspect the original pages one section at a time, including images wherever extracted text loses notation or worked lines. Save the reference before showing the reviewer any candidates. Preserve the exact partial-page boundaries in the book's scope.

For the Seminar example, save the following as `REFERENCE.json` outside the package folder.

```json
{
  "pages": [1],
  "unchecked": [],
  "items": [],
  "gaps": [
    {"id":"meaning","readingId":"discussion","description":"What does thermal lag mean?","critical":true}
  ],
  "reason": "The slide asks for an explanation but supplies none."
}
```

- `pages` lists the requested physical pages. `unchecked` names any region the reviewer could not inspect, even visually.
- `items` lists distinct definitions and reusable formulas once each. For example, a reviewed definition could be `{"id":"density","kind":"definition","page":1,"label":"Density"}`. The other eligible kind is `formula`. Keep the supporting wording, conditions and notation in the private review.
- `gaps` describes explanations missing from the reviewed source. Use only a minimal, shareable question for each description. Mark a gap critical only if it prevents the learner reaching the goal. The optional `reason` explains the overall recommendation.

Now compare the actual candidates with the independent reference. Write one row per candidate in `CHECKS.json`. The slide gives one mention.

```json
[{"id":"thermal-lag","kind":"mention","fidelity":true,"context":true}]
```

Use distinct check IDs across the request. Write `reference` with the matching reference ID for eligible items. Check meaning, notation and locator under `fidelity`, then assumptions, units and surrounding use under `context`. If either fails, record a specific reason, repair just this item and record one recheck. For example, this definition passed after a locator repair.

```json
[{"id":"density-item","kind":"definition","reference":"density",
  "fidelity":false,"context":true,"reason":"The locator points to the example.",
  "recheck":{"fidelity":true,"context":true}}]
```

On a second failure, give the recheck a reason and set `uncertain` to `true` for unresolved notation. Withhold the claim and flag its verified location. A passing item accepts no retry.

```sh
node study-package.cjs score REFERENCE.json CHECKS.json SCORE.json
```

The output file records the judgments and one recommendation. The console shows only the aggregate. An eligible item earns credit once with a matching kind and passing checks. Missing or incorrect items remain in the denominator. Four captured out of five yield **4/5 · 80%**. Mentions, worked substitutions, exercises and duplicates add no credit. Remove unsupported additions from verified content. For **Coverage incomplete**, inspect the named locations before reporting a percentage. Seminar gives **No definitions or reusable formulas to score** and still has a learning gap.

The command relies on the reviewer's judgments. It cannot tell whether the scan was independent or an explanation was accurate. In a benchmark, freeze a separate human reference first. Compare both the independent review and the delivered reading to it. Record actual text and image inputs per stage, including retries, separately from file sizes and local page reads. Mark unmeasured token counts unknown.

## Research decision

Share the overall result, recommendation and reason. Ask once for all critical gaps. If the learner has yet to decide, wait. Never research missing extractions or unreadable regions.

Save one `DECISION.json`. For the Seminar example use `{"approved":false}`.

| Situation | Decision input | Result |
| --- | --- | --- |
| No critical gap | `{}` | `skipped` |
| Learner declines | `{"approved":false}` | `declined` |
| Web access unavailable | `{"approved":true,"webEnabled":false}` | `disabled` |
| Approved, enabled, no supported result | `{"approved":true,"webEnabled":true}` | `unresolved` |

For a controlled success case the following is a supplied example only. The reserved example URL represents a test citation. This proof uses no live Levitate interface. Mark a real response supported only after checking its source.

```json
{"approved":true,"webEnabled":true,"responses":[
  {"gapId":"meaning","text":"Example response for a controlled test.",
   "title":"Example source","url":"https://example.org/test","supported":true}
]}
```

```sh
node study-package.cjs decide SCORE.json DECISION.json RESULT.json
```

The local result contains three parts. Keep it outside the package and choose new output names for each run. The commands preserve existing files.

- Write `report` as [report.json](../tests/fixtures/study-package/seminar/report.json). It retains the source-only counts, misses, unsupported items, uncertainties and gaps, and adds the decision to the recommendation.
- `handoff` shows only the approved critical questions when web access is enabled. Nothing is sent. Keep private details, source files and learner records out of the questions.
- Append each entry in `supplements` to the reading named by its gap's `readingId`. A supported, cited result yields `supplemented`. Keep each remaining gap visible. Only the first response per critical gap is considered. A failed or uncited response triggers no automatic retry.

## Package files

Use UTF-8 JSON files of at most 2 MiB each, plain text fields and stable IDs matching `[a-z0-9][a-z0-9_-]{0,79}`. Keep only the listed files in the folder. Copy the Seminar example to experiment without changing the original.

- [book.json](../tests/fixtures/study-package/seminar/book.json) contains `format` equal to `study-package/v1`, positive integer `revision`, `title`, `scope`, `source` with lowercase SHA-256 in `sha256` and physical page count in `pages`. Supply a direct `reading` entry for a slide, or an ordered `chapters` array of IDs.
- `chapters/<id>.json` contains `id`, `title`, `overview`, boolean `provisional` and ordered `readings`. Each reading entry has those same four outline fields. Reading IDs are unique across chapters. For a textbook, Module 8.2 belongs inside Reading 8.
- [readings/<id>.json](../tests/fixtures/study-package/seminar/readings/discussion.json) contains the reading `id`, `sections`, `evidence`, `selfChecks` and `supplements`. Include all arrays. Each section has `id`, `title` and `items`. Use unique IDs within the reading for each record type.
- Each item has `id`, `kind`, `title` and `evidenceId`. Choose `definition`, `mention`, `formula`, `substitution` or `exercise`. Use `explanation` only for a supported AI explanation. Omit it when `uncertain` is true. Link to formulas and exercises in the original PDF.
- Include at least one item with evidence per reading. Each evidence record needs `id`, one-based physical `page` and a recognizable `label`. Add case-sensitive `match` text or a `box` of fractional left, top, right and bottom coordinates from the top-left corner when available. Use distinct evidence for a formula and its worked use. Preserve the notation. If text loses an exponent, use the verified region. A repeated phrase without a region, or a page and label alone, leaves a saved record for review across revisions.
- Each self-check has `id`, `question`, `answer` and `evidenceId`. Each supplement has `gapId`, `text`, citation `title` and an HTTP(S) `url`. Keep web material separate from original evidence and AI explanations.
- `report.json` is the complete request report from the decision above.

Run the delivery check with the package folder first and its original PDF second.

```sh
node study-package.cjs check tests/fixtures/study-package/seminar tests/fixtures/study-package/Seminar.pdf
```

A failure blocks delivery. The command checks the fingerprint, page count, all files, references, text matches and region bounds. Inspect the actual page to confirm a box encloses the intended material and the evidence supports the claim. Desk opens reading files only when selected.
