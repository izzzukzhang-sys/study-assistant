# First personalized reading plan

Status: Draft for pilot review

## Problem statement

The learner wants deep, connected understanding of an uploaded textbook and, for the CFA curriculum, eventual exam readiness. A passage can rely on terms the author explains many pages later. By the time the learner finds the explanation, the original question is easy to forget. Repeated practice of a familiar skill also takes time away from harder material.

## Solution

Build a study assistant that uses a textbook's concept map, the learner's goal, and evidence of their understanding to recommend a passage and explain why it comes next. The opening view focuses on that passage. The learner can inspect a connection, open its source pages, and return to the plan.

Use the learner's uploaded 2027 SchweserNotes Level I Book 1 to judge the first version. The worked session targets money-weighted return in Reading 3. It must demonstrate a meaningful change in reading order and preserve coverage of passages deferred along the way.

## User stories

1. As a learner, I want the assistant to identify important concepts from across my textbook, including visually emphasized vocabulary, so that a later explanation can help me with an earlier passage.
2. As a learner, I want a recommendation based on my goal and current understanding, so that I can start at an appropriate depth and see why a passage is worth my time.
3. As a learner, I want a short context summary at a deferred explanation, so that I can continue reading when a brief definition is enough.
4. As a learner, I want the smallest self-contained prerequisite passage brought forward when I need deeper help, so that I can return to the original reasoning.
5. As a learner, I want labeled connections with links to the relevant passages, so that I can see how two ideas relate and inspect the evidence for an inferred connection.
6. As a learner, I want repeated uses of a concept to recall where I met it and identify what is new, so that I can deepen my understanding across chapters.
7. As a learner, I want a cited explanation of an assumed prerequisite when the book leaves a gap, so that I can continue with a source appropriate to the subject and edition.
8. As a learner, I want to consult a passage freely and explicitly mark it read when finished, so that exploration keeps my reading history accurate.
9. As a learner, I want deferred passages and new applications to remain visible in my plan, so that a personalized order still covers the book.
10. As a learner, I want the practice I already do to count toward the benchmark, so that familiar skills take less study time and a later application can check retention.
11. As a learner, I want immediate help after a miss, so that I can understand the reasoning before choosing whether to retry.

## Implementation decisions

- Keep passages tied to their source edition, reading, and one-based PDF pages. Form the concept map from textbook evidence. Trace terms found in emphasized text to their uses elsewhere. Give each connection a meaningful label. Mark relationships supplied by the assistant as inferred and link to the supporting passages.
- Keep a learner's passage history, self-reported starting point, and scored skill evidence distinct. Reuse the book's map as the plan changes. A passage recommendation includes the purpose, depth of study, and source. A visit becomes a completed reading when the learner chooses **Finish and continue**.
- If the learner defers a passage, offer independent material and restore the deferred passage before its next dependent reading, or at chapter review. Count demonstrated repetitive practice toward coverage and keep the delayed check due. Any new application in the same section stays on the plan.
- Pilot the agreed benchmark of two varied unaided successes on one skill, followed by a fresh application in a later session. Keep earlier evidence after a miss. Offer an explanation immediately and advance deeper review if the problem recurs or an upcoming passage depends on it. Use existing keyed questions and stored explanations when suitable.
- Compare outside sources when the book assumes unexplained background. Select an explanation that supports the particular claim and fits the learner's context. Cite the source. Routine progress updates, grading of keyed responses, and scheduling can run locally.

## Testing decisions

Exercise the assistant through the learner's reading plan. The primary acceptance check begins with the same edition, goal, and target passage for two learners. Compare the recommended pages, reasons, evidence links, and subsequent state changes. Use the worked route as a reference for the behavior an uploaded book should support.

| Situation | Observable result |
| --- | --- |
| The learner wants to study money-weighted return and asks to review discounting. | The plan brings forward Module 4.1, PDF pp. 71–72. It explains how the project application of NPV and IRR on pp. 431–433 prepares the learner for the portfolio example on pp. 47–48. The learner can open each reference. |
| A second learner wants the portfolio application directly. | The plan opens pp. 47–48 first. The supporting passages remain discoverable. The starting preference does not count as a scored result. |
| The learner visits a supporting passage, then finishes an assigned passage. | The supporting page records a visit. **Finish and continue** records completion only for the passage finished and advances the recommendation. |
| A learner defers a prerequisite or passes the practice benchmark. | The checklist explains each change. A deferred prerequisite resurfaces before it is needed, and skipped repetition leaves a later check and new applications available. |
| A learner misses a later check. | An explanation is immediately available. The record keeps prior successes. A recurring gap or a dependent reading can bring the relevant review forward. |

For the study pilot, record time spent finding prerequisite explanations, accuracy on fresh delayed questions, and practice time per skill. Ask the learner which page change helped or interrupted their reasoning. These are evaluation criteria for the pilot. No learning outcome has yet been measured.

## Out of scope

The first acceptance fixture covers one verified sequence within Book 1. Broader format and edition support and a production deployment are later work.

## Further notes

The HTML prototype uses hand-verified passages and learner-selected routes. It demonstrates recommendation and navigation behavior. Whole-book extraction, automatic ordering, durable learner records, and scheduled assessment belong to implementation. Layout preference remains open for learner feedback. The timing of a later check and the effect of session feedback on future sessions still need calibration.

The [Wayfinder map](map.md) indexes the decisions. The [open prototype ticket](issues/05-study-with-the-concept-map.md) tracks the worked session and the learner's verdict.
