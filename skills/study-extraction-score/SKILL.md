---
name: study-extraction-score
description: Build an independent source reference and score one complete study request after extraction.
disable-model-invocation: true
---

# Score the request once

Begin in a fresh context with the requested boundaries, goal and original PDF only. If the candidates are already visible, use a separate review context before proceeding.

1. Inspect one source section at a time, including the original visuals. Freeze an independent [reference file](../../docs/study-package-format.md#independent-review) before reading any candidates. Count each distinct definition or reusable formula once. Record unreadable regions and explanations absent from reviewed material separately.
2. Now compare each checked candidate with the original and reference. Link it to a reference ID only when meaning, conditions and evidence agree. Retain failed judgments and flag unsupported additions. For a benchmark, compare the reference and candidate set separately with the human review.
3. Run `node study-package.cjs score REFERENCE.json CHECKS.json SCORE.json`. Report misses separately from learning gaps. Withhold percentages for incomplete coverage or an empty reference.

Stop with one score file for the request. Pass it to [the research decision](../study-research-decision/SKILL.md). Never research an omission or unreadable region.
