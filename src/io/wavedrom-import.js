// §8.4 — WaveDrom WaveJSON import (R8b).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.wavedromImport = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const CLOCK = 'pnPN';
  const BUS = '=23456789';
  const BIT = '01xzlhLHud';

  function parseInput(input) {
    if (typeof input !== 'string') return input;
    return TP.relaxedJson.parse(input);
  }

  function roundWarn(v, what, warn, min) {
    if (v == null) return min || 0;
    const n = Number(v);
    if (!isFinite(n)) { warn(what + ' "' + v + '" ignored'); return min || 0; }
    const r = Math.round(n);
    if (r !== n) warn(what + ' ' + n + ' rounded to ' + r);
    return min != null ? Math.max(min, r) : r;
  }

  /** Flattens the signal tree into [{obj, group}] (one group level, §5.8). */
  function flatten(list, groupName, depth, out, warn) {
    for (const e of list) {
      if (Array.isArray(e)) {
        const name = typeof e[0] === 'string' ? e[0] : '';
        const rest = typeof e[0] === 'string' ? e.slice(1) : e;
        if (depth >= 1) { warn('Nested group "' + name + '" flattened'); flatten(rest, groupName, depth + 1, out, warn); }
        else flatten(rest, name || 'group', depth + 1, out, warn);
      } else if (e && typeof e === 'object') out.push({ obj: e, group: groupName });
      else if (typeof e === 'string') { /* stray label */ }
    }
    return out;
  }

  function dataList(d) {
    if (Array.isArray(d)) return d.map((x) => String(x));
    if (typeof d === 'string') return d.trim() ? d.trim().split(/\s+/) : [];
    if (d == null) return [];
    return [String(d)];
  }

  /**
   * Expands one wave into per-tick values. S = ticks per WaveDrom slot unit.
   * Returns { vals: (string|null)[], gaps: tick[], nodes: [{name,tick}], kind, clock, arrows }
   */
  function expandWave(obj, S, opts, warn) {
    const wave = String(obj.wave || '');
    const period = roundWarn(obj.period, 'period', warn, 1);
    const slot = period * S;
    const data = dataList(obj.data);
    let di = 0;
    const vals = [];
    const gaps = [];
    const used = new Set();
    let last = null; // last non-hold char
    let lastVal = null;
    let arrows = new Set();
    const isBus = [...wave].some((c) => BUS.includes(c));
    const pushClock = (c) => {
      const hi = c === 'p' || c === 'P';
      const half = slot / 2;
      for (let k = 0; k < slot; k++) vals.push(k === 0 || k === half ? (k < half ? (hi ? '1' : '0') : (hi ? '0' : '1')) : null);
      lastVal = hi ? '0' : '1';
    };
    for (const c of wave) {
      if (c === '<' || c === '>') { used.add(c); continue; }
      if (c === '.' || c === '|') {
        if (c === '|') gaps.push(vals.length);
        if (last && CLOCK.includes(last)) { pushClock(last); continue; }
        for (let k = 0; k < slot; k++) vals.push(null);
        continue;
      }
      let v;
      if (CLOCK.includes(c)) { last = c; if (c === 'P') arrows.add('posedge'); if (c === 'N') arrows.add('negedge'); pushClock(c); continue; }
      if (BUS.includes(c)) {
        const text = di < data.length ? data[di++] : '?';
        v = text === lastVal ? '!' + text : text;
      } else if (BIT.includes(c)) {
        if (c === 'L' || c === 'H') arrows.add(c === 'H' ? 'posedge' : 'negedge');
        const lc = c.toLowerCase();
        if (lc === 'h') v = opts.keepWeak ? 'h' : '1';
        else if (lc === 'l') v = opts.keepWeak ? 'l' : '0';
        else v = lc;
      } else {
        used.add(c);
        v = null;
      }
      last = c;
      vals.push(v);
      if (v != null) lastVal = TP.model.strip(v);
      for (let k = 1; k < slot; k++) vals.push(null);
    }
    if (used.size) warn('"' + (obj.name || '') + '": unsupported wave characters ' + [...used].join(' ') + ' ignored');
    const nodes = [];
    if (obj.node) {
      [...String(obj.node)].forEach((ch, i) => { if (ch !== '.' && ch !== ' ') nodes.push({ name: ch, tick: i * slot }); });
    }
    const chars = [...wave].filter((c) => c !== '.' && c !== '|');
    const allClock = chars.length > 0 && chars.every((c) => CLOCK.includes(c));
    return { vals, gaps, nodes, isBus, allClock, period, slot, arrows, firstClock: chars[0] };
  }

  /** Imports WaveJSON (object or text). Returns { doc, summary[] }. */
  function importWaveDrom(input, options) {
    const opts = Object.assign({ keepWeak: false }, options || {});
    const summary = [];
    const warn = (m) => summary.push(m);
    const src = parseInput(input);
    if (!src || !Array.isArray(src.signal)) throw new Error('Not WaveDrom JSON: missing "signal" array');
    for (const k of ['assign', 'reg']) if (src[k]) warn('"' + k + '" diagrams are not supported');
    if (src.config) for (const k of Object.keys(src.config)) if (k !== 'hscale') warn('config.' + k + ' ignored');
    for (const k of ['head', 'foot']) if (src[k]) for (const kk of Object.keys(src[k])) if (kk !== 'text') warn(k + '.' + kk + ' ignored');

    const items = flatten(src.signal, null, 0, [], warn);
    // Resolution: two ticks per slot when any clock needs an odd half-period.
    let S = 1;
    for (const it of items) {
      const o = it.obj;
      if (typeof o.wave === 'string' && /[pnPN]/.test(o.wave)) {
        const p = Math.max(1, Math.round(Number(o.period) || 1));
        if (p % 2) S = 2;
      }
    }
    const M = TP.model;
    const doc = M.createDocument({ title: src.head && typeof src.head.text === 'string' ? src.head.text : 'Imported WaveDrom', time: { unit: 'ns', start: 0, step: 1 / S, ticks: 1 } });
    const expanded = [];
    let ticks = 1;
    const groupIds = new Map();
    for (const it of items) {
      const o = it.obj;
      let gid = null;
      if (it.group != null) {
        if (!groupIds.has(it.group)) {
          const g = { id: M.nextId(doc, 'grp'), name: it.group, collapsed: false, color: null };
          doc.groups.push(g);
          groupIds.set(it.group, g.id);
        }
        gid = groupIds.get(it.group);
      }
      if (typeof o.wave !== 'string') {
        const sp = M.createSignal(doc, { kind: 'spacer', name: typeof o.name === 'string' ? o.name : '', group: gid });
        doc.signals.push(sp);
        continue;
      }
      if (/<[^>]*>/.test(String(o.name || ''))) warn('Markup in name "' + o.name + '" kept as text');
      const ex = expandWave(o, S, opts, warn);
      let shift = 0;
      if (o.phase != null) {
        shift = roundWarn(Number(o.phase) * S, 'phase (ticks)', warn, null);
        if (shift > 0) {
          // keep the value at the new first tick
          const firstVal = ex.vals.slice(0, shift + 1).reduce((a, v) => (v != null ? v : a), null);
          ex.vals = ex.vals.slice(shift);
          if (ex.vals.length && ex.vals[0] == null) ex.vals[0] = firstVal;
          ex.gaps = ex.gaps.map((g) => g - shift).filter((g) => g > 0);
          ex.nodes = ex.nodes.map((n) => ({ name: n.name, tick: n.tick - shift })).filter((n) => n.tick >= 0);
        } else if (shift < 0) {
          ex.vals = new Array(-shift).fill(null).concat(ex.vals);
          ex.gaps = ex.gaps.map((g) => g - shift);
          ex.nodes = ex.nodes.map((n) => ({ name: n.name, tick: n.tick - shift }));
        }
      }
      ticks = Math.max(ticks, ex.vals.length);
      const kind = ex.isBus ? 'bus' : 'bit';
      const sig = M.createSignal(doc, { kind, name: String(o.name == null ? '' : o.name), group: gid, width: ex.isBus ? 8 : 1, radix: ex.isBus ? 'label' : 'bin', values: [] });
      doc.signals.push(sig);
      expanded.push({ sig, ex, shift });
    }
    if (ticks > M.LIMITS.ticks) throw new Error('WaveDrom diagram is too long (' + ticks + ' ticks)');
    doc.time.ticks = ticks;
    const gapTicks = new Set();
    for (const { sig, ex, shift } of expanded) {
      const vals = [];
      ex.vals.forEach((v, t) => { if (v != null) vals.push([t, v]); });
      if (!vals.length || vals[0][0] !== 0) vals.unshift([0, sig.kind === 'bus' ? 'x' : 'x']);
      sig.values = vals;
      if (ex.arrows.size) sig.props.edgeArrows = ex.arrows.size > 1 ? 'both' : [...ex.arrows][0];
      for (const g of ex.gaps) gapTicks.add(g);
      if (ex.allClock && !ex.gaps.length && !shift && sig.kind === 'bit') {
        // Generated clock (§8.4): one character = one period, 50 % duty.
        const len = ex.vals.length;
        sig.kind = 'clock';
        sig.gen = {
          type: 'clock', period: ex.slot / S, periodUnit: 'ns', duty: 0.5,
          initial: ex.firstClock === 'p' || ex.firstClock === 'P' ? '1' : '0', phase: 0, startTick: 0,
          stopTick: len < ticks ? len : null, idle: '0',
        };
        sig.values = [];
      }
      for (const n of ex.nodes) doc.annotations.push({ id: M.nextId(doc, 'a'), type: 'node', signal: sig.id, tick: n.tick, name: n.name });
    }
    for (const t of [...gapTicks].sort((a, b) => a - b)) {
      if (t > 0 && t < ticks && !doc.gaps.some((g) => g.tick === t)) doc.gaps.push({ id: M.nextId(doc, 'g'), tick: t, span: 0, label: '' });
    }
    // edges -> arrows
    for (const e of Array.isArray(src.edge) ? src.edge : []) {
      const m = /^\s*(\S)\s*([-~<>|]+)\s*(\S)\s*(.*)$/.exec(String(e));
      if (!m) { warn('Edge "' + e + '" not understood'); continue; }
      const op = m[2];
      const style = op.includes('~') ? 'spline' : (op.includes('<') && op.includes('>') ? 'bracket' : 'straight');
      if (op.includes('|')) warn('Edge "' + e + '": "|" style drawn as ' + style);
      doc.annotations.push({ id: M.nextId(doc, 'a'), type: 'arrow', from: m[1], to: m[3], style, label: m[4].trim() });
    }
    if (S === 2) warn('Odd clock periods: step set to 0.5 ns (two ticks per WaveDrom slot).');
    M.normalize(doc);
    return { doc, summary };
  }

  return { importWaveDrom, parseInput };
});
