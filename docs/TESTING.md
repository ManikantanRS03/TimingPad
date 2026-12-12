# Testing

## 1. Unit tests (§15.1)

```sh
npm test                 # = node --test test/unit/
./tools/test.sh          # same; uses docker node:20-slim when node is not installed
```

54 tests cover units, expressions, CSV import, values, model edits, generators, snap, history,
schema, layout, registry, relaxed JSON, WaveDrom export/import (golden file,
round trip, 11 tutorial fixtures), VCD (golden file, read-back parser), the
renderer, project files and every file in `examples/`.

Golden files live in `test/golden/`. The WaveDrom golden is hand-written from
spec §8.2. To refresh the VCD/SVG goldens after an intended change, run
`node test/update-golden.js`, **inspect the diff**, then commit.

## 2. Browser smoke test (§15.2)

No Playwright needed: `test/e2e/smoke.html` loads the app in an iframe,
drives it with synthetic pointer and keyboard events, and checks
`TP.app.store.doc`.

```sh
./tools/e2e.sh           # headless Chromium (snap path by default; set CHROME=/path/to/chrome)
```

It prints JSON with one entry per check (57 checks: painting, edge drag,
undo/redo, keys, bus editor, detach prompt, gaps, dialogs, select/copy/paste,
insert/delete ticks, locking, edge snapping, analog points, error handling,
time bar, SVG/PNG/JPG/PDF export, WaveDrom drag-and-drop path).

Chrome flag `--allow-file-access-from-files` is required so the harness can
reach into the iframe over `file://`.

## 3. Performance (§3.4, AC-10.2)

```sh
./tools/perf.sh
```

Headless virtual time freezes `performance.now()`, so the page logs markers
and the script measures wall-clock time from Chrome's log timestamps.
Last run (this machine): full render of 100 signals × 2000 ticks **78 ms**
median (target 100 ms); 2× PNG of 100 × 500 **0.96 s** (target 3 s).

## 4. Requirement traceability

```sh
node tools/trace.mjs --check
```

Writes `requirements/TRACE.md` and fails if a spec ID is missing from
`requirements/REQUIREMENTS.md` or a *Done* item claims automated
verification but no test cites its ID.

## 5. Manual checks (§15.3)

Do these before a release and tick them in the PR:

- [ ] Export the handshake example as VCD; open it in **GTKWave** (`gtkwave handshake.vcd`) or **Surfer**. Check `valid` rises at 21.5 ns (delay 0.3 tick) and the jump from 55 ns to 560 ns after the gap.
- [ ] Export WaveDrom JSON; paste it into the WaveDrom online editor and compare with the screen.
- [ ] Open the exported SVG in Inkscape. Paste PNG and SVG into Google Slides and PowerPoint.
- [ ] Export PDF; open it in a PDF reader; text must be selectable.
- [ ] Open `index.html` from disk in Chrome, Firefox and Safari; draw a clock and a bus; save; reload (autosave restore notice + Discard); open the saved file.
- [ ] Drag a `.timingpad.json` and a WaveDrom `.json` onto the window.
- [ ] Drag a signal row by its handle to reorder; multi-select with Shift/Ctrl and change color.
- [ ] Toggle the dark theme; export with theme "As shown on screen".
- [ ] Keyboard only: Tab through the toolbar, use the shortcuts from `?`.
- [ ] Measure tool: click two edges, read Δt in the status bar.
