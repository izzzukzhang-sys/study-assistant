---
name: study-visuals
description: Prepare accessible PDF visual references and selectively reconstruct checked charts, diagrams or tables.
disable-model-invocation: true
---

# Prepare a section's visuals

Use the original figure or table, caption, nearby interpretation and available data from the requested section. Write one `visual` document. Each item needs a permanent ID, revision, origin, PDF location, `Caption`, accessible `Description`, `Interpretation` and `Visual type` of `Chart`, `Table`, `Diagram` or `Illustration`.

1. Prefer the original when the visual is already clear. For a conceptual illustration, label the new explanation and distinguish it from the author's figure.
2. Inspect chart values, axis scales and units, labels, legends and series. Check a diagram's direction, grouping and omissions. For a table compare column headings, row alignment, totals and footnotes. Never fill in missing quantities.
3. When reconstruction improves understanding, record `Transformations` and an `Asset` path to a local PNG under `assets/`. Link the relevant learning items. Use `Visual check` of `Pass` only after comparing the rendered result with the original. Preserve accessible text.
4. If a check fails or values are missing, use `Source only` with the reason. Exclude the reconstruction and its asset. Preserve the source and label any remaining uncertainty.

Stop at the section boundary. Send the original and any asset for [independent review](../study-content-review/SKILL.md). The reviewer checks visual fidelity separately from extraction coverage.
