# Reviewing a Study Markdown package

Keep the original PDF, the working drafts and the private review files separate from the learner's package. Keep each accepted revision and its review together privately. The preparation commands run locally.

## Freeze the source inventory

Start in a fresh context with only the original PDF, exact scope and optional goal. Inspect the original page images when text extraction loses information. Record the physical pages including the cover. Save one entry per distinct definition or reusable equation. Record genuinely missing explanations separately from missed extractions and unreadable regions.

For the Seminar slide the source inventory is

```json
{
  "source": "be5ca728eafb04a5e331b0d5db756a0cd508e6239aed2b710f3c1a33db071ffd",
  "scope": "Slide 1",
  "independent": true,
  "pages": [1],
  "unchecked": [],
  "items": [],
  "gaps": [
    {"id": "meaning", "readingId": "discussion", "description": "What does thermal lag mean?", "critical": true}
  ]
}
```

```sh
node study-package.cjs freeze REFERENCE.json FROZEN.json
```

Do this before showing the reviewer any candidates. Save the frozen output in the draft as `reference.json`. Its fingerprint detects later changes. A reviewer who saw drafts must record `independent: false`. Software cannot establish which materials a reviewer saw.

List every selected physical page once, including unreadable pages. Name unchecked regions in `unchecked`. Describe each scoreable reference with `id`, `kind` (`definition` or `formula`), `page` and `label`. Use `types` to declare reviewed types even when nothing was found. For example, a search for a concept and a visual that finds only a concept can record

```json
{"requested":["concept","visual"],"reviewed":["concept","visual"],"absent":["visual"]}
```

Without a declaration, the report lists the types present in the reviewed documents. A missing document cannot establish that the original contained no relevant material.

## Inspect the item

```sh
node study-package.cjs inspect DRAFT PDF
```

Inspect the actual item and its supporting source, including any linked answers and visuals. Keep one private check per selected item. Copy `id`, `revision`, `hash` and `dependencies` from the inspected version. The dependency map links each required ID to the exact fingerprint checked. An item without dependencies uses `{}`.

Record the independent `reviewer`, `rule` set to `study-markdown/v1`, `method`, `reason`, and the two Boolean judgments `fidelity` and `context`. For eligible items add the matched reference ID as `reference`. Reject a reference match if the meaning, conditions or evidence differ. A mention receives no credit. Keep reviewer notes private. A public approval identifies the checked revision, rule and dependency fingerprints.

Store the private array of checks in `checks.json`. The [Seminar example](../tests/fixtures/markdown/seminar/checks.json) reviews the prompt as a mention. When correcting an item, keep its original failed check. Add a single `recheck` containing the complete new review with the same ID, increased revision, new fingerprint and `repairedBy` set to the responsible producer. Recheck every changed dependency, including indirect uses. Leave unaffected reviews untouched.

If the recheck fails, remove the unsupported item from delivery. Keep both findings privately and set `withheld` to true and `producer` to the responsible owner on the first check. Flag unclear notation with `uncertain`. A separately checked reference to the original can remain available. No failed claim earns credit.

## Research decision

Explain the source-only assessment. Present all learning-critical questions together and wait. Exclude names, identifiers, excerpts, files and personal records from each question. Use a separate response only when the learner approves and web access is enabled. No Desk command calls a provider.

Save one `decision.json` in the working draft. With no critical gap use `{}`. For Seminar the prompt asks a question and supplies no explanation. A decline uses `{"approved":false}`. The learner sees the gap, with no percentage because the reference has no eligible items. With approval but disabled web access, use `{"approved":true,"webEnabled":false}`.

This controlled example shows the shape of a supplied and checked response. The reserved URL is a placeholder.

```json
{
  "approved": true,
  "webEnabled": true,
  "responses": [
    {"gapId":"meaning","supported":true,"title":"Example","url":"https://example.org/lag","text":"A delayed temperature response."}
  ]
}
```

Only the first supplied response to each approved critical gap is considered. A missing or unsupported response leaves that gap unresolved. The source score counts distinct, correctly captured definitions and reusable equations. An omission stays in the denominator. A duplicate adds no credit. Incomplete coverage, lost independence and empty inventories suppress the percentage. The summary reports unresolved gaps and checks for exercises, visuals and dependencies separately.

## Prepare and revise

```sh
node study-package.cjs prepare DRAFT PDF FIRST
node study-package.cjs check FIRST PDF
node study-package.cjs prepare REVISED_DRAFT PDF SECOND FIRST
node study-package.cjs check SECOND PDF
```

Start the package at revision 1. For each revision keep the selected previous package and choose a new output folder. Increment the book revision by one. Give each changed item and its containing document higher revisions, then repeat the relevant checks. Moving a file without changing its content preserves its item reviews. Keep each earlier package with its own approvals.

For the second delivery add `changes.json` to the revised draft. Copy `baseRevision` from the previous manifest's `revision` and `baseHash` from its final `history` entry. Replace the placeholder below.

```json
{"baseRevision":1,"baseHash":"<previous history hash>"}
```

For a split add `"splits":[{"from":"old","to":["first","second"]}]`. For a merge add `"merges":[{"from":["first","second"],"to":"combined"}]`. Use new IDs of the same type for the results. Retired identities cannot be reused. Repeating preparation from the same base and inputs gives the same revision. A stale base or changed approval blocks delivery.

These checks detect inconsistent files and reviews within a local revision. They do not authenticate the identity of an outside reviewer. Keep the original package and its review records as independent evidence.
