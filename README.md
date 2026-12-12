# TimingPad

A light, interactive timing-diagram editor that runs as a single HTML page.
Draw clocks, bits, buses and simple analog traces, then export **WaveDrom
JSON, VCD, SVG, PNG, JPG or PDF**. No install, no server, no account.

![handshake example](test/golden/handshake.svg)

## Start

Open `index.html` in Chrome, Edge, Firefox or Safari (straight from disk is
fine). A starter diagram appears; your work is autosaved in the browser.

Optional single file for sharing: `node tools/bundle.mjs` → `dist/timingpad.html`.

## Draw

Full guide with screenshots: **[docs/USAGE.md](docs/USAGE.md)**. Quick reference:

| Do this | How |
|---------|-----|
| Add a signal | **+ Signal** or `N`. Type `data[31:0]` to get a 32-bit bus. |
| Add a clock / counter / pattern / analog wave | **+ Clock** or `C`. Enter `100 MHz` or `10 ns`; the preview shows the result. |
| Paint bits | Click a tick to flip it, drag to paint. Keys `0 1 x z h l` set the hovered tick or the selection. |
| Type bus values | Double-click a bus (or `Enter`). `A5`, `0x1f`, `8'hFF`, `READ` (label), `!A5` (new segment with the same value). `Tab` jumps to the next segment. |
| Move an edge | Drag a transition (cursor ↔). |
| Select / copy / paste | `S`, drag a rectangle; `Ctrl+C/X/V`, `Del`, `I` invert, `Shift+←/→` shift, `Ctrl+I` / `Ctrl+Shift+I` insert/delete ticks. |
| Cut idle time | **+ Gap** or `G` at the hovered boundary; set its label and the skipped ticks in the properties panel. |
| Per-signal properties | Select a name. Snap to posedge/negedge, clock-to-output delay, edge arrows, active low, setup/hold windows, glitch marks, locked, hidden … |
| Analog from an equation | **+ Clock** → *Analog* → shape *equation f(t)*, e.g. `t < 50 ? 0 : 3.3*(1 - exp(-(t-50)/20))`. `t` is the ruler time in the unit you choose. *Functions…* lists everything. |
| Analog from measurements | **Import** → *Analog CSV*, or drop a `.csv` on the window: `time [ns], vout [V]` rows (comma/semicolon/tab/space, ngspice `wrdata` works). Or *Load CSV…* on an analog signal. |
| Annotate | *Annotate…* menu: arrows between points (label `auto` shows Δt; Shift-click for a dimension bracket), markers, text, regions. |
| Measure | `M`, click two edges, read Δt in the status bar. |
| Bigger text | Toolbar **Text A− / A+** or `Alt+=` / `Alt+−` (diagram text, also in exports). *Interface size* in the View panel scales toolbar, panels and dialogs. |
| Undo / redo | `Ctrl+Z` / `Ctrl+Y`. All shortcuts: `?`. |

## Files

- **Save / Open**: `.timingpad.json` — plain, diff-friendly JSON ([schema](schema/timingpad.schema.json)). Drag a file onto the window to open it (WaveDrom JSON works too).
- **Export** (`Ctrl+E`): PNG/JPG (1–4×), SVG, PDF (vector, selectable text), WaveDrom JSON, VCD, TimingPad JSON — download or copy to clipboard. Each export lists what was dropped or changed.
- **Import**: paste WaveDrom JSON (relaxed syntax with unquoted keys and comments is fine).
- Examples in [`examples/`](examples): valid/ready handshake, SPI mode 0, I2C start, DDR burst, DAC with analog output, and `rc-step-response.csv` for the CSV import.

## Develop

```
index.html            layout + <script> tags (classic scripts, works from file://)
src/core/             pure model: units, values, model, generators, snap, history, schema
src/props/registry.js per-signal property registry (add a property = add an entry)
src/render/           pure SVG renderer (virtual tree → DOM on screen, string on export)
src/io/               project files, WaveDrom import/export, VCD, image/PDF export
src/ui/               app store, canvas input, names, properties, dialogs, shortcuts
vendor/               jsPDF + svg2pdf.js (MIT) for vector PDF
requirements/         requirement register + generated traceability matrix
docs/                 SPEC.md, DECISIONS.md, TESTING.md
```

```sh
npm test            # unit tests (node --test); ./tools/test.sh uses Docker if node is missing
npm run trace       # requirement traceability check → requirements/TRACE.md
sh tools/e2e.sh     # browser smoke test in headless Chromium
sh tools/perf.sh    # wall-clock render/export timing
```

The spec is [`docs/SPEC.md`](docs/SPEC.md); requirement status is tracked in
[`requirements/REQUIREMENTS.md`](requirements/REQUIREMENTS.md). Status: phases 0–3 implemented;
§14 items are not started (by design).

License: MIT.
