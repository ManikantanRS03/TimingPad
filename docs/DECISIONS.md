# Design decisions

Decisions taken where the spec was silent, ambiguous or self-contradictory
(spec §0.4), plus the defaults applied to the open questions (§17).

## Open questions — defaults applied

| OQ | Decision |
|----|----------|
| OQ-1 | Shipped the v1 property list. The registry (`src/props/registry.js`) takes new properties with one entry; a unit test registers `jitter` to prove it (AC-5.6). |
| OQ-2 | WaveDrom `phase` sign was not verified against the WaveDrom renderer (no network access to it during development). Clocks with `phase ≠ 0` therefore always export **per tick** (the spec's fallback). On import, a positive `phase` shifts the wave left by `round(phase)` ticks with a warning. |
| OQ-3 | `delay` is dropped in WaveDrom export with a summary note. |
| OQ-4 | MIT license. |
| OQ-5 | New document: 5 ns step, 40 ticks. The first start shows a starter document (clk 100 MHz, `valid`, `data[7:0]`). |
| OQ-6 | `tools/bundle.mjs` is included; the app never needs it. |

## Where the spec was silent or contradictory

1. **WaveDrom golden vs §8.1 top level.** §8.1 lists `foot`, `config` and `edge`, but the §8.2 golden output (default options) has only `signal` and `head`. The golden file wins: `foot` is an option ("step in footer", off by default), `config` is written only when `hscale ≠ 1`, `edge` only when there are arrows.
2. **Gap tick vs value change (§8.2).** In "replace" mode a value change that falls on the gap tick is written on the next tick and listed in the summary. The comparison for "changed" uses the real previous tick, so a pending change is always written.
3. **Insert ticks next to a gap.** A gap at boundary `t` moves when ticks are inserted at `t` (the gap stays attached to the content after it).
4. **Fit step (AC-3.3).** "Change step to the GCD" resamples hand-drawn signals so their physical times stay the same (the point of a finer step is more resolution, not a squeezed diagram). Clocks are derived, so they follow automatically. The time-bar step change asks the user (AC-1.5).
5. **Clock phase unit.** `gen.phase` is in `gen.periodUnit` (the spec says "time units").
6. **Counter generator.** `{type:'counter', initial, stepValue, every | ref+edge, startTick, stopTick}`; it wraps at the bus width. Pattern generator: `{type:'pattern', pattern[], every, startTick, stopTick, idle}`.
7. **Re-assert marker `!`** is only kept for bus data; `!x`, `!z` and bit values are normalized to plain values.
8. **Bus values** are stored as typed (hex upper-cased, `_` kept, e.g. `DEAD_BEEF`); typed prefixes (`0x`, `0b`, `8'hFF`) are converted to the signal radix.
9. **Changing a bus radix** converts numeric stored values to the new radix; labels are kept.
10. **WaveDrom import resolution.** WaveDrom clock characters with an odd `period` cannot have 50 % duty on whole ticks, so the import uses two ticks per slot (`step = 0.5 ns`) for the whole diagram in that case, with a note.
11. **Imported clocks** become generated `clock` signals only when the whole wave is clock characters without gaps or phase; otherwise they are expanded to bit values.
12. **VCD `$dumpvars`** is written at the first time (tick 0 after any negative-start shift). Signals whose first value comes later are dumped as `x` (or `r0`).
13. **VCD scope name** is always `top` (option `scope` exists in the API); groups become nested scopes.
14. **VCD timescale** chooses the largest of {1,10,100}×{fs…s} such that every needed time is a non-zero whole multiple.
15. **Hit testing** looks the signal up in the current document (not the possibly one-frame-old layout) so locks and kinds are always current.
16. **Undo/redo** keeps 300 JSON snapshots (spec minimum 200). Zoom and theme are view state: not in undo; theme is saved in the file.
17. **Node annotations** created by the Arrow tool carry `auto: true` and are removed with their arrow.
18. **Analog points** created by clicking are rounded to 0.1 % of the band; Alt places them on a ¼-tick grid (AC-7.2).
19. **Performance.** Above 200 000 cells (signals × ticks) the renderer only draws segments in the visible window and re-renders on scroll.
20. **Autosave** is written 1.5 s after a change and on page unload; `index.html?fresh` ignores it (used by the tests).
21. **PDF.** jsPDF 2.5.2 + svg2pdf.js 2.2.4 are vendored (MIT). Without them the print dialog is used.
22. **Testing without Node on the host.** `tools/test.sh` runs `node --test` in the `node:20-slim` Docker image when `node` is missing. Browser tests use a zero-dependency harness page (`test/e2e/smoke.html`) in headless Chromium instead of Playwright.

## Added 2026-11-29: analog equations (R10) and CSV import (R11)

23. **`t` in equations is the ruler time** (start + gap spans included) in a selectable unit, so equations line up with what the time axis shows. `tick` is offered for tick-based shapes.
24. **No eval.** `src/core/expr.js` is a recursive-descent parser building closures; name lookups use own-property checks so `constructor`, `__proto__`, `toString` are rejected.
25. **Implicit multiplication** (`2pi`, `3t`) is allowed because it is common in hand-typed formulas.
26. **Equation range.** "Fit min/max to curve" is on by default when creating an equation; the analog panel also has "Fit min/max to data" for any analog signal.
27. **CSV time unit** defaults to the header unit, else the document unit; "Extend time range" is on by default so a capture is not silently cut.
28. **Decimation** keeps min and max per 1/8 tick only when the data has more than 16 points per tick, so normal files are imported exactly.
29. **CSV into an existing signal** replaces its points and removes its generator (an equation or sine becomes hand-editable points).

## Added 2026-11-29: text size and interface size

30. **Two separate settings.** *Text size* changes the diagram (saved in the file as `view.fontScale`, so exports and other people see the same). *Interface size* changes only the app chrome and is stored in the browser, because it depends on the screen, not the diagram.
31. **Rows grow with text** above 100 % (row height, wave height and ruler × fontScale) so bus values stay readable; below 100 % rows keep their size.
32. **Interface size uses CSS `zoom` on the chrome only** (toolbar, time bar, panels, status, dialogs, menus). The canvas is not zoomed, so pointer hit-testing stays in plain pixels. Popup menus divide their position by the zoom factor.
