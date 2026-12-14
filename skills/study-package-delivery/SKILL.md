---
name: study-package-delivery
description: Check all files and source locators before handing the learner a study package.
disable-model-invocation: true
---

# Deliver the checked package

Use the final outline, checked readings, decision result and matching local PDF. Keep the review files and any learner data outside the [package folder](../../docs/study-package-format.md#package-files).

1. Write the result's `report` to `report.json`. Add each cited supplement only to the reading identified by its gap. Check that unsupported claims are absent, uncertain locations remain marked and provisional labels reflect the scope actually reviewed.
2. Run `node study-package.cjs check FOLDER PDF`. It checks the complete structure and supplied text matches. Inspect the original page for each visual box and verify the evidence supports the claim.
3. If a record or locator fails, stop delivery and identify the defect. A structural pass never substitutes for the extraction check.

On success return the versioned folder and tell the learner to open it with the exact original PDF in Desk. Retain the earlier package for comparison. Stop without updating their notes or progress.
