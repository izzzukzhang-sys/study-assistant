---
name: study-research-decision
description: Resolve one learner decision for all critical learning gaps after the request is scored.
disable-model-invocation: true
---

# Decide on research once

Use the overall result, the goal and gaps in the score file. Give the learner a brief result, a recommendation and the reason. Separate extraction errors and unchecked regions from genuine learning gaps.

1. With no critical gap, skip research. Otherwise group all critical questions into one request for explicit approval. If the answer is pending, stop and wait. Preserve one decision for the request.
2. On approval, check whether web access is enabled. Only if both gates pass may [gap research](../study-gap-research/SKILL.md) receive the minimum approved questions. Keep any returned citations separate from the source.
3. Record the [decision](../../docs/study-package-format.md#research-decision) and supplied responses. Run `node study-package.cjs decide SCORE.json DECISION.json RESULT.json` once. Keep unresolved gaps visible.

Stop with the original assessment and the separate results. Hand them to [delivery](../study-package-delivery/SKILL.md).
