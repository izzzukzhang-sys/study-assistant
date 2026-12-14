---
name: study-extraction-check
description: Check an extracted item against its original PDF passage before accepting it.
disable-model-invocation: true
---

# Check one item

Inspect the candidate and the surrounding original passage or visual region. Include its explanation and any linked self-check. Keep this review separate from the learner's answer.

1. Record `fidelity` for accurate meaning, notation, physical page and locator. Record `context` for the surrounding conditions, units, example versus general rule and support for the explanation and answer. A resolving link cannot establish either judgment.
2. Use the [candidate check format](../../docs/study-package-format.md#independent-review). On failure, state a precise reason. Repair just this item once and record its single `recheck`. Leave all passing items untouched.
3. On a second failure, withhold the claim. For uncertain notation, retain only a verified location, set `uncertain` to `true` and omit the explanation. Flag unsupported material and remove it from verified content. An invalid locator still blocks delivery.

Stop at a pass or the failed recheck. Continue with the next item or requested section. After the final section, begin a [blind source review](../study-extraction-score/SKILL.md) in a fresh context.
