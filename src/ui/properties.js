// §6, §7.5 — properties panel for the current selection, built from the
// registry for props (AC-5.1, AC-5.6), plus generator, analog, gap,
// annotation and document settings.
(function (root) {
  const TP = root.TP;
  const M = TP.model;
  const R = TP.registry;
  const U = TP.units;
  const { el, $ } = TP.dom;
  let lastKey = '';

  const app = () => TP.app;
  const doc = () => app().store.doc;
  const apply = (label, fn) => app().store.apply(label, fn);

  // ---- small field builders (commit on change = Enter or blur) ----
  function field(label, input, help) {
    // long help goes into a tooltip to keep the panel compact
    const long = help && help.length > 48;
    return el('label', { class: 'field', title: help || null }, el('span', {}, label + (long ? ' ⓘ' : '')), input, help && !long ? el('span', { class: 'help' }, help) : null);
  }
  function text(key, value, onCommit, attrs) {
    const i = el('input', Object.assign({ type: 'text', value: value == null ? '' : String(value), 'data-key': key }, attrs || {}));
    i.addEventListener('change', () => onCommit(i.value));
    return i;
  }
  function num(key, value, onCommit, attrs) {
    const i = el('input', Object.assign({ type: 'number', value: value == null ? '' : String(value), 'data-key': key, step: 'any' }, attrs || {}));
    i.addEventListener('change', () => {
      if (i.value === '' && attrs && attrs.allowEmpty) { onCommit(null); return; }
      const v = parseFloat(i.value);
      if (!isFinite(v)) { i.classList.add('bad'); return; }
      onCommit(v);
    });
    return i;
  }
  function select(key, value, options, onCommit) {
    const s = el('select', { 'data-key': key });
    for (const o of options) {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      const opt = el('option', { value: v }, l);
      if (String(v) === String(value == null ? '' : value)) opt.selected = true;
      s.appendChild(opt);
    }
    s.addEventListener('change', () => onCommit(s.value));
    return s;
  }
  function check(key, value, onCommit) {
    const c = el('input', { type: 'checkbox', checked: !!value, 'data-key': key });
    c.addEventListener('change', () => onCommit(c.checked));
    return c;
  }
  function color(key, value, onCommit) {
    const c = el('input', { type: 'color', value: value || '#2a6fdb', 'data-key': key });
    c.addEventListener('change', () => onCommit(c.value));
    return c;
  }

  // ---- registry-driven controls (AC-5.1) ----
  function propControl(d, sigs) {
    const ids = sigs.map((s) => s.id);
    const first = sigs[0];
    const val = R.get(first, d.key);
    const set = (v) => apply('Set ' + d.label, (dd) => ids.forEach((id) => R.set(M.findSignal(dd, id), d.key, v)));
    const key = 'prop.' + d.key;
    if (d.type === 'enum') return field(d.label, select(key, val, d.options, set), d.help);
    if (d.type === 'bool') return field(d.label, check(key, val, set), d.help);
    if (d.type === 'number') return field(d.label, num(key, val, set, { min: d.min, max: d.max, step: d.step || 'any' }), d.help);
    if (d.type === 'text') return field(d.label, text(key, val, (v) => set(v === '' ? null : v), { placeholder: d.placeholder || '' }), d.help);
    if (d.type === 'signal') {
      const opts = [['', '(first clock)']].concat(doc().signals.filter((s) => !ids.includes(s.id) && (s.kind === 'clock' || s.kind === 'bit')).map((s) => [s.id, s.name]));
      return field(d.label, select(key, val || '', opts, (v) => set(v || null)), d.help);
    }
    if (d.type === 'object') {
      const box = el('div', {});
      box.appendChild(field(d.label, check(key + '.on', !!val, (on) => set(on ? Object.fromEntries(d.fields.map((f) => [f.key, f.default])) : null)), d.help));
      if (val) {
        for (const f of d.fields) {
          const cur = val[f.key];
          const setF = (v) => apply('Set ' + d.label, (dd) => ids.forEach((id) => { const s = M.findSignal(dd, id); const o = Object.assign({}, R.get(s, d.key) || {}); o[f.key] = v; R.set(s, d.key, o); }));
          box.appendChild(f.type === 'enum' ? field('· ' + f.label, select(key + '.' + f.key, cur, f.options, setF)) : field('· ' + f.label, num(key + '.' + f.key, cur, setF, { min: f.min, step: f.step || 'any' })));
        }
      }
      return box;
    }
    return null;
  }

  function registrySections(sigs) {
    const kinds = new Set(sigs.map((s) => s.kind));
    const defs = R.all().filter((d) => [...kinds].every((k) => d.appliesTo.includes(k)));
    const out = [];
    for (const g of R.GROUPS) {
      const ds = defs.filter((d) => d.group === g.id);
      if (!ds.length) continue;
      out.push(el('h4', {}, g.label));
      for (const d of ds) out.push(propControl(d, sigs));
    }
    return out;
  }

  // ---- generator section ----
  function periodText(g) {
    const hz = U.periodToFreq(g.period, g.periodUnit);
    return U.fmtNum(g.period) + ' ' + g.periodUnit + '  (' + U.formatFreq(hz) + ')';
  }

  function genSection(sig) {
    const g = sig.gen;
    const out = [el('h4', {}, 'Generator: ' + g.type)];
    const setG = (patch, label) => apply(label || 'Edit generator', (d) => Object.assign(M.findSignal(d, sig.id).gen, patch));
    const periodField = () => field('Period / freq', text('gen.period', periodText(g), (v) => {
      const p = U.parsePeriod(v, g.periodUnit);
      if (p == null) { TP.toast.toast('Enter a period (10 ns) or frequency (100 MHz)', { type: 'error' }); app().render(); return; }
      setG({ period: p });
    }), 'e.g. 10 ns or 100 MHz');
    if (g.type === 'clock') {
      out.push(periodField());
      out.push(field('Duty %', num('gen.duty', U.clean(g.duty * 100), (v) => { if (v <= 0 || v >= 100) { TP.toast.toast('Duty must be between 0 and 100 %', { type: 'error' }); return; } setG({ duty: v / 100 }); }, { min: 1, max: 99 })));
      out.push(field('Initial', select('gen.initial', g.initial, ['0', '1'], (v) => setG({ initial: v }))));
      out.push(field('Phase (' + g.periodUnit + ')', num('gen.phase', g.phase || 0, (v) => setG({ phase: v }))));
      out.push(field('Start tick', num('gen.startTick', g.startTick || 0, (v) => setG({ startTick: Math.max(0, Math.round(v)) }), { min: 0, step: 1 })));
      out.push(field('Stop tick', num('gen.stopTick', g.stopTick, (v) => setG({ stopTick: v == null ? null : Math.round(v) }), { min: 0, step: 1, allowEmpty: true, placeholder: 'none' })));
      out.push(field('Idle value', select('gen.idle', g.idle || '0', ['0', '1', 'x', 'z'], (v) => setG({ idle: v }))));
      const fit = TP.generators.gridFit(g, doc().time);
      if (!fit.fits) {
        const step = TP.generators.fitStep(doc());
        out.push(el('div', { class: 'help', style: { color: 'var(--warn)' } }, fit.message + ' — rounded to whole ticks.'));
        if (step) out.push(el('button', { onclick: () => apply('Fit step to clocks', (d) => TP.generators.changeStep(d, step, 'physical')) }, 'Fit step to ' + U.fmtNum(step) + ' ' + doc().time.unit));
      } else out.push(el('div', { class: 'help' }, 'High/low: ' + fit.initR + ' / ' + fit.otherR + ' ticks'));
    } else if (g.type === 'counter') {
      out.push(field('Initial', text('gen.initial', g.initial || '0', (v) => setG({ initial: v }))));
      out.push(field('Step value', num('gen.stepValue', g.stepValue == null ? 1 : g.stepValue, (v) => setG({ stepValue: Math.round(v) }))));
      const clocks = [['', '(every N ticks)']].concat(doc().signals.filter((s) => s.id !== sig.id && (s.kind === 'clock' || s.kind === 'bit')).map((s) => [s.id, 'edges of ' + s.name]));
      out.push(field('Count on', select('gen.ref', g.ref || '', clocks, (v) => setG({ ref: v || null }))));
      if (g.ref) out.push(field('Edge', select('gen.edge', g.edge || 'posedge', ['posedge', 'negedge', 'bothedges'], (v) => setG({ edge: v }))));
      else out.push(field('Every N ticks', num('gen.every', g.every || 1, (v) => setG({ every: Math.max(1, Math.round(v)) }), { min: 1, step: 1 })));
      out.push(field('Start tick', num('gen.startTick', g.startTick || 0, (v) => setG({ startTick: Math.max(0, Math.round(v)) }), { min: 0, step: 1 })));
      out.push(field('Stop tick', num('gen.stopTick', g.stopTick, (v) => setG({ stopTick: v == null ? null : Math.round(v) }), { allowEmpty: true, step: 1 })));
    } else if (g.type === 'pattern') {
      out.push(field('Pattern', text('gen.pattern', (g.pattern || []).join(' '), (v) => setG({ pattern: v.trim().split(/[\s,]+/).filter(Boolean) })), 'space separated, e.g. 0 1 1 0'));
      out.push(field('Ticks per item', num('gen.every', g.every || 1, (v) => setG({ every: Math.max(1, Math.round(v)) }), { min: 1, step: 1 })));
      out.push(field('Start tick', num('gen.startTick', g.startTick || 0, (v) => setG({ startTick: Math.max(0, Math.round(v)) }), { min: 0, step: 1 })));
      out.push(field('Stop tick', num('gen.stopTick', g.stopTick, (v) => setG({ stopTick: v == null ? null : Math.round(v) }), { allowEmpty: true, step: 1 })));
    } else if (g.type === 'expr') {
      out.push(field('Shape', select('gen.type', g.type, analogShapes(), (v) => setShape(sig, v))));
      const exprIn = text('gen.expr', g.expr || '', (v) => {
        const err = TP.expr.check(v);
        if (err) { exprIn.classList.add('bad'); TP.toast.toast('Equation: ' + err, { type: 'error', timeout: 6000 }); return; }
        setG({ expr: v.trim() }, 'Edit equation');
      }, { class: 'mono', spellcheck: 'false' });
      out.push(field('f(t) =', exprIn));
      out.push(el('div', { class: 'help' }, 't = time in the unit below, tick = tick index. ', el('button', { class: 'link', onclick: () => TP.dialogs.exprHelpDialog() }, 'Functions…')));
      out.push(field('t unit', select('gen.tUnit', g.tUnit || doc().time.unit, U.TIME_UNITS, (v) => setG({ tUnit: v }))));
      out.push(field('Samples / tick', num('gen.samplesPerTick', g.samplesPerTick || 4, (v) => setG({ samplesPerTick: Math.max(1, Math.min(32, Math.round(v))) }), { min: 1, max: 32, step: 1 })));
    } else {
      out.push(field('Shape', select('gen.type', g.type, analogShapes(), (v) => setShape(sig, v))));
      out.push(periodField());
      out.push(field('Amplitude', num('gen.amplitude', g.amplitude, (v) => setG({ amplitude: v }))));
      out.push(field('Offset', num('gen.offset', g.offset || 0, (v) => setG({ offset: v }))));
      out.push(field('Phase (deg)', num('gen.phaseDeg', g.phaseDeg || 0, (v) => setG({ phaseDeg: v }))));
      out.push(field('Samples / tick', num('gen.samplesPerTick', g.samplesPerTick || 4, (v) => setG({ samplesPerTick: Math.max(1, Math.min(32, Math.round(v))) }), { min: 1, max: 32, step: 1 })));
    }
    out.push(el('div', { class: 'row-buttons' }, el('button', { onclick: () => app().actions.detach(sig.id), title: 'Write the generated values into the signal so they can be edited by hand' }, 'Detach (edit by hand)')));
    return out;
  }

  function analogShapes() { return [['sine', 'sine'], ['triangle', 'triangle'], ['square', 'square'], ['ramp', 'ramp'], ['expr', 'equation f(t)']]; }

  /** Switching to/from an equation keeps the curve roughly the same. */
  function setShape(sig, type) {
    apply('Generator shape', (d) => {
      const s = M.findSignal(d, sig.id);
      const g = s.gen;
      if (type === 'expr' && g.type !== 'expr') {
        const P = U.fmtNum(U.convert(g.period || 1, g.periodUnit || d.time.unit, d.time.unit));
        const A = U.fmtNum(g.amplitude == null ? 1 : g.amplitude), O = U.fmtNum(g.offset || 0);
        const ph = g.phaseDeg ? ' + ' + U.fmtNum(g.phaseDeg / 360) : '';
        const f = { sine: 'sin(2*pi*(t/' + P + ph + '))', triangle: 'tri(t/' + P + ph + ')', square: 'sq(t/' + P + ph + ')', ramp: 'saw(t/' + P + ph + ')' }[g.type] || 'sin(2*pi*t/' + P + ')';
        s.gen = { type: 'expr', expr: O + ' + ' + A + '*' + f, tUnit: d.time.unit, samplesPerTick: g.samplesPerTick || 4 };
      } else if (type !== 'expr' && g.type === 'expr') {
        s.gen = { type, amplitude: 1, offset: 0, period: d.time.step * 16, periodUnit: d.time.unit, phaseDeg: 0, samplesPerTick: g.samplesPerTick || 4 };
      } else g.type = type;
    });
  }

  function analogSection(sig) {
    const a = sig.analog || {};
    const setA = (patch) => apply('Edit analog', (d) => { const s = M.findSignal(d, sig.id); s.analog = Object.assign({}, s.analog, patch); });
    return [
      el('h4', {}, 'Analog'),
      field('Min', num('an.min', a.min, (v) => { if (v >= a.max) { TP.toast.toast('Min must be below max', { type: 'error' }); return; } setA({ min: v }); })),
      field('Max', num('an.max', a.max, (v) => { if (v <= a.min) { TP.toast.toast('Max must be above min', { type: 'error' }); return; } setA({ max: v }); })),
      field('Unit', text('an.unit', a.unit || '', (v) => setA({ unit: v }))),
      field('Interpolation', select('an.interp', a.interp || 'linear', ['linear', 'step', 'smooth'], (v) => setA({ interp: v }))),
      field('Row scale', num('an.rowScale', a.rowScale || 3, (v) => setA({ rowScale: Math.max(1, v) }), { min: 1, step: 0.5 })),
      el('div', { class: 'row-buttons' },
        el('button', { title: 'Set min/max from the current points', onclick: () => {
          const pts = M.valuesOf(M.findSignal(doc(), sig.id), doc());
          if (!pts.length) return;
          setA(TP.generators.niceRange(pts));
        } }, 'Fit min/max to data'),
        el('button', { title: 'Replace the points with a time-vs-value CSV file', onclick: () => TP.dialogs.importDialog({ tab: 'csv', target: sig.id }) }, 'Load CSV…')),
    ];
  }

  function signalPanel(ids) {
    const sigs = ids.map((id) => M.findSignal(doc(), id)).filter(Boolean);
    if (!sigs.length) return [];
    const out = [];
    if (sigs.length > 1) {
      out.push(el('h4', {}, sigs.length + ' signals'));
      out.push(field('Color', color('sig.color', sigs[0].color, (v) => apply('Color', (d) => ids.forEach((id) => { M.findSignal(d, id).color = v; })))));
      out.push(...registrySections(sigs));
      out.push(el('div', { class: 'row-buttons' }, el('button', { class: 'danger', onclick: () => app().run('deleteSelection') }, 'Delete ' + sigs.length + ' signals')));
      return out;
    }
    const s = sigs[0];
    const setS = (label, fn) => apply(label, (d) => fn(M.findSignal(d, s.id)));
    out.push(el('h4', {}, 'Signal'));
    out.push(field('Name', text('sig.name', s.name, (v) => setS('Rename', (x) => { x.name = v; const pw = M.parseNameWidth(v); if (pw && x.kind === 'bus' && pw.width >= 2) x.width = pw.width; }))));
    out.push(field('Kind', el('span', {}, s.kind + (s.gen ? ' (generated)' : ''))));
    if (s.kind === 'bus') {
      out.push(field('Width (bits)', num('sig.width', s.width, (v) => {
        const w = Math.round(v);
        if (w < 2 || w > 4096) { TP.toast.toast('Bus width must be 2…4096', { type: 'error' }); app().render(); return; }
        const r = setS('Bus width', (x) => { x.width = w; });
        if (r.ok) { // AC-2.4: values kept; too-wide ones shown in red
          const bad = M.findSignal(doc(), s.id).values.filter((e) => !TP.values.fitsWidth(e[1], s.radix, w)).length;
          if (bad) TP.toast.toast(bad + ' value(s) do not fit in ' + w + ' bits (shown in red)', { type: 'warn' });
        }
      }, { min: 2, max: 4096, step: 1 })));
      out.push(field('Radix', select('sig.radix', s.radix, TP.values.RADIXES, (v) => setS('Radix', (x) => {
        if (!M.isGenerated(x)) x.values = x.values.map(([t, val]) => [t, TP.values.reformat(val, x.radix, v, x.width)]);
        x.radix = v;
      }))));
      out.push(field('Enum', text('sig.enum', TP.values.formatEnum(s.enum), (v) => {
        let e;
        try { e = TP.values.parseEnum(v); } catch (err) { TP.toast.toast(err.message, { type: 'error' }); return; }
        setS('Enum', (x) => { x.enum = e; });
      }, { placeholder: 'IDLE=0, BUSY=1' }), 'Label → number map for VCD'));
    }
    out.push(field('Color', color('sig.color', s.color, (v) => setS('Color', (x) => { x.color = v; }))));
    const groups = [['', '(none)']].concat(doc().groups.map((g) => [g.id, g.name]));
    out.push(field('Group', select('sig.group', s.group || '', groups, (v) => apply('Group', (d) => M.setGroup(d, s.id, v || null)))));
    if (s.gen) out.push(...genSection(s));
    if (s.kind === 'analog') out.push(...analogSection(s));
    out.push(...registrySections([s]));
    out.push(el('div', { class: 'row-buttons' },
      el('button', { onclick: () => app().run('duplicate') }, 'Duplicate'),
      el('button', { class: 'danger', onclick: () => app().run('deleteSelection') }, 'Delete')));
    return out;
  }

  function gapPanel(id) {
    const g = doc().gaps.find((x) => x.id === id);
    if (!g) return [];
    const setG = (patch) => apply('Edit gap', (d) => Object.assign(d.gaps.find((x) => x.id === id), patch));
    const dt = U.clean((g.span || 0) * doc().time.step);
    return [
      el('h4', {}, 'Gap'),
      field('At tick', el('span', {}, String(g.tick))),
      field('Label', text('gap.label', g.label || '', (v) => setG({ label: v }), { placeholder: 'e.g. ~1 ms' })),
      field('Skipped ticks', num('gap.span', g.span || 0, (v) => setG({ span: Math.max(0, Math.round(v)) }), { min: 0, step: 1 }), '= ' + U.fmtNum(dt) + ' ' + doc().time.unit + ' of hidden time'),
      el('div', { class: 'row-buttons' }, el('button', { class: 'danger', onclick: () => app().run('deleteSelection') }, 'Delete gap')),
    ];
  }

  function annPanel(id) {
    const a = doc().annotations.find((x) => x.id === id);
    if (!a) return [];
    const setA = (patch) => apply('Edit annotation', (d) => Object.assign(d.annotations.find((x) => x.id === id), patch));
    const out = [el('h4', {}, 'Annotation: ' + a.type)];
    if (a.type === 'arrow') {
      out.push(field('Label', text('ann.label', a.label || '', (v) => setA({ label: v })), '"auto" shows the time difference'));
      out.push(field('Style', select('ann.style', a.style || 'spline', ['spline', 'straight', 'bracket'], (v) => setA({ style: v }))));
      out.push(field('From → to', el('span', {}, a.from + ' → ' + a.to)));
    }
    if (a.type === 'marker' || a.type === 'region') out.push(field('Label', text('ann.label', a.label || '', (v) => setA({ label: v }))));
    if (a.type === 'text') out.push(field('Text', text('ann.text', a.text || '', (v) => setA({ text: v }))));
    if (a.type === 'node') out.push(field('Name', text('ann.name', a.name || '', (v) => apply('Rename node', (d) => {
      for (const x of d.annotations) if (x.type === 'arrow') { if (x.from === a.name) x.from = v; if (x.to === a.name) x.to = v; }
      d.annotations.find((x) => x.id === id).name = v;
    }))));
    if (typeof a.tick === 'number') out.push(field('Tick', num('ann.tick', a.tick, (v) => setA({ tick: Math.max(0, Math.min(doc().time.ticks, Math.round(v))) }), { step: 1 })));
    if (a.type === 'region') {
      out.push(field('From tick', num('ann.from', a.from, (v) => setA({ from: Math.round(v) }), { step: 1 })));
      out.push(field('To tick', num('ann.to', a.to, (v) => setA({ to: Math.round(v) }), { step: 1 })));
    }
    if (a.type !== 'node') out.push(field('Color', color('ann.color', a.color || (a.type === 'region' ? '#ffe08a' : '#888888'), (v) => setA({ color: v }))));
    out.push(el('div', { class: 'row-buttons' }, el('button', { class: 'danger', onclick: () => app().run('deleteSelection') }, 'Delete')));
    return out;
  }

  function pointPanel(p) {
    const s = M.findSignal(doc(), p.signal);
    const pt = s && s.values[p.index];
    if (!pt) return [];
    const setP = (i, v) => apply('Edit point', (d) => { const x = M.findSignal(d, p.signal); x.values[p.index][i] = v; });
    return [
      el('h4', {}, 'Analog point (' + s.name + ')'),
      field('Tick', num('pt.tick', pt[0], (v) => setP(0, Math.max(0, Math.min(doc().time.ticks, v))), { step: 0.25 })),
      field('Value' + (s.analog && s.analog.unit ? ' (' + s.analog.unit + ')' : ''), num('pt.value', pt[1], (v) => setP(1, v))),
      el('div', { class: 'row-buttons' }, el('button', { class: 'danger', onclick: () => app().run('deleteSelection') }, 'Delete point')),
    ];
  }

  function docPanel() {
    const d0 = doc();
    const v = d0.view;
    const setV = (patch) => apply('View settings', (d) => Object.assign(d.view, patch));
    const out = [
      el('h4', {}, 'Document'),
      field('Title', text('doc.title', d0.meta.title || '', (x) => apply('Title', (d) => { d.meta.title = x; }))),
      field('Description', text('doc.desc', d0.meta.description || '', (x) => apply('Description', (d) => { d.meta.description = x; }))),
      el('h4', {}, 'View'),
      field('Row height (px)', num('view.rowHeight', v.rowHeight, (x) => setV({ rowHeight: Math.max(16, Math.min(80, Math.round(x))) }), { min: 16, max: 80, step: 1 })),
      field('Gap width (px)', num('view.gapWidth', v.gapWidth == null ? 16 : v.gapWidth, (x) => setV({ gapWidth: Math.max(4, Math.round(x)) }), { min: 4, step: 1 })),
      field('Show grid', check('view.showGrid', v.showGrid !== false, (x) => setV({ showGrid: x }))),
      field('Show time axis', check('view.showTimeAxis', v.showTimeAxis !== false, (x) => setV({ showTimeAxis: x }))),
      field('Theme', select('view.theme', v.theme || 'light', ['light', 'dark'], (x) => app().store.setView({ theme: x }))),
      field('Text size', select('view.fontScale', String(v.fontScale || 1), app().TEXT_STEPS.map((x) => [String(x), Math.round(x * 100) + '%']), (x) => app().setTextScale(+x)), 'Diagram text; rows grow to fit. Saved in the file and used by exports.'),
      field('Interface size', select('ui.scale', String(app().uiScale()), app().UI_STEPS.map((x) => [String(x), Math.round(x * 100) + '%']), (x) => { app().setUiScale(+x); refresh(true); }), 'Toolbar, panels and dialogs. Saved in this browser only.'),
      el('h4', {}, 'Groups'),
    ];
    for (const g of d0.groups) {
      out.push(el('div', { class: 'field' },
        text('grp.' + g.id, g.name, (x) => apply('Rename group', (d) => { d.groups.find((y) => y.id === g.id).name = x; })),
        el('button', { class: 'danger', title: 'Delete group (signals are kept)', onclick: () => apply('Delete group', (d) => { d.groups = d.groups.filter((y) => y.id !== g.id); d.signals.forEach((s) => { if (s.group === g.id) s.group = null; }); }) }, 'Remove')));
    }
    if (!d0.groups.length) out.push(el('div', { class: 'help' }, 'Use a signal’s ⋮ menu → “Move to new group…”.'));
    const hidden = d0.signals.filter((s) => s.props && s.props.hidden);
    if (hidden.length) {
      out.push(el('h4', {}, 'Hidden signals'));
      for (const s of hidden) {
        out.push(el('div', { class: 'field' }, el('span', {}, s.name || '(unnamed)'),
          el('button', { onclick: () => apply('Show signal', (d) => { R.set(M.findSignal(d, s.id), 'hidden', false); }) }, 'Show')));
      }
    }
    out.push(el('h4', {}, 'Info'));
    out.push(el('div', { class: 'help' }, d0.signals.length + ' signals · ' + d0.time.ticks + ' ticks · ' + d0.gaps.length + ' gaps · ' + d0.annotations.length + ' annotations'));
    out.push(el('div', { class: 'help' }, 'Select a signal name, a gap, an annotation or an analog point to edit it.'));
    return out;
  }

  function selectionKey() {
    const ui = app().ui;
    const d = doc();
    if (ui.selectedPoint) return 'pt:' + JSON.stringify(ui.selectedPoint) + JSON.stringify(M.findSignal(d, ui.selectedPoint.signal));
    if (ui.selectedAnn) return 'ann:' + JSON.stringify(d.annotations.find((x) => x.id === ui.selectedAnn));
    if (ui.selectedGap) return 'gap:' + JSON.stringify(d.gaps.find((x) => x.id === ui.selectedGap)) + d.time.step;
    if (ui.selectedSignals.length) return 'sig:' + JSON.stringify(ui.selectedSignals.map((id) => { const s = M.findSignal(d, id); return s && Object.assign({}, s, { values: s.values.length }); })) + JSON.stringify(d.time) + d.groups.length + d.signals.length;
    return 'doc:' + JSON.stringify(d.meta) + JSON.stringify(d.view) + JSON.stringify(d.groups) + d.signals.length + d.time.ticks + d.gaps.length + d.annotations.length +
      d.signals.filter((s) => s.props && s.props.hidden).map((s) => s.id + s.name).join();
  }

  function refresh(force) {
    const body = $('#props-body');
    const key = selectionKey();
    const focused = body.contains(document.activeElement) ? document.activeElement : null;
    if (!force && key === lastKey) return;
    lastKey = key;
    const focusKey = focused && focused.getAttribute('data-key');
    const ui = app().ui;
    let parts;
    if (ui.selectedPoint) parts = pointPanel(ui.selectedPoint);
    else if (ui.selectedAnn) parts = annPanel(ui.selectedAnn);
    else if (ui.selectedGap) parts = gapPanel(ui.selectedGap);
    else if (ui.selectedSignals.length) parts = signalPanel(ui.selectedSignals);
    else parts = docPanel();
    body.replaceChildren(...parts.filter(Boolean));
    if (focusKey) {
      const f = body.querySelector('[data-key="' + focusKey + '"]');
      if (f) f.focus();
    }
  }

  function init() {
    $('#props-toggle').addEventListener('click', () => {
      const p = $('#props');
      p.classList.toggle('collapsed');
      $('#props-toggle').textContent = p.classList.contains('collapsed') ? '«' : '»';
    });
  }

  TP.properties = { init, refresh, field, text, num, select, check };
})(typeof globalThis !== 'undefined' ? globalThis : this);
