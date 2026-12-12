# TimingPad — requirement register

Single source of truth for **what is required and where it stands**. Every
row has a stable ID. `tools/trace.mjs` reads this file, the spec
(`docs/SPEC.md`), the source and the tests, and writes the traceability
matrix [`TRACE.md`](TRACE.md). Run `node tools/trace.mjs --check` in CI: it
fails if a spec ID is missing here or a *Done* item has no test and is not
marked *manual*.

**Status:** `Done` · `Partial` (works, with a noted gap) · `Open` · `Deferred` (spec says later/optional).
**Verified by:** `unit` (node --test), `e2e` (test/e2e/smoke.html in headless Chromium), `golden` (golden files), `perf` (tools/perf.sh), `manual` (docs/TESTING.md).

ID prefixes: `R` user requirements (§2) · `G` goals (§1.1) · `US` user stories (§4) ·
`AC` acceptance criteria (§7–§10) · `F` spec features without AC numbers · `NFR` non-functional ·
`OQ` open questions (§17, answered in `docs/DECISIONS.md`).

## User requirements (§2)

| ID | Requirement | Spec | Phase | Status | Verified by | Notes |
|----|-------------|------|-------|--------|-------------|-------|
| R1 | Light GUI, an HTML page | §3, §6 | 1 | Done | e2e | `index.html`, runs from `file://` |
| R2 | Start time, end time, time step | §5.2, §7.1 | 1 | Done | unit, e2e | time bar |
| R3 | Signals with name, width, color, etc. | §5.3, §7.2 | 1 | Done | unit, e2e | |
| R4 | Easy periodic signals (frequency, initial value) | §5.4, §7.3 | 1 | Done | unit, e2e | clock / counter / pattern generators |
| R5 | Edit values at each time step | §7.4 | 1 | Done | unit, e2e | |
| R6 | Selectable per-signal properties (snap to edges …) | §5.6, §7.5 | 2 | Done | unit, e2e | data-driven registry |
| R7 | Gaps in the time axis | §5.7, §7.6 | 1 | Done | unit, e2e, golden | with skipped-time span |
| R8 | Export VCD, WaveDrom JSON, PNG, JPG, PDF, SVG | §8–§10 | 1–2 | Done | unit, e2e, golden | PDF = vendored jsPDF + svg2pdf.js |
| R8b | Import WaveDrom JSON | §8.4 | 2 | Done | unit, e2e | relaxed syntax parser, no eval |
| R9 | Some analog signal support | §5.5, §7.7 | 3 | Done | unit, e2e | points, interpolation, generators |
| R10 | Analog signal from an equation of time (added 2026-11-29) | §5.5.1 | 3 | Done | unit, e2e | safe parser, no eval |
| R11 | Import analog signal from a t vs value CSV (added 2026-11-29) | §8.5 | 3 | Done | unit, e2e | |

## Goals (§1.1)

| ID | Goal | Spec | Phase | Status | Verified by | Notes |
|----|------|------|-------|--------|-------------|-------|
| G1 | Open index.html and draw in seconds, no install | §1.1 | 1 | Done | e2e | starter document with clk/valid/data |
| G2 | Fast mouse + keyboard editing, one-dialog clocks | §1.1 | 1 | Done | e2e | |
| G3 | Clean SVG output with good defaults | §1.1 | 1 | Done | golden | |
| G4 | Interoperate: WaveDrom import/export, VCD export | §1.1 | 2 | Done | unit, golden | |
| G5 | Plain, diff-friendly JSON model | §1.1 | 1 | Done | unit | `project.serialize` keeps value lists on one line |

## User stories (§4)

| ID | Story | Spec | Phase | Status | Verified by | Notes |
|----|-------|------|-------|--------|-------------|-------|
| US1 | 100 MHz clock + valid + 32-bit bus, paint, paste PNG | §4 | 1 | Done | e2e, manual | PNG copy needs clipboard permission in the browser |
| US2 | Export WaveDrom JSON for docs | §4 | 1 | Done | golden, manual | |
| US3 | Setup/hold windows and labeled arrows for teaching | §4 | 3 | Done | unit, manual | |
| US4 | Export VCD stimulus, open in GTKWave | §4 | 2 | Done | unit, manual | read-back parser in tests; GTKWave check is manual |
| US5 | Import a WaveDrom snippet, change, re-export | §4 | 2 | Done | unit, e2e | |
| US6 | Save `.timingpad.json`, commit, reload losslessly | §4 | 1 | Done | unit | unknown fields kept |
| US7 | Cut idle stretches with gaps | §4 | 1 | Done | e2e, golden | |
| US8 | Analog ramp/sine next to digital control | §4 | 3 | Done | unit, manual | `examples/dac.timingpad.json` |

## Acceptance criteria (§7–§10)

| ID | Criterion (short) | Spec | Phase | Status | Verified by | Notes |
|----|-------------------|------|-------|--------|-------------|-------|
| AC-1.1 | Time bar start/end/step/unit, apply on Enter/blur, undoable | §7.1 | 1 | Done | e2e | |
| AC-1.2 | Invalid input refused inline, last valid value restored | §7.1 | 1 | Done | unit, e2e | |
| AC-1.3 | Ruler ticks each step, labels at 1/2/5×10ⁿ without overlap | §7.1 | 1 | Done | unit | |
| AC-1.4 | Longer range holds last value; shorter cuts with notice + undo | §7.1 | 1 | Done | unit | |
| AC-1.5 | Step change: keep ticks or keep physical times | §7.1 | 2 | Done | unit | choice dialog when content exists |
| AC-2.1 | +Signal dialog (name, kind, width, radix, color, initial) | §7.2 | 1 | Done | e2e | inserted under the selection |
| AC-2.2 | `addr[31:0]` fills width 32 | §7.2 | 1 | Done | unit, e2e | also on rename |
| AC-2.3 | Reorder (drag, Alt+↑/↓), duplicate (Ctrl+D), delete with undo | §7.2 | 1 | Done | unit, manual | drag-reorder is manual-tested |
| AC-2.4 | Width change keeps values; too-wide values red + warning | §7.2 | 1 | Done | unit | |
| AC-2.5 | Multi-select (Shift/Ctrl) to change color/props/delete | §7.2 | 1 | Done | manual | |
| AC-3.1 | +Clock dialog: freq/period, duty, initial, phase, start/stop, preview | §7.3 | 1 | Done | e2e | |
| AC-3.2 | 100 MHz at 5 ns step = 1 tick high, 1 tick low | §7.3 | 1 | Done | unit, e2e | |
| AC-3.3 | Non-integer half-periods: fit step (GCD) or round | §7.3 | 1 | Done | unit | |
| AC-3.4 | Editing a generator updates the waveform at once | §7.3 | 1 | Done | manual | values are derived, never stored |
| AC-3.5 | Painting a clock asks "Detach clock to edit by hand?" | §7.3 | 1 | Done | e2e | |
| AC-3.6 | Several clocks coexist; notice when they don't fit | §7.3 | 1 | Done | unit | |
| AC-4.1 | Click flips one tick; drag paints the first value | §7.4 | 1 | Done | unit, e2e | |
| AC-4.2 | Keys 0/1/x/z/h/l set hovered tick or selection | §7.4 | 1 | Done | e2e | |
| AC-4.3 | Bus inline editor; to next change; `!` re-assert; Tab next | §7.4 | 1 | Done | unit, e2e | |
| AC-4.4 | Values checked by radix/width; text becomes label | §7.4 | 1 | Done | unit, e2e | |
| AC-4.5 | Drag a transition, clamped by neighbours | §7.4 | 1 | Done | unit, e2e | |
| AC-4.6 | Select tool: copy/cut/paste, delete, invert, shift, insert/delete ticks | §7.4 | 1 | Done | unit, e2e | |
| AC-4.7 | Editing obeys snap and locked | §7.4 | 1 | Done | e2e | |
| AC-4.8 | Every edit (a whole drag) is one undo step | §7.4 | 1 | Done | e2e | |
| AC-5.1 | Panel shows registry properties grouped Edit/Display/Analysis | §7.5 | 2 | Done | unit, manual | |
| AC-5.2 | posedge snap with ghost marker; Alt disables | §7.5 | 2 | Done | unit, e2e | |
| AC-5.3 | negedge/bothedges; no edges → grid + notice | §7.5 | 2 | Done | unit | |
| AC-5.4 | `delay` draws transitions later; status shows stored tick + delayed time | §7.5 | 2 | Done | manual | |
| AC-5.5 | setupHold windows; violations outlined red and counted | §7.5 | 2–3 | Done | unit | |
| AC-5.6 | New registry property appears in panel and is saved, no other change | §7.5 | 2 | Done | unit | |
| AC-6.1 | +Gap / `G` adds a gap; duplicates refused | §7.6 | 1 | Done | unit, e2e | |
| AC-6.2 | Gap drawn `//` across rows and ruler, takes gapWidth px | §7.6 | 1 | Done | unit, golden | |
| AC-6.3 | Gap label/span in panel; ruler includes skipped time | §7.6 | 1 | Done | unit, golden | |
| AC-6.4 | Gaps move with inserted/deleted ticks | §7.6 | 1 | Done | unit, e2e | |
| AC-6.5 | Gaps in SVG/PNG/JPG/PDF, WaveDrom bar slot, VCD time jump | §7.6 | 1–2 | Done | unit, golden | |
| AC-7.1 | Analog signal with min, max, unit, interpolation | §7.7 | 3 | Done | e2e | |
| AC-7.2 | Click adds point (Alt = ¼ tick); drag moves; Delete removes | §7.7 | 3 | Done | e2e | |
| AC-7.3 | Sine, triangle, ramp, square generators in +Clock → Analog | §7.7 | 3 | Done | unit | |
| AC-7.4 | step/linear/smooth look right; out-of-band clipped and flagged | §7.7 | 3 | Done | unit | |
| AC-7.5 | Equation f(t) in +Clock → Analog with preview; bad input shows column | §7.7 | 3 | Done | unit, e2e | |
| AC-7.6 | Equation editable in panel, updates at once; shape switch; exports; detach | §7.7 | 3 | Done | unit, e2e | |
| AC-7.7 | Import → Analog CSV (also drop / Load CSV…): columns, unit, target, extend, fit, preview | §7.7 | 3 | Done | e2e | |
| AC-7.8 | CSV times through start/step/gaps; out-of-range counted; decimation keeps peaks | §7.7 | 3 | Done | unit | |
| AC-8.1 | Save `<title>.timingpad.json` (download / File System Access) | §7.8 | 1 | Done | manual | |
| AC-8.2 | Open checks, migrates, clear errors | §7.8 | 1 | Done | unit | |
| AC-8.3 | Autosave to localStorage, restore notice with Discard | §7.8 | 1 | Done | manual | |
| AC-8.4 | Drag-and-drop .json opens TimingPad or WaveDrom by content | §7.8 | 1 | Done | unit, e2e | |
| AC-9.1 | Undo/redo for every document change; view not included | §7.9 | 1 | Done | unit, e2e | |
| AC-9.2 | ≥ 200 history steps (JSON snapshots) | §7.9 | 1 | Done | unit | limit 300 |
| AC-8.4.1 | WaveDrom export → import round trip is tick-exact | §8.4 | 2 | Done | unit | 26 documents incl. random ones |
| AC-8.4.2 | ≥ 10 WaveDrom tutorial snippets import without errors | §8.4 | 2 | Done | unit | 11 fixtures |
| AC-10.1 | Exported SVG/PNG of §5.11 look like the screen without overlays | §10.3 | 1 | Partial | golden, manual | golden SVG + same renderer; no pixel-diff screenshot test yet |
| AC-10.2 | 2× PNG of 100 × 500 diagram in < 3 s | §10.3 | 1 | Done | e2e, perf | 0.96 s measured |
| AC-10.3 | PDF text is selectable (vector) with jsPDF | §10.3 | 2 | Done | e2e | |

## Features without AC numbers

| ID | Feature | Spec | Phase | Status | Verified by | Notes |
|----|---------|------|-------|--------|-------------|-------|
| F-SCHEMA | JSON Schema file + hand-written checker, unknown fields kept | §5.10 | 1 | Done | unit | embedded copy checked against the file |
| F-PROPS | v1 property list (snap, snapRef, delay, edgeStyle, edgeArrows, activeLow, setupHold, height, hidden, locked, showValues, valueFormat, glitchMark) | §5.6 | 2 | Done | unit | |
| F-GEN2 | Counter and pattern generators | §5.4 | 2 | Done | unit | |
| F-GROUPS | Groups: bracket, collapse, WaveDrom nesting, VCD scopes | §5.8 | 2 | Done | unit | one level |
| F-ANN | Annotations: node, arrow (auto Δt), marker, text, region | §5.9 | 3 | Done | unit, manual | |
| F-WDX | WaveDrom export details (compact clocks, options, summary) | §8.1–§8.3 | 1 | Done | unit, golden | |
| F-VCD | VCD export: timescale, ids, enum/labels, analog, gaps, delays | §9 | 2 | Done | unit, golden | |
| F-IMG | SVG/PNG/JPG/PDF formats, clipboard copy | §10.2 | 1–2 | Done | e2e | |
| F-EXPDLG | Export dialog options (range, scale, background, include, theme) | §10.1 | 1 | Done | manual | |
| F-MEAS | Measure tool: Δt between two edges | §13 | 3 | Done | manual | |
| F-THEME | Dark theme; export light by default or as shown | §6, §13 | 3 | Done | manual | |
| F-BUNDLE | Optional single-file build `dist/timingpad.html` | §3.1 | 2 | Done | manual | `node tools/bundle.mjs` |
| F-EXAMPLES | Examples: handshake, SPI, I2C start, DDR burst, DAC, RC step CSV | §12.1 | 1 | Done | unit | all load, validate, export |
| F-TEXT | Diagram text size (view.fontScale): toolbar A−/A+, Alt+=/−, View panel; rows grow; used in exports (added 2026-11-29) | §5.2, §6 | 3 | Done | e2e | |
| F-UISIZE | Interface size 90–150 % for toolbar, panels and dialogs; browser preference (added 2026-11-29) | §6 | 3 | Done | e2e | CSS zoom on the chrome only, so canvas hit-testing is unaffected |
| F-AEXPR | Expression engine: operators, functions, wave helpers, safe (no eval) | §5.5.1 | 3 | Done | unit | `src/core/expr.js` |
| F-ACSV | CSV parsing: delimiters, headers/units, comments, decimal comma, ngspice wrdata | §8.5 | 3 | Done | unit | `src/io/csv-import.js` |

## Non-functional requirements

| ID | Requirement | Spec | Phase | Status | Verified by | Notes |
|----|-------------|------|-------|--------|-------------|-------|
| NFR-1 | Works from `file://` in Chrome, Edge, Firefox, Safari (classic scripts) | §3.1 | 0 | Partial | e2e, manual | automated in Chromium only; other browsers manual |
| NFR-2 | No runtime deps except vendored jsPDF + svg2pdf.js | §3.3 | 0 | Done | manual | see vendor/README.md |
| NFR-3 | Render 100 signals × 2000 ticks < 100 ms | §3.4 | 1 | Done | perf | 78 ms median measured; culling above 200k cells |
| NFR-4 | Hard limits 500 signals / 100 000 ticks with friendly message | §3.4 | 1 | Done | unit | |
| NFR-5 | Toasts, inline errors, never alert(); import/export summaries; failed actions leave the doc unchanged | §11 | 1 | Done | unit, manual | |
| NFR-6 | Accessibility: labeled buttons, shortcuts, visible focus, x/z not by color only | §6 | 1 | Done | manual | |
| NFR-7 | Pure DOM-free core/io/props/layout modules loadable in Node | §12.2 | 0 | Done | unit | test/load.js |
| NFR-8 | All edits via store.apply; renderer is pure | §12.3 | 0 | Done | unit | |
| NFR-9 | UI strings in one file (i18n prep) | §14 | 1 | Partial | manual | main messages in src/ui/strings.js; some labels still inline |

## Open questions (§17)

| ID | Question | Spec | Phase | Status | Verified by | Notes |
|----|----------|------|-------|--------|-------------|-------|
| OQ-1 | More per-signal properties | §5.6 | – | Open | manual | registry ready; v1 list shipped |
| OQ-2 | WaveDrom `phase` sign convention | §8.2 | – | Open | manual | default applied: clocks with phase ≠ 0 export per tick |
| OQ-3 | Map `delay` to WaveDrom `phase`? | §8.2 | – | Open | manual | default applied: dropped with a note |
| OQ-4 | License | §12.1 | – | Open | manual | default applied: MIT |
| OQ-5 | Default step from first clock? | §17 | – | Open | manual | default applied: 5 ns × 40 ticks |
| OQ-6 | Single-file build in v1? | §3.1 | – | Open | manual | bundle script included, not required |
