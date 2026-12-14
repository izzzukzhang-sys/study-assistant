# Reading plans in Desk

Open the original textbook, then choose **Reading route → Import reading plan** and select the Markdown file. Try [Portfolio Risk Measures](examples/cfa-module-8-2-reading-plan.md) with *CFA 2027 Level I Schweser Notes Book 1*. The plan opens on import and its links take you to the original PDF. Close a source preview to continue the plan, or choose **Open PDF in new tab** to keep the source beside Desk.

Desk keeps one imported plan per PDF in this browser. Use **Back to textbook route** to resume the existing route and **Open reading plan** to return to the imported plan. To update it, choose **Replace reading plan**. Keep the Markdown file if you want to move the plan to another browser.

## Write an importable plan

Use the [textbook-reading-plan skill](../skills/textbook-reading-plan/SKILL.md) to prepare the plan. The sample shows the complete format. Use UTF-8 Markdown up to 64 KB.

1. Begin with a single line in the form `<!-- study-desk-reading-plan/v1 sha256=PDF_SHA_256 scope=exam -->`. Replace `PDF_SHA_256` with the 64-character hash of the exact PDF. Use `scope=study` for general learning. On Windows, `Get-FileHash -LiteralPath 'book.pdf' -Algorithm SHA256` gives the hash.
2. Put a single `#` title on the next line. Introduce the passage and name the study goal if the learner gave one. Otherwise, name the author’s objective or identify what you inferred from the material.
3. Use `## Core concepts` with a `###` heading per step in study order. Use `## Supporting notes` with the same step format for secondary material. Each step has instructions, one or more PDF citations, and a paragraph beginning with `**Why.**` that explains its placement and priority.
4. Add a practice check and a `## Source index`. Other `##` headings can hold optional routes or worked material. Desk displays paragraphs, `**bold**` text, lists with `- `, and PDF links. Use blank lines between paragraphs and lists.

Write each citation as `[Printed heading, formula or question](#page=193)`. Use the one-based PDF page, counting the cover as page 1. The label should identify the spot on that page. Append optional fields to the link:

| Field | Use |
| --- | --- |
| `match=Module%20Quiz%208.2` | A distinctive phrase from the printed source that Desk can find in the indexed page text. URL-encode spaces and punctuation in the phrase. |
| `kind=objective` or `kind=practice` | Mark a cited learning objective or practice item. Supply a `match` identifying the specific objective or question. |
| `box=.1,.2,.9,.3` | A verified visual region in left, top, right, bottom order, as fractions of the page width and height from its top left. |

The highest proposed rank for exam prep requires a resolving objective citation or citations to at least two distinct practice items. Desk checks the PDF identity, whether the page exists and whether any supplied match occurs on it. A failed citation within a step, missing source or missing reason gives the step **Needs review**. Page-only links can open visual material whose text is unavailable. When a cited objective or question cannot be matched, the learner can check the original and update the plan. The written reason lets the learner judge whether the source supports the proposed rank.
