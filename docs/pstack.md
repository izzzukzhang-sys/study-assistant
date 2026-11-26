# Pstack reference

The project-local skills in `.agents/skills/` come from [Poteto's official pstack](https://github.com/cursor/plugins/tree/7a583913eb1b8d1a0ee76753d1a2cf072e7b54f9/pstack), part of `cursor/plugins`. The import is pinned to commit `7a583913eb1b8d1a0ee76753d1a2cf072e7b54f9` and contains all 58 upstream skill directories. The source files are unchanged.

[source.json](third-party/pstack/source.json) records the complete import list. [LICENSE](third-party/pstack/LICENSE) retains the upstream MIT license and Lauren Tan's copyright notice. Installed copies are ignored by Git; the source record makes the import reproducible.

## Applied to this codebase

- **Model the Domain:** `Practice.plan` owns five exclusive phases: practice, pause, later check, review and ready. The reading planner and practice panel consume that decision instead of reconstructing it from separate flags.
- **Separate Before Serializing Shared State:** `LearningStore` saves each answer under its own event ID. It merges concurrent events deterministically while retaining legacy history. Review acknowledgements also use independent per-event keys, so an old window cannot replace another answer's completed review.
- **Boundary Discipline:** `Practice.parseAttempts` validates stored attempts; `LearningStore` validates event envelopes. Invalid entries are filtered while valid history remains usable. The fallback cache uses the same per-book keys as persistent storage.
- **Fix Root Causes:** search keeps the original Unicode query instead of transforming it before matching. Source URLs belong to the open desk's lifetime, so switching books does not invalidate previously opened sources. Bookmark ranges include proven continuation text before the next heading; parent headings bound cross-chapter ownership.
- **Minimize Reader Load:** one private passage-span calculation serves term links, explanations, catalog previews and search navigation. Citations retain original-text positions. `tests/helpers.cjs` owns browser-profile cleanup, generated PDFs and fixture locations.
- **Test Behavior, Not Implementation:** tests verify retained concurrent answers, event-specific reviews, correct shared-page navigation and citations, damaged-data recovery, and completed reading after reload. Suggestion tests compare returned values rather than cached-array identity.
- **Prove It Works:** `npm run test:all` runs the unit tests, generated-PDF browser tests and the real CFA flow, including the new recovery cases. The development dependency and lockfile make Playwright resolution reproducible.

The legacy practice array remains readable and unchanged; new answers and reviews use separate keys. Index revisions rebuild from the saved PDF while retaining passage IDs and reading progress. Ambiguous page boundaries keep PDF navigation available without claiming a section owner. Browser tests use separate profiles from the learner's normal browser.

The concurrent-write design uses one storage key per answer and scans those keys when reading practice history. It does not compact old events. This trades a small storage overhead for preserving independently submitted answers without a lock or an asynchronous UI write path.

## Using the import

The local skills are available in this workspace. The optimization uses their workflows with Codex's available tools and agents, including separate module ownership and independent reviews. Those reviews use the available provider; they are not a cross-vendor audit. Cursor-specific model names, external integrations and slash-command wiring still depend on the host; importing skill files is not a Cursor runtime installation.

To reproduce the import in a fresh checkout, use Codex's `skill-installer/scripts/install-skill-from-github.py` helper. In PowerShell, point `$installer` to that installed helper:

```powershell
$source = Get-Content -Raw docs/third-party/pstack/source.json | ConvertFrom-Json
python $installer --repo $source.repository --ref $source.revision --path $source.paths --dest .agents/skills --method download
```

The installer refuses to overwrite existing skill directories. Keep the pinned source record when reproducing this setup; review a new upstream revision before updating it.
