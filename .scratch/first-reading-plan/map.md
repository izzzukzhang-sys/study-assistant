# Designing the first personalized reading plan

Label: wayfinder:map

## Destination

Write a buildable specification for an assistant that reorganizes a whole textbook into a personal study order. Judge it against a worked plan drawn from the learner's CFA Level I Book 1, including one sequence of passages the learner can try and evaluate.

## Notes

The learner's experience with university mathematics and CFA textbooks, alongside feedback from friends, motivated the project. The first example uses CFA material. The underlying design should also accommodate other subjects.

The requested plan draws on a whole-book concept map. For a given study goal it groups useful passages across chapters, identifies assumed background, and distinguishes material to skim, study closely, or revisit. Each change of order needs a reason the learner can use.

This is a local Markdown Wayfinder map. Its decision tickets live in the adjacent `issues/` directory. Use the grilling and domain-modeling skills to work through design decisions with the learner.

The [draft pilot specification](spec.md) brings the agreed decisions together. The [worked Book 1 session](concept-map-prototype.html) illustrates how the starting point changes the reading order for the portfolio return passage.

## Decisions so far

- [Choose the worked CFA study session](issues/01-choose-the-worked-example.md) established Book 1 as the source and deep, connected understanding across its content as the learning goal, with exam readiness as the eventual outcome.
- [Decide when to bring a passage forward](issues/02-order-and-connect-passages.md) established how to handle deferred explanations, assumed prerequisites, and connections the author leaves implicit.
- [Decide when the learner can skim](issues/03-adapt-to-the-learner.md) selected two varied questions now and one fresh application later as the Book 1 pilot benchmark.
- [Account for the whole book as the order changes](issues/04-track-book-coverage.md) established how to count demonstrated skills and when deferred passages return.

## Not yet specified

How study sessions fit together over time, how the learner will judge the new reading order after trying it, and how their feedback should change subsequent sessions.

## Out of scope

Building and deploying the application falls beyond this planning milestone.
