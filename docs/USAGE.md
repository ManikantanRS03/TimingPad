# TimingPad usage guide

TimingPad is a timing-diagram editor that runs in your browser from a single
HTML page. You draw clocks, single bits, buses and analog traces, then export
them as images, PDF, WaveDrom JSON or VCD.

![The editor with the SPI example](images/editor.png)

**Contents**

1. [Starting](#1-starting)
2. [The screen](#2-the-screen)
3. [Setting up time](#3-setting-up-time)
4. [Adding signals](#4-adding-signals)
5. [Clocks and other generators](#5-clocks-and-other-generators)
6. [Editing values](#6-editing-values)
7. [Gaps in the time axis](#7-gaps-in-the-time-axis)
8. [Per-signal properties](#8-per-signal-properties)
9. [Analog signals](#9-analog-signals)
10. [Annotations and measuring](#10-annotations-and-measuring)
11. [Groups](#11-groups)
12. [View, zoom, text and interface size](#12-view-zoom-text-and-interface-size)
13. [Saving and opening](#13-saving-and-opening)
14. [Exporting](#14-exporting)
15. [Importing WaveDrom](#15-importing-wavedrom)
16. [Keyboard shortcuts](#16-keyboard-shortcuts)
17. [Recipes](#17-recipes)
18. [Troubleshooting](#18-troubleshooting)

---

## 1. Starting

- **Open `index.html`** in Chrome, Edge, Firefox or Safari. Opening it straight from disk (`file://`) is fine; no server or install is needed.
- **One file to share:** run `node tools/bundle.mjs` and send `dist/timingpad.html`. It works on its own.
- **First start:** you get a starter diagram with a 100 MHz clock `clk`, a bit `valid` and a bus `data[7:0]`.
- **Autosave:** your work is saved in the browser a moment after every change. When you reopen the page you see *Restored unsaved work*. Click **Discard** to start fresh instead.
- **Examples:** the `examples/` folder has an SPI, I2C, DDR, DAC and handshake diagram, plus a CSV file. Drag one onto the window to open it.

## 2. The screen

| Area | What it does |
|------|--------------|
| **Toolbar** (top) | File actions, add signal/clock/gap, tools, undo/redo, zoom, text size, import/export, theme, help |
| **Time bar** | Title, start, end, step, time unit and the number of ticks |
| **Name column** (left) | One row per signal: drag handle ⋮⋮, color swatch, name, badges, row menu ⋮ |
| **Canvas** | The time ruler (it stays on top while you scroll) and the waveforms |
| **Properties panel** (right) | Settings for whatever is selected. With nothing selected it shows document and view settings. Collapse it with ». |
| **Status bar** (bottom) | Time and value under the cursor, the selection size, Δt from the measure tool, setup/hold violations, and a hint for the current tool |

## 3. Setting up time

TimingPad uses a fixed grid. Every value change happens on a **tick**, and
tick *i* is at time `start + i × step`.

- In the time bar, type **start**, **end** and **step**, then press Enter or click away.
  - You can add a unit when typing, e.g. `200ns`; it is converted to the document unit.
  - The number of ticks is `(end − start) / step`. If that is not a whole number, end is rounded up and a note appears.
- **Making the range longer** adds ticks that hold the last value.
- **Making it shorter** cuts values off. A notice offers *Undo*.
- **Changing the step** asks how to treat existing waveforms:
  - **Keep ticks (stretch time):** the drawing stays the same and the times on the ruler change.
  - **Keep physical times (resample):** edges stay at the same times and the number of ticks changes.
- **Changing the unit** converts start and step, so the physical times stay the same.
- **Invalid input** (a step ≤ 0, an end before the start, more than 100 000 ticks) is refused, and the old value comes back.

**Tip:** pick a step that is half your fastest clock period. For example, a 5 ns step for a 100 MHz clock.

## 4. Adding signals

Click **+ Signal** or press `N`.

| Field | Notes |
|-------|-------|
| Name | Any text. Typing `addr[31:0]` switches the kind to bus and sets the width to 32. |
| Kind | **bit**, **bus**, **analog**, or **spacer** (an empty row, optionally with a label) |
| Width / radix | For buses: 2–4096 bits; radix bin, oct, dec, hex, sdec (signed), ascii or label |
| Color | Pick from the palette or use the color picker |
| Initial value | Bits: `0 1 x z h l u d`. Buses: a number or `x`. |

The new signal goes below the selected signal, or at the end if nothing is selected.

**Working with rows**

- **Select:** click a name. Shift-click selects a range; Ctrl/Cmd-click toggles rows.
- **Rename:** double-click the name.
- **Reorder:** drag the ⋮⋮ handle, or press `Alt+↑` / `Alt+↓`.
- **Duplicate:** `Ctrl+D`. **Delete:** `Del` (undoable).
- **Recolor:** click the swatch. If several rows are selected, they all get the color.
- **Row menu ⋮:** duplicate, delete, detach generator, move up/down, move to a group, properties.

**Bit values and how they are drawn**

| Value | Drawing |
|-------|---------|
| `0` / `1` | low / high line |
| `x` | gray hatched box (unknown) |
| `z` | muted middle line (high impedance) |
| `h` / `l` | dashed high / low (weak) |
| `u` / `d` | slow rise / fall (pull-up / pull-down) |

## 5. Clocks and other generators

Click **+ Clock** or press `C`. The dialog has four tabs and a live **preview**.

![Add clock dialog](images/clock-dialog.png)

**Clock tab**

- Enter a **frequency** (Hz–GHz) or a **period** (any time unit).
- Other settings: duty cycle %, initial value 0/1, phase (shifts the clock right), and start/stop ticks. Outside start/stop the clock holds its idle value, which makes gated clocks easy.
- **Edge arrows** draws arrow heads on the rising edges.
- Each high and low phase must be a whole number of ticks. If it isn't, the dialog says so (for example *Half-period is 2.5 ticks*) and offers two fixes:
  - **(a) Change step** to the largest step that fits every clock. Existing waveforms are resampled to keep their times.
  - **(b) Round** to whole ticks.

**Counter tab**

A bus that counts from an initial value by a step value. It counts either every N ticks or on each rising edge of a clock you choose. It wraps at the bus width.

**Pattern tab**

Repeats a list of values, e.g. `0 1 1 0` or `A B C`, with N ticks per item.

**Analog tab**

Sine, triangle, square, ramp, or your own **equation** (see [§9](#9-analog-signals)).

**After adding**

- Generated signals are drawn from their settings, so editing the generator in the properties panel updates the waveform at once.
- Clicking or painting on a generated signal asks *Detach clock to edit by hand?* **Detach** turns it into normal editable values.

## 6. Editing values

### Paint tool (`P`, the default)

**Bits**

- **Click** a tick to flip it between 0 and 1 for that one tick. The value after it does not change.
- **Drag** across ticks to paint the value the first click set.
- **Hover and press** `0` `1` `x` `z` `h` `l` (also `u` `d`) to set the hovered tick.

**Buses**

- **Double-click** a segment (or hover and press `Enter`) to open the inline editor.
- What you can type:

  | You type | Result |
  |----------|--------|
  | `A5`, `0xA5`, `0b1010`, `8'hFF`, `165` | a number. Prefixes are converted to the signal's radix, and `_` separators are allowed. |
  | `READ`, `ADDR`, `D0` | a label, drawn exactly as typed |
  | `x` / `z` | unknown / high impedance |
  | `!A5` | starts a new segment with the same value (a re-assert) |

- `Enter` sets the value from that tick up to the next change. `Tab` / `Shift+Tab` jumps to the next / previous segment. `Esc` cancels.
- A value too large for the bus width is shown in red. It is kept as typed.

**Moving edges**

- Hover a transition until the cursor becomes ↔, then drag it.
- An edge cannot pass its neighbouring changes.

### Select tool (`S`)

Drag a rectangle over ticks × signals, then:

| Key | Action |
|-----|--------|
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | copy / cut / paste. Paste goes at the hovered tick and keeps the shape. |
| `Del` | clear the range. Buses become `x`; bits take the value just before the range. |
| `0` `1` `x` `z` … | set the whole range |
| `I` | invert the bits in the range |
| `Shift+←` / `Shift+→` | shift the range one tick left / right |
| `Ctrl+I` | insert empty ticks at the selection (as many as it is wide). Inserts for all signals, and gaps move too. |
| `Ctrl+Shift+I` | delete the selected ticks for all signals |

**Undo / redo:** `Ctrl+Z` / `Ctrl+Y` (or `Ctrl+Shift+Z`). A whole drag is one undo step. History holds 300 steps.

## 7. Gaps in the time axis

A gap is a `//` break drawn across all rows. Use it to cut out long idle stretches.

- **Add:** click **+ Gap** and then a tick boundary, or hover a boundary and press `G`.
- **Edit:** click the gap to select it. In the properties panel set:
  - **Label**, e.g. `~1 ms`, shown above the ruler.
  - **Skipped ticks**: how much real time the gap stands for. The ruler labels after the gap jump by that time, and VCD export adds it to the times.
- Gaps follow their tick when ticks are inserted or deleted before them. `Del` removes the selected gap.

## 8. Per-signal properties

Select a signal name to see its properties, grouped into **Edit**, **Display** and **Analysis**. Hover a ⓘ label for help.

| Property | What it does |
|----------|--------------|
| **Snap** | `grid` (the default), or `posedge` / `negedge` / `bothedges` of the reference clock. Changes you paint or type move to the nearest matching edge. A dashed ghost marker shows where. Hold `Alt` to turn snapping off for one action. |
| **Reference clock** | The clock used for snapping and setup/hold. Empty = the first clock. |
| **Delay tCO** | Draws transitions this many ticks after their stored tick (e.g. 0.3). The status bar shows the stored tick and the delayed time. VCD export applies the delay. |
| **Locked** | Prevents edits |
| **Edge style** | `sharp` or `slope` transitions |
| **Edge arrows** | Arrows on posedge / negedge / both |
| **Active low** | Draws a bar over the name |
| **Row height** | 0.5×–8× of a normal row |
| **Hidden** | Hides the row on screen and in exports. The Document panel lists hidden signals with a **Show** button. |
| **Show values / Value format** | For buses. In the format, `{v}` = value, `{n}` = segment number, `{d}` = decimal. Example: `0x{v}`. |
| **Setup / hold window** | Shades setup and hold windows around the reference clock's edges. A transition inside a window gets a red outline, and the status bar counts the violations. |
| **Mark glitches** | Flags one-tick pulses |

Buses also have **Width**, **Radix** (changing it converts the stored numbers) and **Enum**. Enum (e.g. `IDLE=0, BUSY=1`) lets label values export to VCD as numbers.

## 9. Analog signals

Analog rows are 3× taller by default and show their min and max on the left.

- **Create:**
  - an empty one with **+ Signal**, kind *analog* (set min, max, unit and interpolation);
  - a generated one with **+ Clock → Analog**;
  - one from data with **Import → Analog CSV**.
- **Edit points (Paint tool):**
  - Click the row to add a point. `Alt`-click places it on a ¼-tick grid.
  - Drag a point to move it.
  - Select a point and press `Del` to remove it, or edit its tick and value in the properties panel.
- **Interpolation:** `linear`, `step` (hold the value), or `smooth` (a curve that doesn't overshoot).
- **Out-of-range values** are clipped to the min/max band and marked with a red dot.
- **Fit min/max to data** (in the analog properties) sets the band from the current points.

### 9.1 Equations — f(t)

In **+ Clock → Analog**, pick the shape **equation f(t)**:

![Equation in the generator dialog](images/equation.png)

- **`t`** is the time shown on the ruler, in the unit you choose (*t unit*). It includes the start time and any skipped gap time.
- **`tick`** is the fractional tick index.
- **Samples / tick** sets how finely the equation is drawn (1–32).
- **Fit min/max to curve** sets the band automatically.
- The preview updates as you type. A mistake shows the column where it is, e.g. *Unexpected "\*" (at column 4)*, and the dialog won't let you add it.

**What you can write**

| | |
|-|-|
| Operators | `+ - * / %`, `^` or `**` (power), comparisons `< <= > >= == !=`, `&&` `\|\|` `!`, `cond ? a : b`; implicit multiplication like `2pi`, `3t` |
| Constants | `pi`, `e`, `tau` |
| Functions | `sin cos tan asin acos atan atan2 sinh cosh tanh exp ln log log10 log2 sqrt abs sign floor ceil round frac min max pow mod clamp` |
| Wave helpers | `step(x)`/`u(x)` (1 when x ≥ 0), `pulse(x, start, width)`, `sq(x[, duty])`, `tri(x)`, `saw(x)` — period 1, range −1…1 |

**Examples** (t in the document unit)

| Equation | Shape |
|----------|-------|
| `1.65 + 1.5*sin(2*pi*t/80)` | sine around 1.65, period 80 |
| `3.3*(1 - exp(-t/20))` | RC charging, τ = 20 |
| `t < 40 ? 0 : 3.3*(1 - exp(-(t-40)/15))` | step response starting at t = 40 |
| `1.65 + 1.5*tri(t/100)` | triangle, period 100 |
| `clamp(0.05*t, 0, 3.3)` | ramp that saturates |
| `sin(2pi*t/50) * exp(-t/200)` | damped oscillation |
| `3.3*pulse(t, 20, 10)` | one 10-wide pulse at t = 20 |

**After creating:** the equation stays editable in the properties panel (*f(t) =*). Switching a sine/triangle/square/ramp to *equation* writes the matching formula for you. **Detach** turns the curve into editable points. Equations are evaluated by TimingPad's own parser and are never run as code.

### 9.2 Importing a CSV (time vs value)

Open **Import → Analog CSV (t, value)**. You can also drop a `.csv`, `.tsv`, `.txt` or `.dat` file on the window, or click **Load CSV…** in an analog signal's properties.

![CSV import](images/csv-import.png)

**Accepted input**

```
# comments start with # % // * ;
time [us], vout [V]
0, 0
0.5, 0.21
1.0, 0.41
```

- **Separators:** comma, semicolon (then `0,5` decimal commas work), tab or spaces.
- **Header units** are detected: `time [us]`, `t (ns)`, `time_ns`. A value unit like `[V]` becomes the analog unit.
- **ngspice `wrdata` output** (`t v1 t v2 …`) is recognized.

**Options**

| Option | Meaning |
|--------|---------|
| Time / value column | which columns to use; *all value columns* makes one signal per column |
| Time unit | *auto* uses the header unit, else the document unit |
| Into | a new analog signal, or **replace the points** of an existing analog signal (this removes its generator) |
| Extend time range | grows the diagram so all the data fits (on by default) |
| Fit min/max | sets the band from the data |

**How times are mapped:** CSV times go through the document's start, step and gap spans. Points before the start, inside skipped gap time, or after the end (when not extending) are dropped. The import summary says how many. Very dense captures are reduced to the min and max of each ⅛ tick, so peaks are kept.

Try it with `examples/rc-step-response.csv`.

## 10. Annotations and measuring

Choose a tool from the **Annotate…** menu:

| Tool | How to use it |
|------|---------------|
| **Arrow between points** | Click a start point on a signal, then an end point. Shift-click the second point for a dimension bracket `⟷`. The label `auto` shows the time difference (e.g. `30 ns`). |
| **Marker line** | Click a tick: a dashed vertical line through all rows, labeled at the top |
| **Text** | Click a signal to place a note; type the text in the properties panel |
| **Region** | Drag over a time span to shade it across all rows |

To edit or delete an annotation, select it with the Select tool (or click it with the Paint tool). Its label, style, color and position are in the properties panel; `Del` removes it.

**Measure tool (`M`):** click two edges. The status bar shows `Δt = … (n ticks)`. Clicks near a transition snap to it.

## 11. Groups

- **Create:** in a signal's ⋮ menu, choose **Move to new group…**. Further signals join with **→ group name** in the same menu.
- **On screen:** a group shows as a header row with a bracket. Click ▾/▸ to collapse or expand it, and double-click the header to rename it.
- **Remove:** the Document panel lists groups, each with a **Remove** button. Removing a group keeps its signals.
- **In exports:** groups become nested arrays in WaveDrom and nested scopes in VCD.

## 12. View, zoom, text and interface size

| Setting | Where |
|---------|-------|
| **Time zoom** | Toolbar `−` / `+` / **Fit**, the `+` / `−` keys, or `Ctrl+mouse wheel` (zooms around the cursor) |
| **Diagram text size** (75–250 %) | Toolbar **Text A− / A+**, `Alt+=` / `Alt+−`, or *View → Text size*. Rows grow to fit. Saved in the file and used by exports. |
| **Interface size** (90–150 %) | *View → Interface size*. Scales the toolbar, panels and dialogs. Saved only in this browser. |
| **Theme** | ◐ in the toolbar (light / dark) |
| **Row height, gap width, grid, time axis** | Document panel → View (click empty space to select nothing) |

## 13. Saving and opening

- **Save (`Ctrl+S`):** writes `<title>.timingpad.json`. In Chrome and Edge you pick the file once and later saves go to the same file. Other browsers download a file. `Ctrl+Shift+S` = save as.
- **Open (`Ctrl+O`),** or drag the file onto the window. TimingPad files and WaveDrom JSON are told apart by their content. A damaged file shows clear error messages and nothing is lost.
- **Format:** the file is plain JSON that diffs well in git. Fields from newer versions are kept when saving.
- **New** starts an empty document. You can get the old one back with Undo.

## 14. Exporting

Press `Ctrl+E` or click **Export**.

![Export dialog](images/export-dialog.png)

| Format | Notes |
|--------|-------|
| **PNG** | 1×–4× scale; white, transparent or theme background; copy to clipboard works |
| **SVG** | Clean vector image with styles inline; opens in Inkscape and pastes into slides |
| **JPG** | Like PNG, always on white |
| **PDF** | Vector with selectable text (bundled jsPDF). Page size: fit the diagram, A4 or Letter landscape. If the PDF library is missing, the print dialog opens; choose *Save as PDF*. |
| **WaveDrom JSON** | Paste into Markdown or Sphinx docs that render WaveDrom. Options: compact clocks (`p.....`), tick numbers, `0x` prefixes, gaps as an extra slot, step in the footer, bus colors, analog as a sampled bus or left out, hscale. |
| **VCD** | Opens in GTKWave or Surfer. The timescale is chosen automatically; delays and gap spans are applied; analog is written as `real`. Bus labels use the **Enum** map, or are written as `x` with the label in a comment. |
| **TimingPad JSON** | Same as Save |

- **Image options:** *Range* can be the whole diagram or the current selection. *Include* turns the title, time axis, grid, names and annotations on or off. *Theme* is light, or as shown on screen.
- **Export summary:** after each export, the dialog lists anything that was dropped or simplified, e.g. *1 signal delay dropped: no WaveDrom equivalent*.

## 15. Importing WaveDrom

Click **Import → WaveDrom JSON** and paste a snippet. Relaxed syntax (unquoted keys, single quotes, comments, trailing commas) is fine. You can also drop a `.json` file on the window.

**What gets mapped**

- **Clocks:** waves made only of clock characters (`p n P N`) become real generated clocks.
- **Buses:** `=` and `2`–`9` become buses with label values.
- **Gaps:** `|` becomes a gap.
- **Arrows:** `node` / `edge` become annotations.
- **Groups:** nested arrays become groups.

Anything not supported (skins, `assign`, register diagrams …) is listed in the summary. The time step is set to 1 ns per slot (0.5 ns when clocks need it); change it afterwards in the time bar.

## 16. Keyboard shortcuts

Press `?` in the app for this list. Shortcuts are off while a text field has focus.

| Keys | Action |
|------|--------|
| `0` `1` `x` `z` `h` `l` | Set the bit value at the hover tick or the selection |
| `Enter` / double-click | Edit a bus value |
| `P` / `S` / `M` | Paint / Select / Measure tool |
| `G` | Add a gap at the hovered boundary |
| `C` / `N` | Add clock / add signal |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+C` / `X` / `V` | Copy / cut / paste a range |
| `Ctrl+D` | Duplicate a signal |
| `Del` | Delete the selection |
| `I` | Invert bits |
| `Shift+←` / `Shift+→` | Shift the selected range |
| `Ctrl+I` / `Ctrl+Shift+I` | Insert / delete ticks |
| `Alt+↑` / `Alt+↓` | Move a signal up / down |
| `Alt` (held while editing) | Turn snapping off |
| `+` / `−`, `Ctrl+wheel` | Zoom time |
| `Alt+=` / `Alt+−` | Bigger / smaller diagram text |
| `Ctrl+S` / `Ctrl+O` / `Ctrl+E` | Save / open / export |
| `Esc` | Cancel / clear the selection / back to the Paint tool |

## 17. Recipes

**A valid/ready handshake in two minutes**

1. Press `C` and add a 100 MHz clock (step 5 ns → 1 tick high, 1 tick low).
2. Select `valid`. In its properties set **Snap = posedge** and **Delay tCO = 0.3**.
3. Drag across `valid` where it should be high; the edges snap to clock edges.
4. Double-click `data` at the same tick and type `A5`, then `Enter`.
5. Hover the idle part and press `G`. Give the gap a label and skipped ticks.
6. `Ctrl+E` → PNG 2× → **Copy to clipboard**, then paste into chat.

**Setup and hold for teaching**

1. On the data signal, enable **Setup / hold window** and set setup and hold in ticks.
2. Move a data edge close to a clock edge; it turns red, and the status bar counts the violation.
3. Use **Annotate → Arrow** (Shift-click the second point) to draw a `⟷ auto` dimension showing the time.

**Stimulus for simulation**

1. Draw the stimulus, then **Export → VCD**.
2. Open it next to your simulation dump: `gtkwave stimulus.vcd`.

**DAC output from a measured capture**

1. Add `dac_en` and `code[3:0]`.
2. Drop the scope's CSV on the window. Choose the value column and time unit, and keep **Extend time range** on.
3. Compare it with an ideal curve: **+ Clock → Analog → equation**, e.g. `3.3*(1 - exp(-(t-5)/10))`.

**Docs with WaveDrom**

1. Export **WaveDrom JSON** with *Compact clocks* on.
2. Paste the result into a ` ```wavedrom ` block.

## 18. Troubleshooting

| Problem | What to do |
|---------|-----------|
| *Half-period is 2.5 ticks* | The step is too coarse for the clock. Use *Change step* in the clock dialog, or the **Fit step** button in the clock's properties. |
| Painting on a clock does nothing | It is generated. Answer **Detach** in the prompt, or use the row menu → *Detach generator*. |
| Can't edit a signal | Check **Locked** in its properties |
| Edges jump to other ticks | **Snap** is set to an edge mode. Hold `Alt`, or set Snap = grid. |
| A signal disappeared | It is **Hidden**. Click empty space and use **Show** in the Document panel. |
| Bus value is red | It does not fit the bus width. Widen the bus or fix the value. |
| CSV points missing | Check the **time unit** (a µs file read as ns lands far past the end) and turn on **Extend time range**. The import summary lists what was dropped. |
| Equation shows nothing | Check the *t unit*, and that the formula gives finite numbers in the shown time range. |
| Copy to clipboard fails | Some browsers block clipboard access for `file://` pages. Use **Download** instead. |
| PDF opens the print dialog | The PDF libraries in `vendor/` are missing. Choose *Save as PDF*, or restore `vendor/`. |
| Wrong diagram after reload | Autosave restored the last session. Click **Discard** in the notice, or open your file. |
