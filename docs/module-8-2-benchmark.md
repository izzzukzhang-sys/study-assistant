# Extraction benchmark for Module 8.2

This draft uses *CFA 2027 Level I Schweser Notes Book 1*, Module 8.2, Portfolio Risk Measures. It begins below Quiz 8.1 on PDF page 191 and ends with Quiz 8.2 on page 193. Module 8.3 begins on page 194. Page numbers count from the first PDF page.

## Reader’s reference

Reading 8’s learning objective 8.a asks the learner to calculate and interpret portfolio return and risk measures (PDF p. 187). The priorities below come from reading the printed passage, worked example and quiz before inspecting the saved entries. The reader decides which skills deserve a place among their priority items.

| Item | Expected priority | Textbook evidence |
| --- | --- | --- |
| Portfolio variance and the role of covariance | Essential. Explain how each asset’s weight and risk enter the two-asset calculation and why there is a cross term. | Page 191 gives the general and two-asset equations. Pages 192–193 apply the latter to four allocations. |
| Covariance from correlation and two standard deviations | Essential. The reader should be able to calculate this input from the three quantities given. | Page 192 gives the relationship. Quiz 8.2 asks for the calculation on page 193. |
| Portfolio standard deviation | Essential alongside variance. Explain the square root and why it returns risk to the same units as returns. | Page 191 explains the units. Page 193 reports standard deviation for each allocation. |
| Expected return and risk as allocations change | Essential worked use. Use the same weights to calculate expected return, variance and standard deviation for a mixed portfolio. This can sit inside the variance entry. | The allocation table is on page 192 and the worked calculations are on page 193. |
| End-of-period portfolio weights | Supporting review. Compound each holding’s realized returns, then divide its ending value by the new portfolio total. | Quiz 8.2, question 2, on page 193 tests this earlier skill. |
| Estimating covariance when inputs are uncertain | Supporting detail. Preserve the author’s qualification about dependencies among the inputs. | Page 192, immediately below the correlation formula. |
| Portfolio manager’s name | Omit from the study list. It identifies the example’s character and plays no part in solving it. | Page 192. |

One judgment for the reader is whether calculating end-of-period weights deserves its own essential entry. The quiz tests it, while the worked example concentrates on the implications of changing allocations.

## Comparison with the saved Desk notebook

The baseline is revision 1 of the saved Book 1 Desk notebook, with local extraction and an empty reader goal. Its digest matches the source PDF (`17f6dfc8a2a433addd511f17d9654a5a5e4948fe76cc2297d65bd3713b575f94`). I used `desk-notes.cjs books` to identify the book and `find` with “portfolio risk measures” to locate the heading. To include entries a title search misses, I selected every displayed entry with evidence on pp. 191–193, checked the excerpt against the module boundaries, and used `read` for each match. The tiers below come from the saved entries. “Missing” here means missing from the evidence for this passage. Related entries elsewhere in the book may have different sources.

| Saved entry | Tier | What a learner can recover |
| --- | --- | --- |
| Portfolio Risk Measures | Index | Points to the module opening on page 191. |
| variance of portfolio returns | Index | Names weights, variances, and covariances on page 191. The inline symbol is missing, and the explanation omits the two-asset equation and worked use. |
| Variance and standard deviation | Index | Identifies both as risk measures on page 191. The saved sentence omits the square-root relationship and its interpretation. |

The heading introduces the other entries. Each excerpt makes a distinct claim that page 191 supports. The variance sentence has a gap where the symbol should appear. The passage also has no saved evidence for the covariance forecasting qualification or the end-of-period weight question. Omitting the manager’s name costs the learner nothing.

## What the learner needs to solve the example

PDF page 191 displays the general variance equation, its two-asset expansion and the square root that gives portfolio standard deviation. All three displays disappear from plain-text extraction. The saved variance entry names the inputs, but its excerpt gives no way to determine which weights to square or why the covariance term is doubled. In the general double sum, each distinct pair appears in both orders. For two assets the printed equation reduces to

**σₚ² = w₁²σ₁² + w₂²σ₂² + 2w₁w₂ Cov(R₁, R₂).**

In the textbook’s 75/25 portfolio, expected return is 0.75 × 10.25% + 0.25 × 7.4% = **9.54%** (rounded). With asset standard deviations of 16.1% and 14.5% and covariance 0.014, variance is 0.75² × 0.161² + 0.25² × 0.145² + 2 × 0.75 × 0.25 × 0.014 = **0.021144625**. Taking the square root gives **14.54%** in return units. The printed allocation is on PDF page 192 and its solution is on page 193. The saved entries supply neither the allocation nor a worked result to check against.

Quiz 8.2 tests a different step. When given correlation instead of covariance, the learner needs Cov(R₁, R₂) = ρ₁₂σ₁σ₂ (PDF p. 192). Substituting the quiz inputs gives 0.40 × 0.16 × 0.08 = 0.00512, or **0.0051** to the precision of the choices (p. 193). This is a separate omission from losing the variance formula.

## Discrepancies that matter most

**Formula capture check.** On PDF page 191, **Extract formulas** suggested all three displayed equations. Visual inspection of the crops confirmed the two summations in the general variance expression, the covariance cross term in the two-asset expression, and the radical in the standard deviation expression. The table below describes the saved notebook baseline.

| Learner task | Baseline finding |
| --- | --- |
| Find and use the portfolio variance calculation | **Low placement and missing evidence.** The variance entry is in Index. Moving it higher would make the topic easier to find, but the learner would still need the equation on p. 191. |
| Obtain covariance when the problem gives correlation | **Omitted.** No passage entry gives the conversion on p. 192, which quiz question 1 requires on p. 193. |
| Check what a change of weights does to return and volatility | **Incomplete method and omitted worked use.** The saved notes name standard deviation without explaining its units or its square-root relationship to variance. They provide no solved allocation from pp. 192–193. |

For a later generalization check, reserve Book 1 Reading 9, *Simulation of Financial Asset Prices and Returns*. I selected it from the contents and left its passage and generated entries unexamined. Once the reader settles the criteria on Module 8.2, apply them to that reading before making further adjustments.
