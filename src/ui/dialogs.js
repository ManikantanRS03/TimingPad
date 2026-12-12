// §6 — dialogs: add signal (AC-2.1), add clock/generator (AC-3.1..3.6,
// AC-7.3), export (§10.1), import (§8.4) and shortcut help.
(function (root) {
  const TP = root.TP;
  const M = TP.model;
  const U = TP.units;
  const { el } = TP.dom;
  const app = () => TP.app;
  const doc = () => app().store.doc;

  function dialog(title, body, buttons, opts) {
    const dlg = el('dialog', { class: (opts && opts.cls) || '' });
    const err = el('div', { class: 'err', role: 'alert' });
    const close = () => { dlg.close(); dlg.remove(); };
    const btnRow = el('div', { class: 'buttons' });
    for (const b of buttons) {
      btnRow.appendChild(el('button', {
        class: b.primary ? 'primary' : (b.cls || ''), type: 'button',
        onclick: async () => {
          err.textContent = '';
          try {
            const r = await b.fn({ close, err });
            if (r !== false && b.closes !== false) close();
          } catch (e) { err.textContent = e.message || String(e); }
        },
      }, b.label));
    }
    btnRow.appendChild(el('button', { type: 'button', onclick: close }, (opts && opts.closeLabel) || 'Cancel'));
    const form = el('form', { method: 'dialog' }, el('h3', {}, title), body, err, btnRow);
    form.addEventListener('submit', (e) => { e.preventDefault(); const p = btnRow.querySelector('.primary'); if (p) p.click(); });
    dlg.appendChild(form);
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    dlg.addEventListener('close', () => dlg.remove());
    document.body.appendChild(dlg);
    dlg.showModal();
    const first = dlg.querySelector('input:not([type=radio]):not([type=checkbox]), select, textarea');
    if (first) { first.focus(); if (first.select) first.select(); }
    return { dlg, err, close };
  }

  const row = (label, input, note) => el('label', { class: 'field' }, el('span', {}, label), input, note ? el('span', { class: 'help' }, note) : null);
  const selectOf = (options, value) => {
    const s = el('select', {});
    for (const o of options) { const [v, l] = Array.isArray(o) ? o : [o, o]; const opt = el('option', { value: v }, l); if (v === value) opt.selected = true; s.appendChild(opt); }
    return s;
  };

  function insertIndex(d) {
    const sel = app().ui.selectedSignals;
    if (!sel.length) return d.signals.length;
    let max = -1;
    for (const id of sel) max = Math.max(max, d.signals.findIndex((s) => s.id === id));
    return max + 1;
  }

  function palette(input) {
    const p = el('div', { class: 'palette' });
    for (const c of M.PALETTE) {
      p.appendChild(el('button', { type: 'button', style: { background: c }, title: c, 'aria-label': 'Color ' + c, onclick: () => { input.value = c; } }));
    }
    return el('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, p, input);
  }

  // ---------------- add signal ----------------
  function addSignal() {
    const name = el('input', { type: 'text', value: 'sig' + (doc().signals.length + 1) });
    const kind = selectOf([['bit', 'bit'], ['bus', 'bus'], ['analog', 'analog'], ['spacer', 'spacer (empty row)']], 'bit');
    const width = el('input', { type: 'number', value: '8', min: 2, max: 4096 });
    const radix = selectOf(TP.values.RADIXES, 'hex');
    const color = el('input', { type: 'color', value: M.pickColor(doc()) });
    const initial = el('input', { type: 'text', value: '0', size: 8 });
    const aMin = el('input', { type: 'number', value: '0', step: 'any' });
    const aMax = el('input', { type: 'number', value: '3.3', step: 'any' });
    const aUnit = el('input', { type: 'text', value: 'V', size: 4 });
    const aInterp = selectOf(['linear', 'step', 'smooth'], 'linear');
    const busRows = [row('Width', width), row('Radix', radix)];
    const anaRows = [row('Min', aMin), row('Max', aMax), row('Unit', aUnit), row('Interpolation', aInterp)];
    const initRow = row('Initial value', initial, 'bit: 0 1 x z · bus: a value or x');
    const sync = () => {
      const k = kind.value;
      busRows.forEach((r) => { r.hidden = k !== 'bus'; });
      anaRows.forEach((r) => { r.hidden = k !== 'analog'; });
      initRow.hidden = k === 'spacer';
      if (k === 'bus' && initial.value === '0') initial.value = 'x';
      if (k !== 'bus' && initial.value === 'x' && k !== 'bit') initial.value = '0';
    };
    // AC-2.2: "addr[31:0]" fills the width
    name.addEventListener('input', () => {
      const pw = M.parseNameWidth(name.value);
      if (pw && pw.width >= 2) { kind.value = 'bus'; width.value = pw.width; sync(); }
    });
    kind.addEventListener('change', sync);
    const body = el('div', {}, row('Name', name, 'Tip: data[31:0] makes a 32-bit bus'), row('Kind', kind), ...busRows, ...anaRows, row('Color', palette(color)), initRow);
    sync();
    dialog('Add signal', body, [{
      label: 'Add', primary: true,
      fn: () => {
        const k = kind.value;
        const w = Math.round(+width.value);
        if (k === 'bus' && !(w >= 2 && w <= 4096)) throw new Error('Bus width must be 2…4096');
        let init = initial.value.trim();
        if (k === 'bit' || k === 'clock') { init = init.toLowerCase(); if (!M.BIT_VALUES.includes(init)) throw new Error('Initial bit value must be one of 0 1 x z h l u d'); }
        if (k === 'bus') init = TP.values.parseBusInput(init, radix.value, w).value.replace(/^!/, '');
        if (k === 'analog' && !(+aMax.value > +aMin.value)) throw new Error('Max must be above min');
        const r = app().store.apply('Add signal', (d) => {
          if (d.signals.length >= M.LIMITS.signals) throw new Error('Signal limit reached');
          const opts = { kind: k, name: name.value, color: color.value };
          if (k === 'bus') Object.assign(opts, { width: w, radix: radix.value, initial: init });
          if (k === 'bit') opts.initial = init;
          if (k === 'analog') { opts.analog = { min: +aMin.value, max: +aMax.value, unit: aUnit.value, interp: aInterp.value, rowScale: 3 }; opts.values = [[0, +aMin.value]]; }
          const s = M.createSignal(d, opts);
          const idx = insertIndex(d);
          d.signals.splice(idx, 0, s);
          return s.id;
        });
        if (!r.ok) return false;
        app().ui.selectedSignals = [r.result];
        return true;
      },
    }]);
  }

  // ---------------- add clock / generator ----------------
  function addClock() {
    const d0 = doc();
    const tabs = ['clock', 'counter', 'pattern', 'analog'];
    let tab = 'clock';
    const tabBar = el('div', { class: 'tabs', role: 'tablist' });
    const panes = {};
    const name = el('input', { type: 'text', value: 'clk' + (d0.signals.some((s) => s.name === 'clk') ? d0.signals.filter((s) => s.kind === 'clock').length + 1 : '') });
    // clock pane
    const modeF = el('input', { type: 'radio', name: 'pmode', value: 'f', checked: true });
    const modeP = el('input', { type: 'radio', name: 'pmode', value: 'p' });
    const val = el('input', { type: 'text', value: '100', size: 8 });
    const unit = selectOf(['Hz', 'kHz', 'MHz', 'GHz'], 'MHz');
    const duty = el('input', { type: 'number', value: '50', min: 1, max: 99 });
    const initial = selectOf(['0', '1'], '0');
    const phase = el('input', { type: 'number', value: '0', step: 'any' });
    const start = el('input', { type: 'number', value: '0', min: 0, step: 1 });
    const stop = el('input', { type: 'number', value: '', min: 0, step: 1, placeholder: 'none' });
    const arrows = el('input', { type: 'checkbox' });
    const fitMsg = el('div', { class: 'note' });
    const fitBtns = el('div', { class: 'row-buttons' });
    let fitChoice = null; // 'fit' | 'round'
    const preview = el('div', { class: 'preview' });
    const setMode = () => {
      const units = modeF.checked ? ['Hz', 'kHz', 'MHz', 'GHz'] : U.TIME_UNITS;
      const cur = modeF.checked ? 'MHz' : d0.time.unit;
      unit.replaceChildren(...units.map((u) => { const o = el('option', { value: u }, u); if (u === cur) o.selected = true; return o; }));
      val.value = modeF.checked ? '100' : String(d0.time.step * 2);
      update();
    };
    modeF.addEventListener('change', setMode);
    modeP.addEventListener('change', setMode);
    panes.clock = el('div', {},
      el('div', { class: 'field' }, el('span', {}, 'Enter'), el('span', {}, el('label', {}, modeF, ' frequency '), el('label', {}, modeP, ' period'))),
      row('Value', el('span', { style: { display: 'flex', gap: '4px' } }, val, unit)),
      row('Duty cycle %', duty), row('Initial value', initial), row('Phase', phase, 'in the period’s time unit (shifts right)'),
      row('Start tick', start), row('Stop tick', stop, 'empty = runs to the end (gated clock otherwise)'),
      row('Edge arrows', arrows), fitMsg, fitBtns);
    // counter pane
    const cInit = el('input', { type: 'text', value: '0', size: 8 });
    const cStep = el('input', { type: 'number', value: '1' });
    const cWidth = el('input', { type: 'number', value: '8', min: 2, max: 4096 });
    const cRadix = selectOf(['hex', 'dec', 'bin', 'oct', 'sdec'], 'hex');
    const clocks = d0.signals.filter((s) => s.kind === 'clock' || s.kind === 'bit');
    const cRef = selectOf([['', '(every N ticks)']].concat(clocks.map((s) => [s.id, 'posedge of ' + s.name])), clocks.length ? clocks[0].id : '');
    const cEvery = el('input', { type: 'number', value: '2', min: 1, step: 1 });
    panes.counter = el('div', {}, row('Width', cWidth), row('Radix', cRadix), row('Initial', cInit), row('Step value', cStep), row('Count on', cRef), row('Every N ticks', cEvery, 'used when no clock is chosen'));
    // pattern pane
    const pKind = selectOf(['bit', 'bus'], 'bit');
    const pPat = el('input', { type: 'text', value: '0 1 1 0', size: 24 });
    const pEvery = el('input', { type: 'number', value: '1', min: 1, step: 1 });
    panes.pattern = el('div', {}, row('Kind', pKind), row('Pattern', pPat, 'space separated values, repeated'), row('Ticks per item', pEvery));
    // analog pane
    const aShape = selectOf([['sine', 'sine'], ['triangle', 'triangle'], ['square', 'square'], ['ramp', 'ramp'], ['expr', 'equation f(t)']], 'sine');
    // equation (R10): default is a sine with the same period as the sine default
    const aExpr = el('input', { type: 'text', size: 40, spellcheck: 'false', class: 'mono', value: '1.65 + 1.5*sin(2*pi*t/' + U.fmtNum(d0.time.step * 16) + ')' });
    const aTUnit = selectOf(U.TIME_UNITS, d0.time.unit);
    const aSpt = el('input', { type: 'number', value: '4', min: 1, max: 32, step: 1 });
    const aFit = el('input', { type: 'checkbox', checked: true });
    const exprHelp = el('span', {}, 't = time in the unit chosen below, tick = tick index. ',
      el('button', { type: 'button', class: 'link', onclick: () => exprHelpDialog() }, 'Functions…'));
    const aAmp = el('input', { type: 'number', value: '1.65', step: 'any' });
    const aOff = el('input', { type: 'number', value: '1.65', step: 'any' });
    const aPer = el('input', { type: 'text', value: String(d0.time.step * 16) + ' ' + d0.time.unit, size: 10 });
    const aPh = el('input', { type: 'number', value: '0', step: 'any' });
    const aMin = el('input', { type: 'number', value: '0', step: 'any' });
    const aMax = el('input', { type: 'number', value: '3.3', step: 'any' });
    const aUnit = el('input', { type: 'text', value: 'V', size: 4 });
    const shapeRows = [row('Period / freq', aPer, 'e.g. 80 ns or 12.5 MHz'), row('Amplitude', aAmp), row('Offset', aOff), row('Phase (deg)', aPh)];
    const exprRows = [row('f(t) =', aExpr), el('div', { class: 'note', style: { marginLeft: '118px' } }, exprHelp), row('t unit', aTUnit), row('Samples / tick', aSpt), row('Fit min/max to curve', aFit)];
    const syncShape = () => {
      const ex = aShape.value === 'expr';
      shapeRows.forEach((r) => { r.hidden = ex; });
      exprRows.forEach((r) => { r.hidden = !ex; });
      aMin.disabled = aMax.disabled = ex && aFit.checked;
    };
    aShape.addEventListener('change', syncShape);
    aFit.addEventListener('change', syncShape);
    panes.analog = el('div', {}, row('Shape', aShape), ...shapeRows, ...exprRows, row('Min / max', el('span', { style: { display: 'flex', gap: '4px' } }, aMin, aMax)), row('Unit', aUnit));
    syncShape();

    for (const t of tabs) {
      const b = el('button', { type: 'button', role: 'tab', onclick: () => { tab = t; showTab(); } }, t[0].toUpperCase() + t.slice(1));
      b.dataset.tab = t;
      tabBar.appendChild(b);
    }
    function showTab() {
      for (const b of tabBar.children) b.setAttribute('aria-pressed', b.dataset.tab === tab ? 'true' : 'false');
      for (const t of tabs) panes[t].hidden = t !== tab;
      if (tab === 'clock' && /^(sig|cnt|pat|wave)\d*$/.test(name.value)) name.value = 'clk';
      if (tab === 'counter' && /^(clk|pat|wave)\d*$/.test(name.value)) name.value = 'cnt';
      if (tab === 'pattern' && /^(clk|cnt|wave)\d*$/.test(name.value)) name.value = 'pat';
      if (tab === 'analog' && /^(clk|cnt|pat)\d*$/.test(name.value)) name.value = 'wave';
      update();
    }

    function clockGen() {
      const v = parseFloat(val.value);
      if (!(v > 0)) throw new Error('Enter a positive ' + (modeF.checked ? 'frequency' : 'period'));
      const du = parseFloat(duty.value);
      if (!(du > 0 && du < 100)) throw new Error('Duty cycle must be between 0 and 100 %');
      let period, pu;
      if (modeF.checked) { period = U.freqToPeriod(v * U.FREQ_SCALE[unit.value.toLowerCase()], d0.time.unit); pu = d0.time.unit; }
      else { period = v; pu = unit.value; }
      const st = stop.value === '' ? null : Math.round(+stop.value);
      return { type: 'clock', period, periodUnit: pu, duty: du / 100, initial: initial.value, phase: parseFloat(phase.value) || 0, startTick: Math.max(0, Math.round(+start.value || 0)), stopTick: st, idle: '0' };
    }

    function buildSignal(d) {
      if (tab === 'clock') {
        const s = M.createSignal(d, { kind: 'clock', name: name.value, gen: clockGen() });
        if (arrows.checked) s.props.edgeArrows = 'posedge';
        return s;
      }
      if (tab === 'counter') {
        const w = Math.round(+cWidth.value);
        if (!(w >= 2 && w <= 4096)) throw new Error('Width must be 2…4096');
        return M.createSignal(d, { kind: 'bus', name: name.value, width: w, radix: cRadix.value, gen: { type: 'counter', initial: cInit.value || '0', stepValue: Math.round(+cStep.value || 1), every: Math.max(1, Math.round(+cEvery.value || 1)), ref: cRef.value || null, edge: 'posedge', startTick: 0, stopTick: null } });
      }
      if (tab === 'pattern') {
        const pat = pPat.value.trim().split(/[\s,]+/).filter(Boolean);
        if (!pat.length) throw new Error('Enter at least one pattern value');
        if (pKind.value === 'bit' && !pat.every((p) => M.BIT_VALUES.includes(p))) throw new Error('Bit patterns use 0 1 x z h l');
        return M.createSignal(d, { kind: pKind.value, name: name.value, width: 8, radix: 'label', gen: { type: 'pattern', pattern: pat, every: Math.max(1, Math.round(+pEvery.value || 1)), startTick: 0, stopTick: null } });
      }
      if (aShape.value === 'expr') {
        TP.expr.compile(aExpr.value); // throws with a column on error
        const gen = { type: 'expr', expr: aExpr.value.trim(), tUnit: aTUnit.value, samplesPerTick: Math.max(1, Math.min(32, Math.round(+aSpt.value || 4))) };
        const s = M.createSignal(d, { kind: 'analog', name: name.value, analog: { min: +aMin.value, max: +aMax.value, unit: aUnit.value, interp: 'linear', rowScale: 3 }, gen, values: [] });
        const pts = TP.generators.expand(s, d);
        if (!pts.length) throw new Error('The equation gives no finite values in this time range');
        if (aFit.checked) Object.assign(s.analog, TP.generators.niceRange(pts));
        else if (!(+aMax.value > +aMin.value)) throw new Error('Max must be above min');
        return s;
      }
      const per = U.parsePeriod(aPer.value, d.time.unit);
      if (per == null) throw new Error('Enter a period (80 ns) or frequency (12.5 MHz)');
      if (!(+aMax.value > +aMin.value)) throw new Error('Max must be above min');
      return M.createSignal(d, { kind: 'analog', name: name.value, analog: { min: +aMin.value, max: +aMax.value, unit: aUnit.value, interp: aShape.value === 'sine' ? 'smooth' : 'linear', rowScale: 3 },
        gen: { type: aShape.value, amplitude: +aAmp.value, offset: +aOff.value, period: per, periodUnit: d.time.unit, phaseDeg: +aPh.value || 0, samplesPerTick: 4 } });
    }

    function update() {
      fitMsg.textContent = '';
      fitBtns.replaceChildren();
      let tmp;
      try {
        tmp = M.clone(doc());
        tmp.signals = [];
        tmp.gaps = []; tmp.annotations = []; tmp.groups = [];
        tmp.meta.title = '';
        tmp.time.ticks = Math.min(tmp.time.ticks, 64);
        if (tab === 'counter' && cRef.value) { const ref = M.findSignal(doc(), cRef.value); if (ref) tmp.signals.push(M.clone(ref)); }
        const s = buildSignal(tmp);
        s.name = s.name || 'preview';
        tmp.signals.push(s);
        if (tab === 'clock') {
          const f = TP.generators.gridFit(s.gen, doc().time);
          if (f.fits) { fitMsg.textContent = 'High/low: ' + (s.gen.initial === '1' ? f.initR + ' / ' + f.otherR : f.otherR + ' / ' + f.initR) + ' ticks at step ' + U.fmtNum(d0.time.step) + ' ' + d0.time.unit; fitChoice = null; }
          else {
            const step = TP.generators.fitStep(doc(), [s.gen]);
            fitMsg.textContent = f.message + '. ';
            fitMsg.style.color = 'var(--warn)';
            if (step) fitBtns.appendChild(el('button', { type: 'button', 'aria-pressed': fitChoice === 'fit' ? 'true' : 'false', onclick: () => { fitChoice = 'fit'; update(); } }, '(a) Change step to ' + U.fmtNum(step) + ' ' + d0.time.unit));
            fitBtns.appendChild(el('button', { type: 'button', 'aria-pressed': fitChoice !== 'fit' ? 'true' : 'false', onclick: () => { fitChoice = 'round'; update(); } }, '(b) Round to whole ticks'));
          }
        }
      } catch (e) {
        preview.replaceChildren(el('div', { class: 'err', style: { padding: '6px' } }, e.message));
        return;
      }
      try {
        const r = TP.renderer.renderExport(M.normalize(tmp), { include: { title: false, names: true, annotations: false }, tickWidth: Math.max(6, Math.min(24, 520 / tmp.time.ticks)) });
        preview.replaceChildren(TP.svg.toDOM(r.svg));
      } catch (e) { preview.replaceChildren(el('div', {}, e.message)); }
    }
    for (const i of [val, unit, duty, initial, phase, start, stop, arrows, cInit, cStep, cWidth, cRadix, cRef, cEvery, pKind, pPat, pEvery, aShape, aAmp, aOff, aPer, aPh, aMin, aMax, aUnit, aExpr, aTUnit, aSpt, aFit]) {
      i.addEventListener('input', update);
      i.addEventListener('change', update);
    }
    const body = el('div', {}, tabBar, row('Name', name), panes.clock, panes.counter, panes.pattern, panes.analog, el('div', { class: 'note' }, 'Preview'), preview);
    showTab();
    dialog('Add clock / generator', body, [{
      label: 'Add', primary: true,
      fn: () => {
        const r = app().store.apply('Add ' + tab, (d) => {
          const s = buildSignal(d);
          if (tab === 'clock' && fitChoice === 'fit') {
            const step = TP.generators.fitStep(d, [s.gen]);
            if (step) TP.generators.changeStep(d, step, 'physical');
          }
          d.signals.splice(insertIndex(d), 0, s);
          return s.id;
        });
        if (!r.ok) return false;
        app().ui.selectedSignals = [r.result];
        const mis = TP.generators.misfitClocks(doc());
        if (mis.length) TP.toast.toast('Clocks that do not fit the grid (rounded): ' + mis.map((m) => m.signal.name).join(', '), { type: 'warn' }); // AC-3.6
        return true;
      },
    }], { cls: 'wide' });
  }

  // ---------------- export (§10.1) ----------------
  function exportDialog() {
    const ui = app().ui;
    const d0 = doc();
    const fmt = selectOf([['png', 'PNG image'], ['svg', 'SVG vector'], ['jpg', 'JPG image'], ['pdf', 'PDF document'], ['wavedrom', 'WaveDrom JSON'], ['vcd', 'VCD (value change dump)'], ['json', 'TimingPad JSON']], app().lastExport || 'png');
    const range = selectOf([['all', 'Whole diagram'], ['sel', 'Selected ticks and signals']], 'all');
    if (!ui.selection) range.querySelector('[value=sel]').disabled = true;
    const scale = selectOf([['1', '1×'], ['2', '2×'], ['3', '3×'], ['4', '4×']], '2');
    const bg = selectOf([['white', 'White'], ['transparent', 'Transparent (PNG/SVG)'], ['theme', 'Theme background']], 'white');
    const theme = selectOf([['light', 'Light (default)'], ['screen', 'As shown on screen']], 'light');
    const inc = {};
    const incBox = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 12px' } });
    for (const k of ['title', 'axis', 'grid', 'names', 'annotations']) {
      inc[k] = el('input', { type: 'checkbox', checked: true });
      incBox.appendChild(el('label', {}, inc[k], ' ' + k));
    }
    const pdfPage = selectOf([['fit', 'Fit diagram'], ['a4', 'A4 landscape'], ['letter', 'Letter landscape']], 'fit');
    const wd = {
      compactClocks: el('input', { type: 'checkbox', checked: true }),
      tickNumbers: el('input', { type: 'checkbox' }),
      prefixNumbers: el('input', { type: 'checkbox' }),
      gapsAsSlot: el('input', { type: 'checkbox' }),
      footer: el('input', { type: 'checkbox' }),
    };
    const busColors = selectOf([['none', '= (plain)'], ['cycle', '2–9 cycling'], ['match', '2–9 by value']], 'none');
    const analog = selectOf([['bus', 'Sampled bus'], ['omit', 'Leave out']], 'bus');
    const hscale = selectOf(['1', '2', '3', '4'], String(Math.max(1, Math.min(4, Math.round(d0.view.tickWidth / 20)))));
    const imgSet = el('fieldset', {}, el('legend', {}, 'Image'), row('Range', range), row('Scale', scale), row('Background', bg), row('Theme', theme), row('PDF page', pdfPage), row('Include', incBox));
    const wdSet = el('fieldset', {}, el('legend', {}, 'WaveDrom'),
      row('Compact clocks', wd.compactClocks), row('Tick numbers', wd.tickNumbers), row('Prefix numbers', wd.prefixNumbers),
      row('Gaps as extra slot', wd.gapsAsSlot, 'In WaveDrom, each gap takes the place of one tick unless this is on.'),
      row('Step in footer', wd.footer), row('Bus colors', busColors), row('Analog signals', analog), row('hscale', hscale));
    const summary = el('ul', { class: 'summary' });
    const sync = () => {
      const f = fmt.value;
      imgSet.hidden = !['png', 'svg', 'jpg', 'pdf'].includes(f);
      wdSet.hidden = f !== 'wavedrom';
      scale.closest('label').hidden = !['png', 'jpg'].includes(f);
      pdfPage.closest('label').hidden = f !== 'pdf';
      summary.replaceChildren();
    };
    fmt.addEventListener('change', sync);
    const opts = () => ({
      format: fmt.value,
      range: range.value === 'sel' && ui.selection ? { from: ui.selection.from, to: ui.selection.to } : null,
      signalIds: range.value === 'sel' && ui.selection ? ui.selection.signals : null,
      scale: +scale.value, background: bg.value, theme: theme.value === 'screen' ? d0.view.theme : 'light',
      include: Object.fromEntries(Object.entries(inc).map(([k, v]) => [k, v.checked])),
      pdfPage: pdfPage.value,
      wavedrom: { compactClocks: wd.compactClocks.checked, tickNumbers: wd.tickNumbers.checked, prefixNumbers: wd.prefixNumbers.checked, gapsAsSlot: wd.gapsAsSlot.checked, footer: wd.footer.checked, busColors: busColors.value, analog: analog.value, hscale: +hscale.value },
    });
    const show = (lines) => summary.replaceChildren(...(lines.length ? lines : ['Nothing was dropped or changed.']).map((l) => el('li', {}, l)));
    const body = el('div', {}, row('Format', fmt), imgSet, wdSet, el('div', { class: 'note' }, 'Export summary'), summary);
    sync();
    dialog('Export', body, [
      { label: 'Copy to clipboard', closes: false, fn: async () => { app().lastExport = fmt.value; const r = await TP.imageExport.run(doc(), opts(), 'copy'); show(r.summary); return false; } },
      { label: 'Download', primary: true, closes: false, fn: async () => { app().lastExport = fmt.value; const r = await TP.imageExport.run(doc(), opts(), 'download'); show(r.summary); TP.toast.toast('Exported ' + r.name + (r.summary.length ? ' (' + r.summary.length + ' note(s))' : '')); return false; } },
    ], { closeLabel: 'Close' });
  }

  // ---------------- import (§8.4 WaveDrom, §8.5 analog CSV) ----------------
  /** opts: { tab: 'wavedrom'|'csv', csv: text, name: file name, target: analog signal id } */
  function importDialog(opts) {
    opts = opts || {};
    let tab = opts.tab || (opts.csv != null ? 'csv' : 'wavedrom');
    const tabBar = el('div', { class: 'tabs', role: 'tablist' });
    // --- WaveDrom pane ---
    const ta = el('textarea', { placeholder: "Paste WaveDrom JSON here, e.g.\n{ signal: [ { name: 'clk', wave: 'p.....' } ] }", spellcheck: 'false' });
    const keepWeak = el('input', { type: 'checkbox' });
    const file = el('button', { type: 'button', onclick: async () => { const f = await TP.project.pickFile(); if (f) ta.value = f.text; } }, 'Choose file…');
    const wdPane = el('div', {}, ta, el('div', { class: 'row-buttons' }, file, el('label', {}, keepWeak, ' keep h/l as weak values')),
      el('p', { class: 'note' }, 'Relaxed syntax (unquoted keys, single quotes, comments) is accepted. TimingPad files can be opened here too.'));
    // --- CSV pane (R11) ---
    const d0 = doc();
    const cta = el('textarea', { placeholder: 'Paste time,value rows, e.g.\ntime [ns], vout [V]\n0, 0\n12.5, 1.2\n40, 3.3\n\nComma, semicolon, tab or space separated. # comments are skipped.', spellcheck: 'false', style: { minHeight: '130px' } });
    if (opts.csv != null) cta.value = opts.csv;
    const info = el('div', { class: 'note' });
    const cTime = el('select', {});
    const cVal = el('select', {});
    const cUnit = selectOf([['auto', 'auto']].concat(U.TIME_UNITS.map((u) => [u, u])), 'auto');
    const cName = el('input', { type: 'text', value: '' });
    const cVUnit = el('input', { type: 'text', value: '', size: 5 });
    const cInterp = selectOf(['linear', 'step', 'smooth'], 'linear');
    const cExtend = el('input', { type: 'checkbox', checked: true });
    const cFit = el('input', { type: 'checkbox', checked: true });
    const analogs = d0.signals.filter((x) => x.kind === 'analog');
    const cTarget = selectOf([['new', 'New analog signal(s)']].concat(analogs.map((x) => [x.id, 'Replace points of ' + x.name])), opts.target && analogs.some((x) => x.id === opts.target) ? opts.target : 'new');
    const cPreview = el('div', { class: 'preview' });
    const cFile = el('button', { type: 'button', onclick: async () => { const f = await TP.project.pickFile('.csv,.tsv,.txt,.dat,.prn,text/csv,text/plain'); if (f) { cta.value = f.text; if (!cName.value) cName.value = f.name.replace(/\.[^.]+$/, ''); reparse(); } } }, 'Choose file…');
    let parsed = null;
    const csvPane = el('div', {}, cta, el('div', { class: 'row-buttons' }, cFile), info,
      row('Time column', cTime), row('Value column', cVal), row('Time unit', cUnit, 'auto = from the header, else ' + d0.time.unit),
      row('Into', cTarget), row('Name', cName), row('Value unit', cVUnit), row('Interpolation', cInterp),
      row('Extend time range', cExtend, 'grow the diagram to fit the data'), row('Fit min/max', cFit),
      el('div', { class: 'note' }, 'Preview'), cPreview);
    if (opts.name) cName.value = String(opts.name).replace(/\.[^.]+$/, '');

    function reparse() {
      parsed = null;
      cTime.replaceChildren(); cVal.replaceChildren();
      if (!cta.value.trim()) { info.textContent = ''; cPreview.replaceChildren(); return; }
      try { parsed = TP.csvImport.parse(cta.value); } catch (e) { info.textContent = e.message; info.style.color = 'var(--warn)'; cPreview.replaceChildren(); return; }
      info.style.color = '';
      info.textContent = parsed.rows + ' rows × ' + parsed.columns.length + ' columns' + (parsed.skipped ? ', ' + parsed.skipped + ' line(s) skipped' : '') + (parsed.timeUnit ? ' · time unit from header: ' + parsed.timeUnit : '');
      parsed.headers.forEach((h, i) => cTime.appendChild(el('option', { value: i }, h)));
      parsed.headers.forEach((h, i) => { if (i > 0) cVal.appendChild(el('option', { value: i }, h)); });
      if (parsed.columns.length > 2) cVal.appendChild(el('option', { value: 'all' }, 'all value columns (one signal each)'));
      syncNames();
      update();
    }
    function valueCols() {
      const t = +cTime.value;
      if (cVal.value === 'all') return parsed.columns.map((_, i) => i).filter((i) => i !== t);
      return [+cVal.value];
    }
    function syncNames() {
      if (!parsed) return;
      const c = valueCols()[0];
      if (!cName.dataset.touched) cName.value = TP.csvImport.baseName(parsed.headers[c]) || cName.value || 'vin';
      if (!cVUnit.dataset.touched) cVUnit.value = parsed.units[c] || '';
    }
    cName.addEventListener('input', () => { cName.dataset.touched = '1'; });
    cVUnit.addEventListener('input', () => { cVUnit.dataset.touched = '1'; });

    /** Applies the CSV to a document copy. Returns { ids, notes }. */
    function applyCsv(d) {
      if (!parsed) throw new Error('Paste or choose a CSV file first');
      const tcol = +cTime.value;
      const tUnit = cUnit.value !== 'auto' ? cUnit.value : (parsed.timeUnit || d.time.unit);
      const cols = valueCols();
      if (cols.some((c) => c === tcol)) throw new Error('Pick different time and value columns');
      const notes = [];
      const ids = [];
      // extend once for the longest column
      if (cExtend.checked) {
        let need = d.time.ticks;
        for (const c of cols) need = Math.max(need, TP.csvImport.toPoints(d, parsed.columns[tcol], parsed.columns[c], { tUnit, extend: true }).ticksNeeded);
        if (need > d.time.ticks) { notes.push('Time range extended to ' + need + ' ticks'); d.time.ticks = need; }
      }
      cols.forEach((c, k) => {
        const r = TP.csvImport.toPoints(d, parsed.columns[tcol], parsed.columns[c], { tUnit });
        if (!r.points.length) throw new Error('No points of "' + parsed.headers[c] + '" fall inside the time range (check the time unit)');
        notes.push(...TP.csvImport.summary(parsed, r, tUnit, cUnit.value === 'auto' && !!parsed.timeUnit).map((m) => (cols.length > 1 ? parsed.headers[c] + ': ' : '') + m));
        const range = TP.generators.niceRange(r.points);
        let s;
        if (cTarget.value !== 'new' && k === 0) {
          s = M.findSignal(d, cTarget.value);
          s.gen = null;
          s.values = r.points;
          s.analog = Object.assign({}, s.analog, { interp: cInterp.value }, cFit.checked ? range : {}, cVUnit.value ? { unit: cVUnit.value } : {});
        } else {
          const nm = cols.length > 1 ? (TP.csvImport.baseName(parsed.headers[c]) || cName.value + k) : (cName.value || 'vin');
          s = M.createSignal(d, { kind: 'analog', name: nm, values: r.points,
            analog: Object.assign({ min: 0, max: 1, unit: cols.length > 1 ? (parsed.units[c] || '') : cVUnit.value, interp: cInterp.value, rowScale: 3 }, cFit.checked ? range : {}) });
          if (!cFit.checked && !(s.analog.max > s.analog.min)) Object.assign(s.analog, range);
          d.signals.splice(insertIndex(d) + k, 0, s);
        }
        ids.push(s.id);
      });
      return { ids, notes };
    }

    function update() {
      if (!parsed) return;
      try {
        const tmp = M.clone(doc());
        tmp.annotations = []; tmp.groups = []; tmp.meta.title = '';
        tmp.signals.forEach((x) => { x.group = null; });
        const r = applyCsv(tmp);
        tmp.signals = tmp.signals.filter((x) => r.ids.includes(x.id)).slice(0, 3);
        const out = TP.renderer.renderExport(M.normalize(tmp), { include: { title: false, names: true, annotations: false }, tickWidth: Math.max(2, Math.min(24, 520 / tmp.time.ticks)) });
        cPreview.replaceChildren(TP.svg.toDOM(out.svg));
        info.title = r.notes.join('\n');
      } catch (e) { cPreview.replaceChildren(el('div', { class: 'err', style: { padding: '6px' } }, e.message)); }
    }
    let timer = null;
    cta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(reparse, 250); });
    for (const i of [cUnit, cInterp, cExtend, cFit, cTarget]) i.addEventListener('change', update);
    cTime.addEventListener('change', () => { syncNames(); update(); });
    cVal.addEventListener('change', () => { syncNames(); update(); });

    const panes = { wavedrom: wdPane, csv: csvPane };
    for (const [t, label] of [['wavedrom', 'WaveDrom JSON'], ['csv', 'Analog CSV (t, value)']]) {
      const b = el('button', { type: 'button', role: 'tab', onclick: () => { tab = t; show(); } }, label);
      b.dataset.tab = t;
      tabBar.appendChild(b);
    }
    function show() {
      for (const b of tabBar.children) b.setAttribute('aria-pressed', b.dataset.tab === tab ? 'true' : 'false');
      wdPane.hidden = tab !== 'wavedrom';
      csvPane.hidden = tab !== 'csv';
    }
    show();
    if (cta.value) reparse();

    dialog('Import', el('div', {}, tabBar, wdPane, csvPane), [{
      label: 'Import', primary: true,
      fn: () => {
        if (tab === 'csv') {
          let notes = [];
          const r = app().store.apply('Import CSV', (d) => { const x = applyCsv(d); notes = x.notes; return x.ids; });
          if (!r.ok) return false;
          app().ui.selectedSignals = r.result;
          TP.toast.toast('Imported analog data:\n• ' + notes.join('\n• '), { timeout: 8000 });
          return true;
        }
        const text = ta.value.trim();
        if (!text) throw new Error('Paste some WaveDrom JSON first');
        let parsedJ;
        try { parsedJ = TP.relaxedJson.parse(text); } catch (e) { throw new Error('Cannot read the text: ' + e.message); }
        if (TP.schema.detect(parsedJ) === 'timingpad') return app().openText(JSON.stringify(parsedJ));
        const r = TP.wavedromImport.importWaveDrom(parsedJ, { keepWeak: keepWeak.checked });
        app().store.load(r.doc, 'Import WaveDrom');
        TP.project.forgetHandle();
        TP.toast.toast('Imported ' + r.doc.signals.length + ' signal(s), ' + r.doc.time.ticks + ' ticks' + (r.summary.length ? ':\n• ' + r.summary.join('\n• ') : ''), { timeout: 8000 });
        setTimeout(() => app().actions.zoomFit(), 0);
        return true;
      },
    }], { cls: 'wide' });
  }

  // ---------------- equation help (R10) ----------------
  function exprHelpDialog() {
    const F = Object.keys(TP.expr.FUNCS);
    const body = el('div', { style: { maxWidth: '560px' } },
      el('p', {}, 'Variables: ', el('b', {}, 't'), ' (time, including skipped gap time, in the chosen unit), ', el('b', {}, 'tick'), ' (tick index). Constants: pi, e, tau.'),
      el('p', {}, 'Operators: + − * / % ^ (power), comparisons < <= > >= == !=, && ||, and cond ? a : b. Implicit multiplication works: 2pi, 3t.'),
      el('p', {}, 'Functions: ', el('span', { class: 'mono' }, F.join(', '))),
      el('p', { class: 'note' }, 'sq(x[,duty]), tri(x), saw(x) are period-1 waves in −1…1; step(x) is 1 for x ≥ 0; pulse(x, start, width).'),
      el('h4', {}, 'Examples'),
      el('table', { class: 'keys' }, ...[
        ['1.65 + 1.5*sin(2*pi*t/80)', 'sine around 1.65 V, period 80'],
        ['3.3*(1 - exp(-t/20))', 'RC charging, τ = 20'],
        ['t < 40 ? 0 : 3.3*(1 - exp(-(t-40)/15))', 'step response starting at t = 40'],
        ['1.65 + 1.5*tri(t/100)', 'triangle, period 100'],
        ['clamp(0.05*t, 0, 3.3)', 'ramp that saturates'],
        ['sin(2pi*t/50) * exp(-t/200)', 'damped oscillation'],
      ].map(([a, b]) => el('tr', {}, el('td', {}, el('code', {}, a)), el('td', {}, b)))));
    dialog('Equation help', body, [], { closeLabel: 'Close' });
  }

  // ---------------- help ----------------
  const KEYS = [
    ['0 1 x z h l', 'Set the bit value at the hover tick or selection'], ['Enter / double-click', 'Edit bus value (Tab = next segment, ! = re-assert)'],
    ['P / S / M', 'Paint / Select / Measure tool'], ['G', 'Add a gap at the hovered boundary'], ['C / N', 'Add clock / signal dialog'],
    ['Ctrl+Z / Ctrl+Y', 'Undo / Redo (also Ctrl+Shift+Z)'], ['Ctrl+C / X / V', 'Copy / Cut / Paste a range'], ['Ctrl+D', 'Duplicate signal'],
    ['Delete', 'Delete the selection'], ['I', 'Invert bits in the selection'], ['Shift+← / →', 'Shift the selected range by one tick'],
    ['Ctrl+I / Ctrl+Shift+I', 'Insert / delete ticks'], ['Alt+↑ / Alt+↓', 'Move signal up / down'], ['Alt (while editing)', 'Turn snapping off'],
    ['Ctrl+wheel, + / −', 'Zoom time'], ['Alt+= / Alt+−', 'Bigger / smaller diagram text'], ['Ctrl+S / Ctrl+O', 'Save / Open'], ['Ctrl+E', 'Export dialog'], ['Esc', 'Cancel / clear selection'], ['?', 'This help'],
  ];
  function help() {
    const t = el('table', { class: 'keys' });
    for (const [k, v] of KEYS) t.appendChild(el('tr', {}, el('td', {}, el('kbd', {}, k)), el('td', {}, v)));
    dialog('Keyboard shortcuts', el('div', {}, t, el('p', { class: 'note' }, 'Shortcuts are off while a text field has focus. Files: drag a .timingpad.json or WaveDrom .json onto the window to open it.')), [], { closeLabel: 'Close' });
  }

  TP.dialogs = { addSignal, addClock, exportDialog, importDialog, help, dialog, KEYS, exprHelpDialog };
})(typeof globalThis !== 'undefined' ? globalThis : this);
