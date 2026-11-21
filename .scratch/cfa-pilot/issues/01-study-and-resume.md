# Study and resume a personalized Book 1 route

**What to build**  
A local reading workspace for the verified Book 1 passages. Open on the next recommended passage, use the learner's chosen background to order prerequisites, explain cross-reading connections, open the original PDF, and retain progress between visits.

**Blocked by**  
None.

**Status**  
Implemented.

- [x] The same money-weighted return goal supports a direct route and a route that brings forward the later discounting, NPV, and IRR passages.
- [x] Each concept and connection includes a source locator, with inferred connections identified.
- [x] Visiting or exploring a passage leaves it outstanding until the learner explicitly finishes it.
- [x] A returning learner resumes the same goal and starting preference at the next outstanding passage. The learner can inspect coverage in book order.
- [x] The local app runs against the learner's verified Book 1 PDF without a model call.

## Implementation scope

The [study desk](../../../index.html) uses passage focus as its working layout. The prototype ticket remains available for learner feedback.

## Proposed follow-up tickets

1. **Find connections in an uploaded textbook.** Build on the study desk to locate concepts and supporting pages in a new searchable PDF and open a plan derived from that book.
2. **Adapt the next reading using practice results.** Build on the study desk to score keyed practice, schedule a later application, and update coverage for skipped practice and deferred passages. This can start with the verified CFA content independently of arbitrary book uploads.
3. **Fill an assumed prerequisite from a cited source.** Build on uploaded-book mapping to locate a gap, compare outside explanations, and present the chosen source in the context of the passage.

The [pilot specification](../../first-reading-plan/spec.md) carries the acceptance criteria for the wider build.
