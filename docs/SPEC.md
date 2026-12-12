# TimingPad — Tool Specification

**Version:** 1.1 (2026-11-29) — adds R10 analog equations (§5.5.1, AC-7.5/7.6) and R11 analog CSV import (§8.5, AC-7.7/7.8).
**Audience:** a coding agent (Claude Code) and the human maintainer.
**Status:** approved requirements and proposed design. Items tagged **[ASSUMPTION]** are decisions made on the author's behalf. Items tagged **[OPEN]** need the maintainer's answer, but each one has a default so work can go on.

---

## 0. How to use this spec (instructions for the coding agent)

1. Read the whole spec before you write code. Build in the phase order in §13. Do not start a phase until the one before it passes its acceptance criteria (AC) and tests.
2. Section numbers are stable. Mention them in commit messages and PRs (for example "Implements §7.4 AC-4.1 to AC-4.5").
3. Do not add runtime dependencies beyond the ones allowed in §3.3.
4. Where the spec is silent, choose the simplest behavior that fits the goals in §1, and write it down in `docs/DECISIONS.md`.
5. Keep this file in the repo as `docs/SPEC.md`. When behavior changes on purpose, update the spec in the same PR.
6. Requirement IDs: `R1` to `R8` are the user's original requirements (§2). `AC-x.y` are acceptance criteria.

---

## 1. Product summary

TimingPad is a light, interactive timing diagram editor that runs as a single HTML page in the browser. It is for quickly drawing digital waveforms (clocks, single bits, buses), with basic analog traces, then exporting them as WaveDrom JSON, VCD, SVG, PNG, JPG or PDF.

**Main uses:** discussing protocols, designing interface timing, documentation, teaching, quick analysis and brainstorming.

### 1.1 Goals

- G1. Open `index.html` and start drawing in seconds. No install, no server, no account.
- G2. Fast editing with the mouse and keyboard: click or drag to paint values, generate clocks in one dialog.
- G3. Output that is good enough for documents and slides: clean SVG with good defaults.
- G4. Interoperate with standard formats: WaveDrom JSON (import and export) and VCD (export).
- G5. A plain JSON document model that is easy to diff and keep in git.

### 1.2 Non-goals

- NG1. Not a simulator. There is no HDL parsing and no logic evaluation (except the optional derived signals in §14).
- NG2. Not a full waveform viewer for large simulation dumps. VCD **import** is a later, optional item, limited to small files.
- NG3. No multi-user real-time collaboration and no backend.
- NG4. Not a precise analog/SPICE plotting tool. Analog support is for drawing and illustration.
- NG5. No mobile-first UI. Desktop browsers come first. Tablets should be usable but are not optimized.

---

## 2. User requirements (traceability)

| ID | Requirement (user) | Where |
|----|--------------------|-------|
| R1 | Light GUI, preferably an HTML page | §3, §6 |
| R2 | Set start time, end time and time step | §5.2, §7.1 |
| R3 | Add signals with name, width, color, etc. | §5.3, §7.2 |
| R4 | Periodic signals easy to make (frequency, initial value) | §5.4, §7.3 |
| R5 | Edit signal values at each time step | §7.4 |
| R6 | Selectable per-signal properties, such as snap to posedge/negedge (to be brainstormed) | §5.6, §7.5 |
| R7 | Add gaps (breaks) in the time axis | §5.7, §7.6 |
| R8 | Export VCD and WaveDrom JSON, plus PNG, JPG, PDF (and SVG) | §8, §9, §10 |
| R8b | Import WaveDrom JSON | §8.4 |
| R9 | Some analog signal support | §5.5, §7.7 |
| R10 | Analog signals defined by an equation with time as the variable | §5.5.1, §7.7 |
| R11 | Import analog signals from a time vs value CSV | §8.5, §7.7 |

---

## 3. Platform and technical constraints

### 3.1 Delivery

- The app is `index.html` plus files under `src/` and `vendor/`. It must work when opened straight from disk (`file://`) in current Chrome, Edge, Firefox and Safari (latest two major versions).
- **[ASSUMPTION]** Because ES modules do not load over `file://` in Chrome, source files are **classic scripts** loaded in order by `<script src>` tags. Each file adds to one global namespace `window.TP` (see §12.2). This also lets Node load the pure logic modules for tests.
- A one-file build is optional: `tools/bundle.mjs` (Node, no dependencies) inlines all CSS and JS into `dist/timingpad.html`. The app must not need this build to run.

### 3.2 Stack

- Vanilla JavaScript (ES2020), HTML and CSS. No framework.
- Rendering: **SVG** built with DOM APIs. One SVG element holds the whole diagram, so the screen and the exports look the same.
- State: one JSON document (§5) plus a separate UI state object (selection, zoom, tool) that is not saved in the document.

### 3.3 Allowed dependencies

- Runtime: none needed for the MVP. For PDF export (Phase 2), vendoring **jsPDF** and **svg2pdf.js** into `vendor/` (pinned versions, license files kept) is allowed. Everything else must be written in the project.
- Dev only: Node 20+ for the built-in test runner (`node --test`). Optionally Playwright for UI smoke tests, and `wavedrom` (npm) to check exported JSON in tests.

### 3.4 Performance targets

- Render 100 signals × 2,000 ticks in under 100 ms on a mid-range laptop. A full re-render on each edit is acceptable up to this size. Beyond it, render only what is visible.
- Hard limits (checked on load and edit, with a friendly message): 500 signals, 100,000 ticks.

---

## 4. User stories

- US1. As an engineer in a design meeting, I create a 100 MHz clock, a valid bit and a 32-bit data bus, paint a handshake in under 2 minutes, and paste a PNG into the chat.
- US2. As a documentation writer, I export WaveDrom JSON and paste it into my Markdown/Sphinx docs, where it renders with WaveDrom.
- US3. As a teacher, I show setup and hold windows around a clock edge, and the arrows with labels make the timing clear.
- US4. As a verification engineer, I export a VCD of the intended stimulus and open it in GTKWave next to a simulation dump.
- US5. As a protocol designer, I import a WaveDrom snippet from a spec, change it, and export it again.
- US6. As a user, I save my work as a `.timingpad.json` file, commit it to git, and load it later with nothing lost.
- US7. As a user, I cut out long idle stretches with a gap so the interesting parts fit on one page.
- US8. As a user, I draw a simple analog ramp or sine next to digital control signals (for example a DAC output with its enable).

---

## 5. Data model

### 5.1 Principles

- Time is stored as **integer tick indices**. Tick `i` is at physical time `start + i × step`. This avoids floating point drift and maps one to one to WaveDrom slots.
- Digital values are stored **sparsely** as a sorted list of changes `[tick, value]`. The value holds until the next change. This keeps files small and edits cheap.
- The document is plain JSON with a `format` and `version` field so it can be migrated later.
- IDs are short, stable strings (for example `s1`, `s2`, `g1`), unique within the document.

### 5.2 Top-level document

```json
{
  "format": "timingpad",
  "version": 1,
  "meta": {
    "title": "AXI-Lite write",
    "description": "",
    "created": "2026-11-29T10:00:00Z",
    "modified": "2026-11-29T10:05:00Z"
  },
  "time": {
    "unit": "ns",
    "start": 0,
    "step": 5,
    "ticks": 40
  },
  "signals": [ /* Signal objects, §5.3, in display order */ ],
  "groups":  [ /* Group objects, §5.8 */ ],
  "gaps":    [ /* Gap objects, §5.7 */ ],
  "annotations": [ /* Annotation objects, §5.9 */ ],
  "view": {
    "tickWidth": 24,
    "rowHeight": 28,
    "showGrid": true,
    "showTimeAxis": true,
    "theme": "light",
    "fontScale": 1
  }
}
```

`view.fontScale` (0.5–3, default 1) scales all diagram text (names, values, ruler, annotations) on screen and in exports; when it is above 1, rows and the ruler grow by the same factor so the text fits.

Rules for `time`:

- `unit` is one of `fs`, `ps`, `ns`, `us`, `ms`, `s`.
- `start` and `step` are numbers in `unit`. `step` must be > 0. `start` may be negative.
- `ticks` is an integer ≥ 1 and is the number of time steps shown.
- End time is derived: `end = start + ticks × step`. The UI lets the user type start, end and step (R2). It computes `ticks = round((end − start) / step)`. If `(end − start)` is not a whole multiple of `step`, it rounds `end` up to the next whole step and shows a notice.
- Changing `step` later keeps tick indices as they are. Physical times scale, waveforms do not move. A second option "keep physical times" resamples instead (Phase 2, see AC-1.5).

### 5.3 Signal

```json
{
  "id": "s2",
  "name": "data",
  "kind": "bus",
  "width": 32,
  "color": "#2a6fdb",
  "radix": "hex",
  "group": null,
  "props": { /* §5.6 */ },
  "gen": null,
  "values": [[0, "x"], [4, "DEAD_BEEF"], [8, "x"]],
  "labels": {},
  "enum": null
}
```

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Unique. |
| `name` | string | Shown at the left. Any text. For VCD export it is sanitized (§9.3). A bus may show its width as `data[31:0]` (display option). |
| `kind` | `"bit"` \| `"bus"` \| `"clock"` \| `"analog"` \| `"spacer"` | `clock` is a `bit` whose values come from `gen` (§5.4). `spacer` is an empty row with an optional label. |
| `width` | integer ≥ 1 | 1 for `bit` and `clock`. 2 to 4096 for `bus`. Ignored for `analog`. |
| `color` | CSS hex color | Color of the line or bus fill. A default palette gives new signals distinct colors. |
| `radix` | `"bin"` \| `"oct"` \| `"dec"` \| `"hex"` \| `"sdec"` \| `"ascii"` \| `"label"` | How bus values are shown and parsed. |
| `values` | array of `[tick, value]` | Sorted by tick, unique ticks, first entry at tick 0. Value types are listed below. |
| `labels` | object `{tick: string}` | Optional text drawn on a bus segment instead of the value (for example `"ADDR"`). |
| `enum` | object or null | Optional map from label to number, such as `{"IDLE":0,"BUSY":1}`. It lets label values export to VCD as numbers. |
| `gen` | object or null | Periodic generator settings (§5.4). |
| `props` | object | Per-signal properties (§5.6). |
| `group` | string or null | Group id (§5.8). |

**Value types:**

- `bit` and `clock`: `"0"`, `"1"`, `"x"` (unknown), `"z"` (high impedance). Optional extras for drawing: `"h"` and `"l"` (weak high and low, drawn dashed), `"u"` and `"d"` (pull up and down, drawn as slow edges). These export to VCD as `1`/`0`.
- `bus`: a string. It is a number in the signal's radix (for example `"1F"` for hex; `0x`, `0b` and `_` are accepted when typed), or `"x"`, `"z"`, or any label text (for example `"ADDR"`, `"D0"`). Labels are kept as written.
- `analog`: see §5.5.
- Re-asserting the same bus value (a new transaction with the same data) is written as an entry with the same value plus `"!"` at the start, for example `[6, "!A5"]`. It draws a transition at that tick. The `!` is only a marker and is not part of the value.

**Normalization** (done by `model.normalize()` after every edit): sort entries, merge entries with the same tick (the last one wins), drop entries equal to the previous value (unless marked with `!`), drop entries at tick ≥ `ticks`, and make sure there is an entry at tick 0 (default `"x"` for buses, `"0"` for bits).

### 5.4 Periodic generator (`gen`, R4)

```json
{
  "type": "clock",
  "period": 10,
  "periodUnit": "ns",
  "duty": 0.5,
  "initial": "0",
  "phase": 0,
  "startTick": 0,
  "stopTick": null,
  "idle": "0"
}
```

- The user enters **either** a frequency (`Hz`, `kHz`, `MHz`, `GHz`) **or** a period (time units). The model always stores the period. The UI converts: `period = 1 / frequency`.
- `duty` is the fraction of the period spent at the non-initial value (0 < duty < 1, default 0.5).
- `initial` is the value at the start of each period. For `initial: "0"`, the clock is 0 for `(1 − duty) × period`, then 1 for `duty × period`. For `initial: "1"` it is the opposite.
- `phase` shifts the waveform right by this many time units (it may be negative).
- `startTick` and `stopTick` limit the generator. Outside that range the signal holds `idle`. This makes gated clocks easy.
- The generator is expanded into `values` by `gen.expand(signal, time)`. Expanded values are not stored (they are derived), so changing `time` or `gen` updates the clock right away.
- **Grid fit:** each high and low phase must be a whole number of ticks. If not, the dialog shows "Half-period is 2.5 ticks". It offers: (a) change the global step to the largest step that fits all clocks (the GCD), or (b) round to the nearest whole ticks and warn. **[ASSUMPTION]** Sub-tick edges are not supported in v1.
- **Converting to editable:** the user may "Detach" a clock. Then `gen` becomes `null`, `kind` becomes `bit`, and the expanded values are written to `values` so they can be edited by hand.
- Other generator types (Phase 2): `"counter"` (a bus that counts up from `initial` by `stepValue` every N ticks or every chosen clock edge), `"pattern"` (repeat a short list of values, for example `["0","1","1","0"]`), and for analog `"sine"`, `"triangle"`, `"square"` and `"ramp"` (§5.5).

### 5.5 Analog signal (R9)

```json
{
  "id": "s7",
  "name": "vout",
  "kind": "analog",
  "color": "#c0392b",
  "analog": {
    "min": 0.0,
    "max": 3.3,
    "unit": "V",
    "interp": "linear",
    "rowScale": 3
  },
  "values": [[0, 0.0], [10, 3.3], [20, 3.3], [30, 0.0]],
  "gen": null
}
```

- `values` holds `[tick, number]` points. Ticks may be fractions here (for example `12.5`), so curves can be smooth.
- `interp`: `"linear"` (straight lines between points), `"step"` (hold until the next point), or `"smooth"` (a monotone cubic curve).
- `rowScale`: the row is this many times as tall as a digital row (default 3).
- `min` and `max` set the vertical range. The axis labels show `min` and `max` with the unit.
- Analog generators: `{"type":"sine","amplitude":1.65,"offset":1.65,"period":40,"periodUnit":"ns","phaseDeg":0,"samplesPerTick":4}`. Like clocks, generated analog values are derived and can be detached into points.

#### 5.5.1 Equation generator (R10)

```json
{ "type": "expr", "expr": "t < 50 ? 0 : 3.3*(1 - exp(-(t-50)/20))", "tUnit": "ns", "samplesPerTick": 4 }
```

- `expr` is a math expression. Variables: `t` = physical time of the sample in `tUnit` (it includes `start` and the skipped time of gaps, the same time the ruler shows), and `tick` = the fractional tick index. Constants `pi`, `e`, `tau`.
- Operators: `+ - * / % ^` (`**` too, right associative), comparisons, `&&`, `||`, `!`, `cond ? a : b`, implicit multiplication (`2pi`, `3t`).
- Functions: sin cos tan asin acos atan atan2 sinh cosh tanh exp ln log log10 log2 sqrt abs sign floor ceil round frac min max pow mod clamp, and wave helpers `step(x)`/`u(x)`, `pulse(x, start, width)`, `sq(x[, duty])`, `tri(x)`, `saw(x)` (period 1, range −1…1).
- The expression is parsed by a small hand-written parser (`src/core/expr.js`) into closures. **Never `eval` or `Function`.** Errors name the column.
- Sampled every `1/samplesPerTick` tick from 0 to `ticks`. Non-finite results (division by zero …) are skipped.

### 5.6 Per-signal properties (`props`, R6)

Properties are **data-driven**. A registry (`src/props/registry.js`) lists each property's key, type, default, UI control, and the hooks it uses (edit, render, export). New properties are added by adding a registry entry. No other code needs to change except the hook bodies.

**v1 property list** (Phase 2 unless marked MVP):

| Key | Type / values | Default | Effect |
|-----|---------------|---------|--------|
| `snap` | `"grid"` \| `"posedge"` \| `"negedge"` \| `"bothedges"` \| `"none"` | `"grid"` | **Edit-time snapping.** With an edge setting, value changes made by the user snap to the nearest matching edge of `snapRef`. *(MVP: `grid` only. Edge modes in Phase 2.)* |
| `snapRef` | signal id | first clock | The reference clock for edge snapping and delays. |
| `delay` | number (ticks, may be fractional, ≥ 0) | 0 | **Clock-to-output delay (tCO).** Transitions are drawn shifted right by this amount after the snapped edge. This is for drawing only. Stored values stay on whole ticks. In VCD export it is applied to the times (rounded to the timescale). |
| `edgeStyle` | `"sharp"` \| `"slope"` | `"slope"` for buses, `"sharp"` for bits | How transitions are drawn. A slope uses `slopeWidth` (px, default 4). |
| `edgeArrows` | `"none"` \| `"posedge"` \| `"negedge"` \| `"both"` | `"none"` | Draws small arrows on clock edges (like WaveDrom `P`/`N`). |
| `activeLow` | boolean | false | Draws a bar over the name (or adds a `#`/`_n` suffix in export, as set in options). Does not change values. |
| `setupHold` | `{ "setup": number, "hold": number, "edges": "posedge" \| "negedge" }` or null | null | Draws shaded setup and hold windows around each matching edge of `snapRef`, sized in ticks. Phase 3 can add **violation checks**: a transition inside a window is outlined in red. |
| `height` | number (row multiple) | 1 | Row height. |
| `hidden` | boolean | false | Hides the row on screen and in exports (but keeps it in JSON). |
| `locked` | boolean | false | Prevents edits. |
| `showValues` | boolean | true | For buses, shows value text inside segments. |
| `valueFormat` | string or null | null | Optional display template, for example `"0x{v}"` or `"D{n}"` (n = segment number). |
| `glitchMark` | boolean | false | Marks zero-width or one-tick pulses with a small warning sign (analysis aid). |

**[OPEN] OQ-1.** The user wants to brainstorm more properties. Candidates to discuss: clock jitter and skew bands drawn as fuzzy edges, "launch/capture" pairing between two signals, a "derived from" expression (§14), metastability shading after async edges, per-signal time offset (for crossing clock domains), and "don't care" hatching. Build the registry so these can be added without refactoring.

### 5.7 Gaps (R7)

```json
{ "id": "g1", "tick": 20, "span": 0, "label": "~1 ms" }
```

- A gap is a **visual break** drawn across all signals at the boundary before tick `tick`: two slanted parallel lines (`//`) through every row and through the time axis, with the optional label above.
- `span` (integer ≥ 0) is how many ticks of real time the gap stands for **beyond** the shown ticks. With `span: 0`, the gap is only a visual marker and time is continuous. With `span > 0`, the time axis labels after the gap jump forward by `span × step`. VCD export adds `span × step` to all times after the gap (§9.4).
- On screen, a gap takes a fixed width (`view.gapWidth`, default 16 px) and does not use a tick.
- Signal values continue across the gap (the value just before is the value just after, unless the values say otherwise).
- At most one gap per tick boundary. Gaps cannot be at tick 0 or at the end.

### 5.8 Groups (Phase 2)

```json
{ "id": "grp1", "name": "AXI write address", "collapsed": false, "color": null }
```

Signals point to their group with `signal.group`. Groups are drawn as a labeled bracket on the left and map to WaveDrom nested arrays (§8.2). One level of nesting is enough for v1 **[ASSUMPTION]**.

### 5.9 Annotations (Phase 3)

```json
[
  { "id": "a1", "type": "node", "signal": "s1", "tick": 4, "name": "a" },
  { "id": "a2", "type": "node", "signal": "s3", "tick": 6, "name": "b" },
  { "id": "a3", "type": "arrow", "from": "a", "to": "b", "style": "spline", "label": "tPD" },
  { "id": "a4", "type": "marker", "tick": 10, "label": "T1", "color": "#888" },
  { "id": "a5", "type": "text", "tick": 12, "signal": "s2", "text": "burst start" },
  { "id": "a6", "type": "region", "from": 14, "to": 18, "label": "wait", "color": "#ffe08a" }
]
```

- `node`: a named point on a signal at a tick (this maps to WaveDrom `node`).
- `arrow`: links two nodes. `style` is `"straight"`, `"spline"` or `"bracket"` (dimension line with arrow heads at both ends, `<->`). The label is drawn at the middle. If `label` is `"auto"`, it shows the time difference in units (for example `15 ns`).
- `marker`: a dashed vertical line through all rows at a tick, labeled at the top.
- `text`: free text at a signal and tick.
- `region`: a shaded time span across all rows.

### 5.10 JSON Schema

Write a JSON Schema (draft 2020-12) in `schema/timingpad.schema.json` that matches §5.2 to §5.9. `io/project.js` checks loaded files against it with a small hand-written checker (no Ajv at runtime). Unknown fields are kept on load and save, so files from newer versions do not lose data.

### 5.11 Full example

```json
{
  "format": "timingpad",
  "version": 1,
  "meta": { "title": "Valid/Ready handshake" },
  "time": { "unit": "ns", "start": 0, "step": 5, "ticks": 16 },
  "signals": [
    { "id": "s1", "name": "clk", "kind": "clock", "width": 1, "color": "#222222",
      "gen": { "type": "clock", "period": 10, "periodUnit": "ns", "duty": 0.5, "initial": "1", "phase": 0, "startTick": 0, "stopTick": null, "idle": "0" },
      "props": { "edgeArrows": "posedge" }, "values": [] },
    { "id": "s2", "name": "valid", "kind": "bit", "width": 1, "color": "#2a6fdb",
      "props": { "snap": "posedge", "snapRef": "s1", "delay": 0.3 },
      "values": [[0, "0"], [4, "1"], [10, "0"]] },
    { "id": "s3", "name": "ready", "kind": "bit", "width": 1, "color": "#27ae60",
      "values": [[0, "0"], [8, "1"], [10, "0"]] },
    { "id": "s4", "name": "data", "kind": "bus", "width": 8, "radix": "hex", "color": "#8e44ad",
      "values": [[0, "x"], [4, "A5"], [10, "x"]] }
  ],
  "groups": [],
  "gaps": [ { "id": "g1", "tick": 12, "span": 100, "label": "idle" } ],
  "annotations": [],
  "view": { "tickWidth": 24, "rowHeight": 28, "showGrid": true, "showTimeAxis": true, "theme": "light" }
}
```

---

## 6. UI layout

```
┌───────────────────────────────────────────────────────────────────────────┐
│ Toolbar: [New][Open][Save] | [+Signal][+Clock][+Gap] | Tool: ▸Paint ▸Select│
│          | Undo Redo | Zoom − 100% + | [Import ▾][Export ▾] | Theme | ?    │
├───────────────────────────────────────────────────────────────────────────┤
│ Time bar: start [0] end [80] step [5] unit [ns ▾]   ticks: 16             │
├──────────────┬───────────────────────────────────────────────┬────────────┤
│ Signal names │ Waveform canvas (SVG, scrolls horizontally)    │ Properties │
│ (drag to     │  time axis ruler at top                         │ panel for  │
│  reorder)    │  ┌─┐ ┌─┐ ┌─┐ ┌─┐                               │ selected   │
│ clk          │ ─┘ └─┘ └─┘ └─┘ └─                              │ signal(s)  │
│ valid        │ ────────┌───────────┐────                      │ / gap /    │
│ data[7:0]    │ XXXXXXXX⟨   A5     ⟩XXXX                      │ annotation │
├──────────────┴───────────────────────────────────────────────┴────────────┤
│ Status bar: cursor t = 35 ns (tick 7) | selection: 4 ticks = 20 ns | hint │
└───────────────────────────────────────────────────────────────────────────┘
```

- **Name column:** fixed on the left, does not scroll horizontally, same row heights as the canvas. Each row has a drag handle, the name (double-click to rename), a color swatch, and a small menu (⋮) with Duplicate, Delete, Detach generator, Move to group, Properties.
- **Canvas:** one SVG containing the grid, time axis, waveforms, gaps and annotations. It scrolls horizontally. The time ruler stays at the top when scrolling vertically.
- **Properties panel:** on the right, can be collapsed. It shows the fields of the current selection, built from the registry for `props` (§5.6).
- **Dialogs:** Add signal, Add clock/generator, Export options, Import, Document settings. Use plain `<dialog>` elements.
- **Text and interface size:** toolbar *Text A− / A+* (Alt+= / Alt+−) and *View → Text size* set `view.fontScale` (75 %–250 %). *View → Interface size* (90 %–150 %) scales the toolbar, time bar, panels, status bar and dialogs; it is a per-browser preference (localStorage), not part of the document.
- **Theme:** light and dark through CSS variables. Exports use the light theme by default, with an option to export as shown on screen.
- **Accessibility:** all toolbar actions have buttons with labels and keyboard shortcuts. Focus is visible. Colors are not the only way to tell `x` and `z` apart (`x` is hatched, `z` is a dashed middle line).

### 6.1 Drawing conventions (renderer)

| Value | Drawing |
|-------|---------|
| bit `0` / `1` | Line at the low / high level. Vertical (or slightly sloped) line at a change. |
| bit `x` | Rectangle between low and high, with diagonal hatching, in gray. |
| bit `z` | Line at the middle level, in a muted color. |
| bus value | Hexagon-like segment (`⟨ value ⟩`) filled with a light tint of `color`. Text centered and clipped. If the text does not fit, show `…` and the full value in a tooltip. |
| bus `x` | Hatched segment. |
| bus `z` | Middle line. |
| clock edge arrows | Small arrow heads on the chosen edges. |
| gap | `//` across all rows and the ruler, with the background showing between the lines. |
| analog | Polyline or path in its row band, with optional min and max labels. |

Default sizes: `tickWidth` 24 px (zoom range 4 to 200 px), row height 28 px, wave height 16 px inside the row, font 12 px system sans-serif, values in a monospace font.

---

## 7. Features and acceptance criteria

### 7.1 Time setup (R2)

- AC-1.1 The time bar has inputs for start, end, step and unit. Changes apply on Enter or blur and can be undone.
- AC-1.2 Invalid input (step ≤ 0, end ≤ start, more than the tick limit) is refused with an inline message, and the last valid value comes back.
- AC-1.3 The ruler shows tick marks at each step and labels at a "nice" interval (1, 2 or 5 × 10ⁿ ticks) so labels do not overlap at the current zoom.
- AC-1.4 Making the range longer adds ticks at the end that hold the last value. Making it shorter cuts values off (with an undo step and a short notice).
- AC-1.5 (Phase 2) Changing the step gives a choice: "Keep ticks (stretch time)" (default) or "Keep physical times (resample)".

### 7.2 Signals (R3)

- AC-2.1 "+Signal" opens a dialog with name, kind (bit, bus, analog, spacer), width (for bus), radix, color (palette plus picker) and initial value. Enter creates the signal under the current selection, or at the end.
- AC-2.2 Typing a name such as `addr[31:0]` in the name field fills width 32 and the base name `addr` automatically. **[ASSUMPTION]** The bracket text is kept as the display name.
- AC-2.3 Rows can be reordered by dragging, and with Alt+↑/↓. They can be duplicated (Ctrl+D) and deleted (Delete, with undo).
- AC-2.4 Changing a bus width keeps the values. Values too large for the new width are shown in red with a warning, but are not changed.
- AC-2.5 Multiple selection (Shift and Ctrl click on names) allows changing color, props, or deleting all at once.

### 7.3 Periodic signals (R4)

- AC-3.1 "+Clock" opens a dialog with: name, frequency **or** period (radio and unit), duty cycle (%), initial value (0/1), phase, start and stop tick, and a live preview.
- AC-3.2 After entering `100 MHz` with step `5 ns`, the clock has a high phase of 1 tick and a low phase of 1 tick, and the preview matches.
- AC-3.3 If the half-periods are not whole ticks, the dialog offers the grid-fit choices in §5.4. Choosing "fit step" changes `time.step` and scales every other clock's ticks correctly.
- AC-3.4 Editing the generator later (from the properties panel) updates the waveform at once.
- AC-3.5 Trying to paint on a generated clock asks: "Detach clock to edit by hand?" Yes detaches (§5.4). No cancels.
- AC-3.6 Several clocks with different frequencies (for example 100 MHz and 33 MHz) can live together. A notice appears if they do not all fit the grid.

### 7.4 Editing values (R5)

Tools: **Paint** (default) and **Select**.

- AC-4.1 Bit, Paint tool: a click on a tick cell flips that tick's value between 0 and 1 for that one tick (the value after it is not changed). Dragging across ticks paints the value that the first click set.
- AC-4.2 Bit, keys while hovering or with a selection: `0`, `1`, `x`, `z` set the value of the hovered tick or the selected range. `h`/`l` set weak values.
- AC-4.3 Bus: a double-click on a segment (or Enter with a tick selected) opens an inline text box at that tick. Enter sets the value from that tick up to the next existing change. Typing `!` first forces a new segment with the same value. Tab moves to the next segment.
- AC-4.4 Bus: values are checked against the radix and width. Text that is not a number is taken as a label and is drawn as typed.
- AC-4.5 Dragging a transition edge (the cursor changes to ↔ near an edge) moves that change to another tick. It cannot pass the neighboring changes.
- AC-4.6 Select tool: drag on the canvas selects a rectangle (signals × tick range). Then: Ctrl+C / Ctrl+X / Ctrl+V (paste at the hovered tick, keeps the shape), Delete (sets to `x` for buses and to the value before the range for bits), `I` inverts bits, `Shift+→`/`Shift+←` shifts the selected range one tick, and `Ctrl+I` inserts empty ticks, `Ctrl+Shift+I` deletes ticks (for all signals, shifting later values).
- AC-4.7 Editing obeys `props.snap` (§7.5) and `props.locked`.
- AC-4.8 Every edit is one undo step (a drag is one step, not one per tick).

### 7.5 Per-signal properties (R6)

- AC-5.1 The properties panel shows the controls for every registry property, grouped as Edit, Display and Analysis.
- AC-5.2 With `snap: "posedge"` and `snapRef: clk`, a change painted at any tick moves to the nearest tick where `clk` rises. Hovering shows a ghost marker at that snap tick. Holding Alt turns snapping off for that action.
- AC-5.3 `negedge` and `bothedges` work the same way on their edges. If `snapRef` has no edges in the range, the signal falls back to grid snapping and shows a notice.
- AC-5.4 With `delay: 0.3`, transitions draw 0.3 ticks after their stored tick. Values in tooltips and the status bar still show the stored tick and the delayed time.
- AC-5.5 `setupHold` draws shaded windows before and after each chosen edge of `snapRef`. (Phase 3) A transition inside a window is outlined in red, and the status bar counts violations.
- AC-5.6 Adding a new property to the registry (with a test example) shows it in the panel and saves it with no other changes needed.

### 7.6 Gaps (R7)

- AC-6.1 "+Gap" then a click on a tick boundary (or `G` while hovering) adds a gap there. A gap at a boundary that already has one is refused.
- AC-6.2 A gap is drawn as in §6.1 across all rows and the ruler, takes `gapWidth` px, and does not change values.
- AC-6.3 Selecting a gap shows `label` and `span` in the properties panel. With `span > 0`, the ruler labels after the gap include the skipped time.
- AC-6.4 Gaps move with their tick when ticks are inserted or deleted before them.
- AC-6.5 Gaps appear in SVG/PNG/JPG/PDF, in WaveDrom export as `|` (§8.2), and in VCD as a time jump (§9.4).

### 7.7 Analog (R9)

- AC-7.1 An analog signal can be added with min, max, unit and interpolation.
- AC-7.2 Paint tool on an analog row: a click adds a point at (tick, value) from the mouse position, snapped to the grid in time (Alt for free placement at 1/4 tick). Dragging a point moves it. Delete removes the selected point.
- AC-7.3 Sine, triangle, ramp and square generators are available in the +Clock dialog under "Analog".
- AC-7.4 The `"step"`, `"linear"` and `"smooth"` interpolations look right, and the curve stays inside the min/max band (values outside are clipped and flagged).
- AC-7.5 (R10) The +Clock dialog's Analog tab offers "equation f(t)": expression, `t` unit, samples per tick, "fit min/max to curve", and a live preview. Bad expressions show an error with the column and cannot be added.
- AC-7.6 (R10) The equation is editable in the properties panel and the waveform updates at once. Switching a sine/triangle/square/ramp to an equation writes an equivalent expression. Exports (VCD, WaveDrom, images) use the sampled values. Detach turns it into points.
- AC-7.7 (R11) Import → "Analog CSV" (also dropping a `.csv/.tsv/.txt/.dat` file, or "Load CSV…" on an analog signal) reads time vs value tables (§8.5), lets the user pick the time and value columns (or all value columns), the time unit (auto from the header), new signal or replace an existing analog signal, interpolation, "extend time range" and "fit min/max", with a live preview and an import summary.
- AC-7.8 (R11) CSV times map to ticks through `start`, `step` and gap spans; points before the start, inside skipped gap time or after the end (unless extending) are dropped and counted; dense data is reduced to the min and max of each 1/8 tick so peaks survive.

### 7.8 Project files and session (MVP)

- AC-8.1 Save writes `<title>.timingpad.json` through a download (and the File System Access API where available, so later saves go to the same file).
- AC-8.2 Open loads such a file, checks it (§5.10), migrates older versions, and shows clear errors for bad files.
- AC-8.3 The document is autosaved to `localStorage` every few seconds after a change and restored on reload, with a "Restored unsaved work" notice and a "Discard" button.
- AC-8.4 Dragging and dropping a `.json` file on the window opens it (a TimingPad file or WaveDrom JSON, detected by the content).

### 7.9 Undo and redo (MVP)

- AC-9.1 Undo (Ctrl+Z) and redo (Ctrl+Y and Ctrl+Shift+Z) cover every document change, including time setup, signals, gaps and props. The view (zoom, scroll) is not part of undo.
- AC-9.2 History holds at least 200 steps. **[ASSUMPTION]** Implemented as JSON snapshots of the document (simple and good enough at the target sizes).

### 7.10 Keyboard shortcuts (summary)

| Keys | Action |
|------|--------|
| `0` `1` `x` `z` `h` `l` | Set the bit value at the hover/selection |
| Enter / double-click | Edit bus value |
| `P` / `S` | Paint tool / Select tool |
| `G` | Add a gap at the hover boundary |
| `C` | Add clock dialog |
| `N` | Add signal dialog |
| Ctrl+Z / Ctrl+Y | Undo / Redo |
| Ctrl+C / X / V | Copy / Cut / Paste a range |
| Ctrl+D | Duplicate signal |
| Delete | Delete the selection |
| Alt+↑ / Alt+↓ | Move signal up / down |
| Ctrl + mouse wheel, `+` / `−` | Zoom time |
| Ctrl+S / Ctrl+O | Save / Open |
| Ctrl+E | Export dialog |
| `?` | Shortcut help |

Shortcuts are off while a text field has focus.

---

## 8. WaveDrom JSON (export and import)

Reference: WaveDrom WaveJSON (the `{ "signal": [...] }` format). One WaveDrom slot = one TimingPad tick.

### 8.1 Export: top level

```json
{
  "signal": [ ... ],
  "head": { "text": "<meta.title>", "tick": 0 },
  "foot": { "text": "<time unit info, e.g. 'step = 5 ns'>" },
  "config": { "hscale": 1 },
  "edge": [ ... ]
}
```

- `head.text` is the title (left out if empty). `head.tick` is added only if the export option "tick numbers" is on.
- `config.hscale` comes from the export option (default 1, or chosen from `view.tickWidth / 20` rounded, range 1 to 4).
- Hidden signals are left out. Spacers become `{}`.

### 8.2 Export: one signal

Each signal becomes `{ "name": ..., "wave": ..., "data": [...] }` plus optional `node`, `period`, `phase`.

**Wave string:** one character per tick, plus `|` for gaps.

- For a bit, at each tick: if the value changed at this tick (or it is tick 0), write `0`, `1`, `x`, `z`, `h`/`l` (weak values), `u`/`d`. Otherwise write `.`.
- For a bus, at a change write `=` and add the value text to `data` (for `x` write `x`, for `z` write `z`, and add nothing to `data`). Otherwise write `.`. A `!` re-assert writes `=` again with the same data.
  - Export option "bus colors": instead of `=`, use `2` to `9` by cycling through or by matching the value to a color index. **[ASSUMPTION]** Default is `=`.
  - `data` text is shown in the signal's radix. Hex is shown without a prefix, unless the option "prefix numbers" is on.
- A clock with a generator, no gaps in the document, a whole number of periods, `initial: "1"` (or `"0"`) and 50% duty: write `p` (or `n`) followed by `.` for each later period, with `"period": <period in ticks>`. Use `P`/`N` when `edgeArrows` is set. With `phase ≠ 0`, write `"phase": <phase in ticks, as WaveDrom expects>` **[OPEN] OQ-2:** check the sign convention of WaveDrom `phase` against the WaveDrom docs and its renderer, and add a test. If anything does not fit this compact form (not 50% duty, gated, partial periods), fall back to the per-tick bit encoding above. Export option: "Compact clocks" (default on).
- A gap writes `|` **in place of** the character for the first tick after the gap boundary **[ASSUMPTION]**, because in WaveDrom `|` takes one slot. Note this in the export dialog: "In WaveDrom, each gap takes the place of one tick." If a signal changes value exactly at that tick, the change is written at the next tick and the export summary warns about it. Option: "Gaps as extra slot" (inserts `|` as an extra character and shifts later ticks by one, so nothing is lost).
- `delay` (tCO) has no WaveDrom equivalent, so it is dropped in export, with a note in the export summary. **[OPEN] OQ-3:** consider using WaveDrom `phase` per signal for small delays.
- Analog signals: WaveDrom does not support them. Option (default): export as a bus showing the sampled value at each change, with a summary warning. Other option: leave them out.
- `activeLow`: export the name as is. (A bar over the name is not in WaveDrom; it can be done with the HTML-like name tags that newer WaveDrom versions support, which is a later option.)

**Groups:** a group becomes a nested array: `["AXI write address", {sig}, {sig}]`.

**Annotations:** `node` annotations set the signal's `node` string (`.` everywhere except a letter at the node's tick). `arrow` annotations become entries in the top-level `edge` array: `"a~>b label"` for spline, `"a->b label"` for straight, `"a<->b label"` for bracket. Markers, text and regions have no WaveDrom form and are dropped, with a note in the summary.

**Example** (the §5.11 document with default options; the clock is written per tick because the document has a gap):

```json
{
  "signal": [
    { "name": "clk",   "wave": "101010101010|010" },
    { "name": "valid", "wave": "0...1.....0.|..." },
    { "name": "ready", "wave": "0.......1.0.|..." },
    { "name": "data",  "wave": "x...=.....x.|...", "data": ["A5"] }
  ],
  "head": { "text": "Valid/Ready handshake" }
}
```

This output is the golden file for the test suite. Every row has 16 characters and the `|` is at slot 12 in every row. Without the gap, compact clocks would give `{ "name": "clk", "wave": "P.......", "period": 2 }` (one character per period).

### 8.3 Export: limits (shown in the export summary)

- Physical time units, `start` and gap `span` are lost (only the step is put in `foot.text`).
- `delay`, `setupHold`, markers, text, regions, colors per signal and analog accuracy are lost or simplified.
- Bus colors are limited to WaveDrom's palette (`2` to `9`).

### 8.4 Import (Phase 2, R8b)

- Accept WaveJSON pasted as text or dropped as a file. Accept strict JSON and also the relaxed JS object syntax that WaveDrom examples use (unquoted keys, single quotes, trailing commas) through a small, safe parser. **Never use `eval`.**
- `time` is set to `unit: "ns"`, `start: 0`, `step: 1` (the user can change it after), and `ticks` = the longest wave length after expansion.
- Wave characters:

| WaveDrom | TimingPad |
|----------|-----------|
| `0` `1` `x` `z` | bit value |
| `l` `L` / `h` `H` | `0` / `1` (keep `h`/`l` as weak only if option set). `L`/`H` set `edgeArrows`. |
| `.` | hold the previous value |
| `p` `n` `P` `N` | expand to a clock (one character = one period of `period` ticks, 50% duty) and make a `clock` signal with `gen` if the whole wave is clock characters, else expand to bit values |
| `=` `2` to `9` | bus value from the next entry of `data` (a string, or `data` as a space-separated string) |
| `u` `d` | weak pull values |
| `|` | a gap at that slot (the slot keeps the previous value) |

- Signals with only `0 1 x z . l h` become `bit`. Signals that use `= 2-9` become `bus` with width 8 **[ASSUMPTION]** and `radix: "label"`.
- `period` (> 1) repeats each character `period` times. A non-integer `period` or `phase` is rounded with a warning.
- `node` and `edge` become node and arrow annotations. Nested arrays become groups (deeper levels are flattened with a warning).
- Not supported (ignored with a warning listing them): `config.skin`, `assign`, `reg` diagrams, `head`/`foot` tick options other than text, `config.hbounds`, custom markup in names.
- AC-8.4.1 Exporting then importing any TimingPad document that uses only bit/bus/clock signals without delays gives back the same waveforms (tick by tick). This is a required round-trip test.
- AC-8.4.2 Importing at least 10 sample snippets from the WaveDrom tutorial (saved as test files) works without errors.

---

### 8.5 Analog CSV import (R11)

- Input: text with one sample per line. Separators: comma, semicolon (then decimal commas are accepted), tab, or spaces. Lines starting with `# % // * ; !` are comments. An optional first non-numeric line is the header.
- Units in the header are detected: `time [us]`, `t (ns)`, `time_ns`; value units like `vout [V]` become the analog unit.
- ngspice `wrdata` output (`t v1 t v2 …`) is recognized and the repeated time columns are dropped.
- Time → tick: `tick = tickOfTime((t converted to time.unit))`, the inverse of the ruler time (start, step and gap spans). Rows with the wrong number of columns or non-numbers are skipped and counted.
- At most 2,000,000 rows. Dense data is reduced to min/max per 1/8 tick.

## 9. VCD export (Phase 2)

Standard IEEE 1364 four-state VCD, readable by GTKWave and Surfer.

### 9.1 Header

```
$date 2026-11-29T10:05:00Z $end
$version TimingPad 1.0 $end
$comment <meta.title> $end
$timescale 1ps $end
$scope module top $end
$var wire 1 ! clk $end
$var wire 1 " valid $end
$var wire 8 # data [7:0] $end
$var real 64 $ vout $end
$upscope $end
$enddefinitions $end
```

### 9.2 Timescale

- Choose the largest timescale from {1, 10, 100} × {fs, ps, ns, us, ms, s} such that `start`, `step`, every `delay × step` and every gap `span × step` become whole numbers. If none fits within 1 fs, round to 1 fs and warn.
- If `start` is negative, shift all times so the first time is 0 and write a `$comment` with the offset. **[ASSUMPTION]**

### 9.3 Variables

- Scope: one `module` called `top`, or the sanitized `meta.title`. Groups become nested `$scope module <group> $end` blocks.
- Names are sanitized: spaces and symbols other than `[A-Za-z0-9_$]` become `_`. Bus width brackets are written as the VCD index suffix (`data [7:0]`). Duplicate names get `_2`, `_3`.
- Identifier codes: printable ASCII 33 to 126, assigned in order (`!`, `"`, `#`, ...), using more characters after 94 signals.
- `bit` and `clock` → `wire 1`. `bus` → `wire <width>`. `analog` → `real 64`. Spacers and hidden signals are left out.

### 9.4 Value changes

- `$dumpvars` at time 0 lists every signal's starting value, then `$end`.
- After that, write `#<time>` lines in increasing order, each followed by the changes at that time. Time for tick `i` is `(start + i × step + delay_of_signal × step + sum of span × step of gaps before i) / timescale`.
- Encoding: bits `0` `1` `x` `z` as `0!`. Weak values `h`/`l`/`u`/`d` as `1`/`0`/`1`/`0`. Buses: `b<binary> <id>` with leading zeros removed (VCD left-extends with 0, or with `x`/`z` when the top bit is `x`/`z`). Bus `x` → `bx`, `z` → `bz`. Labels: use the `enum` map if there is one, else write `bx` and list the label in a `$comment` at that time. Analog: `r<number> <id>` (with `%.9g` precision).
- A `!` re-assert of the same bus value has no VCD equivalent and is dropped (VCD only records changes).
- Analog points with fractional ticks are written at their exact times. With `smooth` interpolation, extra samples at `samplesPerTick` (default 4) are written, so viewers show the curve. With `linear`, only the points are written.
- The final line is `#<end time>` so viewers show the full range.

### 9.5 Tests

- Golden VCD file for the §5.11 example.
- A small VCD parser in the test folder reads the output back and checks every value at every tick.
- Manual check (documented in `docs/TESTING.md`): open the golden file in GTKWave.

---

## 10. Image and document export (R8)

All image exports come from the same SVG the renderer makes, through `export/svg.js`, which builds a **clean export SVG** (no selection boxes, hover effects or UI handles) using the export theme.

### 10.1 Export dialog options

- Format: SVG, PNG, JPG, PDF, WaveDrom JSON, VCD, TimingPad JSON.
- Range: whole diagram, or the selected ticks and signals.
- Scale for PNG/JPG: 1×, 2× (default), 3×, 4×.
- Background: white (default), transparent (PNG and SVG only), or the theme's background.
- Include: title, time axis, grid, signal names, annotations (each a checkbox).
- Copy to clipboard (PNG and SVG text) as well as download.

### 10.2 Formats

- **SVG** (MVP): serialize the export SVG with fonts named by family (system font stacks) and all styles inline (no external CSS). Must open correctly in Inkscape and paste into PowerPoint and Google Slides.
- **PNG** (MVP): draw the SVG into an `<img>` (from a Blob URL), then onto a `<canvas>` at the chosen scale, then `canvas.toBlob('image/png')`.
- **JPG** (Phase 2): the same with a white background filled first and `toBlob('image/jpeg', 0.92)`.
- **PDF** (Phase 2): vector PDF with vendored jsPDF + svg2pdf.js. The page size fits the diagram (or A4/Letter landscape with fit to width, as an option). Fallback if those libraries are not present: open a print view with a print stylesheet and tell the user to choose "Save as PDF".
- **Fonts:** **[ASSUMPTION]** No web fonts are embedded in v1. The export uses `Arial, Helvetica, sans-serif` and `Menlo, Consolas, monospace`, so output looks about the same everywhere.

### 10.3 Acceptance

- AC-10.1 The exported SVG and PNG of the §5.11 example look the same as the screen without UI overlays (checked with a screenshot test).
- AC-10.2 A 2× PNG of a 100-signal × 500-tick diagram exports in under 3 seconds.
- AC-10.3 PDF text is selectable (true vector) when jsPDF is present.

---

## 11. Error handling and messages

- Use a small toast area for notices (auto hides after 4 s) and inline messages in dialogs for input errors. Never use `alert()`.
- Every import or export ends with a summary listing what was dropped or changed (for example "2 annotations not supported in WaveDrom").
- Unexpected errors are caught at the top level, logged to the console, and shown as "Something went wrong: <message>". The document must not be changed by a failed action (do the work on a copy and commit it only on success).

---

## 12. Code structure

### 12.1 Files

```
/
├── index.html              # Layout and <script> tags in load order
├── styles/
│   └── app.css             # Layout, theme variables (light/dark), print styles
├── src/
│   ├── core/
│   │   ├── ns.js           # Creates window.TP and the module helper (§12.2)
│   │   ├── units.js        # Time and frequency units, parsing "100MHz", formatting
│   │   ├── model.js        # Document factory, normalize, value lookup, edit operations (pure)
│   │   ├── values.js       # Bus value parse/format by radix and width, enum handling
│   │   ├── expr.js         # Safe math expression parser for analog equations (§5.5.1)
│   │   ├── generators.js   # Clock, counter, pattern, analog generators (pure)
│   │   ├── snap.js         # Edge finding and snap logic (pure)
│   │   ├── history.js      # Undo/redo snapshots
│   │   └── schema.js       # Document checking and migration
│   ├── props/
│   │   └── registry.js     # Per-signal property definitions (§5.6)
│   ├── render/
│   │   ├── layout.js       # Tick ↔ x mapping (with gaps and zoom), row positions
│   │   ├── svg.js          # Small helpers for making SVG elements
│   │   ├── axis.js         # Ruler and grid
│   │   ├── wave-digital.js # Bits, buses, clocks
│   │   ├── wave-analog.js  # Analog traces
│   │   ├── gaps.js
│   │   ├── annotations.js
│   │   └── renderer.js     # Puts it together; full and partial re-render
│   ├── ui/
│   │   ├── app.js          # Startup, store (document + UI state), event bus
│   │   ├── toolbar.js
│   │   ├── timebar.js
│   │   ├── names.js        # Name column, reorder, rename
│   │   ├── canvas-input.js # Mouse and keyboard editing on the canvas (paint/select tools)
│   │   ├── properties.js   # Properties panel built from the registry
│   │   ├── dialogs.js      # Add signal, add clock, export, import, settings
│   │   ├── shortcuts.js
│   │   └── toast.js
│   └── io/
│       ├── project.js      # Save, open, autosave, drag and drop
│       ├── wavedrom-export.js
│       ├── wavedrom-import.js
│       ├── relaxed-json.js # Safe parser for WaveDrom's JS object syntax
│       ├── vcd-export.js
│       ├── csv-import.js   # Analog time vs value CSV import (§8.5)
│       └── image-export.js # SVG clean-up, PNG, JPG, PDF
├── vendor/                 # jsPDF, svg2pdf.js (Phase 2), with LICENSE files
├── schema/
│   └── timingpad.schema.json
├── examples/               # Sample .timingpad.json files (handshake, SPI, I2C start, DDR burst, DAC)
├── test/
│   ├── unit/*.test.js      # node --test
│   ├── golden/             # Expected WaveDrom JSON, VCD, SVG outputs
│   ├── fixtures/wavedrom/  # WaveDrom snippets for import tests
│   └── e2e/                # Optional Playwright smoke tests
├── tools/
│   └── bundle.mjs          # Optional single-file build to dist/
├── docs/
│   ├── SPEC.md             # This file
│   ├── DECISIONS.md
│   └── TESTING.md
├── package.json            # Only dev scripts: test, bundle, e2e
├── README.md
└── LICENSE                 # [OPEN] OQ-4: choose a license (default MIT)
```

### 12.2 Module pattern

Each file in `src/core`, `src/io` (except the browser-only parts of `image-export.js`), `src/props` and `src/render/layout.js` must be **pure and DOM-free**, so Node tests can load them. Use this pattern:

```js
// src/core/units.js
(function (root, factory) {
  const mod = factory(root.TP || {});
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP = root.TP || {};
  root.TP.units = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  function parseTime(text) { /* ... */ }
  return { parseTime };
});
```

In Node tests, load dependencies in order with `require` (for example a `test/load.js` helper that requires the core files in load order).

### 12.3 State flow

- `app.js` holds `store = { doc, ui }`. All document changes go through `store.apply(opName, fn)`. It copies the document, runs `fn` on the copy, normalizes it, pushes the old document to history, saves the new one, and asks the renderer to re-render.
- The UI never changes `doc` directly.
- The renderer is a function of `(doc, ui, layout) → SVG`. It must not keep its own copy of the document.

---

## 13. Implementation phases

Each phase ends with: all its AC passing, unit tests green, the `examples/` files loading, and README updated.

### Phase 0 — Skeleton (small)

- Repo layout (§12.1), `index.html` with the layout areas, CSS theme variables, `TP` namespace, test runner set up with one passing test.
- `units.js`, `model.js` (create, normalize, value at tick), `layout.js`.
- Render a hard-coded example document read-only (ruler, bits, bus, clock).

### Phase 1 — MVP (R1, R2, R3, R4, R5, R7 basic, R8 partial)

- Time bar (§7.1 AC-1.1 to 1.4).
- Add, rename, reorder, delete, duplicate signals (bit, bus, spacer) (§7.2).
- Clock generator with dialog and grid fit (§7.3).
- Paint editing for bits and inline editing for buses, edge dragging, range select with copy/paste/delete (§7.4).
- Gaps with label (span may be MVP-only display) (§7.6).
- Undo/redo, save/open/autosave, drag and drop (§7.8, §7.9).
- Export: TimingPad JSON, WaveDrom JSON (§8.1 to 8.3), SVG and PNG (§10).
- Snap = grid only.
- **MVP done when** US1, US2, US6 and US7 can be done start to finish.

### Phase 2 — Standard formats and properties (R6, R8 full, R8b)

- Property registry and panel, with `snap` edge modes, `snapRef`, `delay`, `edgeStyle`, `edgeArrows`, `activeLow`, `hidden`, `locked`, `showValues` (§5.6, §7.5).
- VCD export (§9). JPG and PDF export (§10). WaveDrom import (§8.4).
- Groups (§5.8). Counter and pattern generators. Change step with resample (AC-1.5).
- **Done when** US4 and US5 can be done, and the WaveDrom round-trip test passes.

### Phase 3 — Analysis, annotation and analog (R9, R6 extras)

- Analog signals with points, interpolation and generators (§5.5, §7.7).
- Annotations: nodes, arrows with labels (with auto time difference), markers, text, regions (§5.9).
- `setupHold` windows and violation outline. Measure tool: click two edges to see Δt in the status bar.
- Dark theme, export theme option.
- **Done when** US3 and US8 can be done.

### Phase 4 — Later / optional (pick as needed)

See §14.

---

## 14. Optional and later features (not required for v1)

Each item is labeled **[LATER]**. Build none of these until asked.

- **[LATER]** Share by URL: the document is compressed (deflate with `CompressionStream`, then base64url) into the URL hash. Opening the link loads it.
- **[LATER]** VCD import for small files (≤ 5 MB), with a signal picker and time window, converted to ticks with a chosen step.
- **[LATER]** Derived signals: a bit or bus defined by an expression of others (`a & ~b`, `cnt + 1 @ posedge clk`), shown as read only and updated live.
- **[LATER]** Templates: protocol starters (SPI mode 0 to 3, I2C start/stop, UART frame, AXI-Lite read/write, APB, valid/ready).
- **[LATER]** Bus "split" and "merge": show single bits of a bus, or join bits into a bus.
- **[LATER]** Waveform comments and review: pin notes on ticks, export as a list.
- **[LATER]** Copy a selection as a WaveDrom snippet or as Markdown with an embedded SVG.
- **[LATER]** Custom themes and a style editor (line width, fonts, colors for x/z).
- **[LATER]** Jitter and skew bands (see OQ-1), metastability shading, clock domain crossing markers.
- **[LATER]** Simple scripting console (`TP.api`) for making regular patterns from code.
- **[LATER]** Export to TikZ (tikz-timing) and to Excel/CSV of values per tick.
- **[LATER]** Touch and pen support.
- **[LATER]** Internationalization of UI text (keep all UI strings in one file from the start to make this easy).

---

## 15. Testing

### 15.1 Unit tests (`node --test`, required from Phase 0)

- `units`: parsing and formatting (`"100MHz"` → period 10 ns, `"2.5 ns"`, edge cases, bad input).
- `model.normalize`: sorting, merging, dropping repeats, `!` re-assert, cutting at the end.
- Edit operations: set value at tick, set range, insert and delete ticks (gaps move too), copy/paste a rectangle, invert.
- `generators`: clocks for many duty and phase values, gated clocks, grid fit and GCD of steps, counters, analog sine sampling.
- `snap`: nearest posedge, negedge and both, ties (choose the earlier edge **[ASSUMPTION]**), no edges in range.
- `values`: radix parse and format, width limits, signed decimal, labels, enum mapping.
- `wavedrom-export` and `wavedrom-import`: golden files and the round trip (AC-8.4.1), plus the 10 tutorial fixtures (AC-8.4.2).
- `relaxed-json`: unquoted keys, single quotes, trailing commas, comments. Refuses anything that is not data (functions, expressions).
- `vcd-export`: golden file, timescale choice, identifier codes past 94 signals, labels with and without `enum`, gaps with `span`, delays, read back with the test parser.
- `schema`: good and bad files, migration hook, keeping unknown fields.
- `layout`: tick to x with zoom and several gaps, and back (x to tick) for hit testing.

### 15.2 UI tests (optional, Playwright, from Phase 1)

- Open `index.html` from disk. Make a clock and a bus with the dialogs, paint values with mouse clicks, check the document through `window.TP.app.store.doc`.
- Screenshot of each file in `examples/`, compared with a saved image (small tolerance).
- Export PNG and SVG through the dialog and check the downloaded files are not empty and have the right size.

### 15.3 Manual checks (`docs/TESTING.md`)

- Open the exported VCD in GTKWave or Surfer.
- Paste the exported WaveDrom JSON into the WaveDrom online editor and compare.
- Open SVG in Inkscape. Paste PNG and SVG into Google Slides and PowerPoint. Open the PDF in a PDF reader and check that text is selectable.
- Try the app in Chrome, Firefox and Safari from `file://`.

---

## 16. Assumptions (summary)

1. Classic scripts with a global `TP` namespace, so the app runs from `file://` (§3.1).
2. Time is whole ticks. No sub-tick edges for digital signals in v1. Delay is display-only (and VCD) (§5.1, §5.6).
3. Clock half-periods must fit whole ticks; the app helps fix the step (§5.4).
4. Undo uses JSON snapshots (§7.9).
5. Default WaveDrom bus character is `=`. Gaps replace one slot (§8.2).
6. Imported WaveDrom buses get width 8 and label radix (§8.4).
7. No web fonts embedded in exports (§10.2).
8. Negative start times are shifted to 0 in VCD with a comment (§9.2).
9. One level of groups (§5.8).
10. Snap ties go to the earlier edge (§15.1).

## 17. Open questions

- **OQ-1** More per-signal properties to brainstorm (§5.6). Default: build the registry and ship the v1 list.
- **OQ-2** WaveDrom `phase` sign convention for compact clocks (§8.2). Default: check against the WaveDrom renderer, and fall back to per-tick encoding if unsure.
- **OQ-3** Whether to map `delay` to WaveDrom `phase` (§8.2). Default: drop with a note.
- **OQ-4** License for the repo. Default: MIT.
- **OQ-5** Should the default step be picked from the first clock (for example half its period)? Default: `step = 5 ns`, `ticks = 40` for a new document, and the clock dialog offers to change it.
- **OQ-6** Is a single-file `dist/timingpad.html` needed for sharing in v1? Default: the bundle script is included in Phase 2 but not required.
