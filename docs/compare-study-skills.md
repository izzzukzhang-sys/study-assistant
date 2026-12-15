# Compare two study skill versions privately

Run from the project directory. Keep the human reference, inputs, raw responses, run records and file paths outside the delivered package and repository. The comparator runs offline. It reads judgments from a human evaluator and makes no model calls.

**Evidence status.** Only synthetic checks are included. An empirical comparison still needs a held-out human reference and six independently collected runs. Replaying the tests supplies neither. Three runs can expose variation but cannot establish population accuracy.

## Before generating answers

Have a human inspect the held-out source independently of the candidates. Establish the exact scope, evidence, optional goal, model and generation settings. Keep the rubric and expected results hidden from the specialists. Give each expected result a case ID, a type (`item` or `exercise`) and an agreed classification. This example uses illustrative values.

```json
{
  "source": "human",
  "heldOut": true,
  "conditions": {
    "scope": "Selected section with exact start and end anchors",
    "evidenceSha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "goal": null,
    "settings": {"model": "model version", "temperature": 0}
  },
  "cases": [
    {"id": "one", "type": "item", "expected": "definition"},
    {"id": "two", "type": "exercise", "expected": "verified"}
  ]
}
```

Use a digest of the exact shared evidence, including any images. Record all applicable settings. Freeze the reference in a new local file and retain the printed digest privately.

```sh
node compare-study-skills.cjs freeze REFERENCE.json PIN.json
```

## Collect six judgments

Use three fresh independent contexts per skill version. Change only the version. Preserve first attempts before a specialist makes a single targeted repair. Judge each answer against the human evidence. A correct classification can still accompany wrong reasoning. An omitted case needs an explicit observation with `classification` set to `null` and `judgment` set to `omitted`. For an attempted case, supply its observed classification and `correct` or `wrong` for its substance. Include a repair only when attempted after failure. Count unsupported additions separately before and after repair.

Store a JSON object with `mode` set to `recorded` for actual observations or `synthetic` for simulated data. Its `runs` array must contain six entries. A single illustrative entry follows. Use the exact frozen conditions, the printed digest and actual timestamps, run IDs and context IDs.

```json
{
  "version": "baseline",
  "runId": "run-01",
  "contextId": "context-01",
  "independent": true,
  "startedAt": "2026-12-15T09:00:00Z",
  "referenceSha256": "replace with printed digest",
  "conditions": {
    "scope": "Selected section with exact start and end anchors",
    "evidenceSha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "goal": null,
    "settings": {"model": "model version", "temperature": 0}
  },
  "unsupported": {"first": 1, "final": 0},
  "cases": [
    {"id": "one", "first": {"classification": null, "judgment": "omitted"},
     "repair": {"classification": "definition", "judgment": "correct"}},
    {"id": "two", "first": {"classification": "verified", "judgment": "wrong"}}
  ]
}
```

```sh
node compare-study-skills.cjs compare PIN.json RUNS.json
```

The command checks the reference digest and timestamp, unique run and context IDs, matching conditions and complete observations. Independence, held-out status and human review remain evaluator attestations. Protect the original records. The comparator cannot detect invented IDs or prove a review was blind.

## Read the aggregate report

Versions appear in their first encounter order. Each pair gives a count and denominator. A zero denominator means no eligible observations. `final` retains the first result when no repair was attempted.

| Metric | Numerator and denominator |
| --- | --- |
| accuracy | Correct substance and expected classification / all expected observations |
| omissions | Missing items / all expected observations |
| unsupportedAdditions | Extra unsupported items / all returned items including extras |
| wrongAnswers | Incorrect exercise answers / expected exercise observations |
| repairs | Cases repaired / failed first observations |
| successfulRepairs | Repairs that passed / attempted repairs |
| classificationChanges | Cases with any different label across three runs, including omissions / reference cases |
| consistentlyWrong | Cases attempted but incorrect on all three runs / reference cases |

A repeated mistake may have zero classification changes. Share only these aggregate counts and redacted failure types. Never include raw prompts, learner records, case IDs or source excerpts.
