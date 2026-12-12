# Requirements tracking

| File | What it is |
|------|-----------|
| [`REQUIREMENTS.md`](REQUIREMENTS.md) | The register: every requirement with a stable ID, spec section, phase, status and how it is verified. Edit this by hand. |
| [`TRACE.md`](TRACE.md) | Generated traceability matrix: for each ID, the source files and tests that reference it. Regenerate with `node tools/trace.mjs`. |

## IDs

- `R1`…`R9`, `R8b` — the user's original requirements (spec §2)
- `G1`…`G5` — goals (§1.1), `US1`…`US8` — user stories (§4)
- `AC-x.y` — acceptance criteria (§7–§10), `AC-8.4.1/2` — WaveDrom import criteria
- `F-…` — spec features that have no AC number (VCD, groups, annotations …)
- `NFR-n` — non-functional requirements (file://, performance, limits, accessibility …)
- `OQ-n` — open questions; the defaults applied are in `docs/DECISIONS.md`

## Workflow

1. A new or changed requirement gets a row in `REQUIREMENTS.md` (new IDs are never reused).
2. Cite the ID in the code comment and in the **test name** that verifies it, e.g. `test('… (AC-4.3)', …)`.
3. Run `node tools/trace.mjs --check` (also `npm run trace`). It fails when a spec ID has no row, or a row marked *Done* with automated verification has no test that cites it.
4. Mention IDs in commit messages and PRs, e.g. "Implements §7.4 AC-4.1 to AC-4.5".
