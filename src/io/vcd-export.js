// §9 — IEEE 1364 four-state VCD export.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.vcdExport = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const FS = { fs: 1, ps: 1e3, ns: 1e6, us: 1e9, ms: 1e12, s: 1e15 };

  /** Candidate timescales, largest first: 100 s ... 1 fs. */
  function candidates() {
    const out = [];
    for (const u of ['s', 'ms', 'us', 'ns', 'ps', 'fs']) for (const m of [100, 10, 1]) out.push({ mult: m, unit: u, fs: m * FS[u] });
    return out;
  }

  /** Picks the largest timescale that makes all given times (in fs) whole (§9.2). */
  function chooseTimescale(timesFs) {
    for (const c of candidates()) {
      if (timesFs.every((t) => {
        if (t === 0) return true;
        const q = t / c.fs, r = Math.round(q);
        return r !== 0 && Math.abs(q - r) <= 1e-6 * Math.abs(q);
      })) {
        return { label: c.mult + c.unit, fs: c.fs, exact: true };
      }
    }
    return { label: '1fs', fs: 1, exact: false };
  }

  /** Identifier codes: printable ASCII 33..126, then multi-character (§9.3). */
  function idCode(n) {
    let s = '';
    n = n + 1;
    while (n > 0) { n -= 1; s = String.fromCharCode(33 + (n % 94)) + s; n = Math.floor(n / 94); }
    return s;
  }

  function sanitize(name) {
    const s = String(name || '').replace(/[^A-Za-z0-9_$]/g, '_');
    return s || 'sig';
  }

  function fmtReal(v) { return String(Number(Number(v).toPrecision(9))); }

  /**
   * Builds the VCD text. Returns { text, summary[], timescale }.
   */
  function exportDoc(doc, options) {
    const opts = Object.assign({ date: null }, options || {});
    const M = TP.model, R = TP.registry, V = TP.values;
    const summary = [];
    const unitFs = FS[doc.time.unit];
    const stepFs = doc.time.step * unitFs;
    const startFs = doc.time.start * unitFs;
    const sigs = doc.signals.filter((s) => s.kind !== 'spacer' && !(s.props && s.props.hidden));

    // collect times that must be whole
    const need = [startFs, stepFs];
    for (const s of sigs) {
      const d = s.kind === 'analog' ? 0 : +R.get(s, 'delay') || 0;
      if (d) need.push(d * stepFs);
      if (s.kind === 'analog') {
        const pts = M.valuesOf(s, doc);
        for (const p of pts) if (!Number.isInteger(p[0])) need.push(p[0] * stepFs);
        if (s.analog && s.analog.interp === 'smooth') {
          const spt = (s.gen && s.gen.samplesPerTick) || 4;
          need.push(stepFs / spt);
        }
      }
    }
    for (const g of doc.gaps) if (g.span) need.push(g.span * stepFs);
    const ts = chooseTimescale(need);
    if (!ts.exact) summary.push('Times do not fit any timescale exactly; rounded to 1 fs.');

    // time offset for negative start (§9.2)
    const offsetFs = startFs < 0 ? -startFs : 0;
    const spanBefore = (t) => { let s = 0; for (const g of doc.gaps) if (g.tick <= t) s += g.span || 0; return s; };
    const timeAt = (tick, delay) => Math.round((startFs + offsetFs + (tick + (delay || 0) + spanBefore(Math.floor(tick))) * stepFs) / ts.fs);

    // variables, names, scopes
    const used = new Map();
    const vars = sigs.map((s, i) => {
      let base = sanitize(M.baseName(s.name));
      const n = (used.get(base) || 0) + 1;
      used.set(base, n);
      if (n > 1) base = base + '_' + n;
      const pw = M.parseNameWidth(s.name);
      let type, width, ref;
      if (s.kind === 'analog') { type = 'real'; width = 64; ref = base; }
      else if (s.kind === 'bus') {
        type = 'wire'; width = s.width;
        const msb = pw && pw.width === s.width ? pw.msb : s.width - 1;
        const lsb = pw && pw.width === s.width ? pw.lsb : 0;
        ref = base + ' [' + msb + ':' + lsb + ']';
      } else { type = 'wire'; width = 1; ref = base; }
      return { sig: s, id: idCode(i), type, width, ref };
    });

    const groups = new Map((doc.groups || []).map((g) => [g.id, g]));
    const scopeName = opts.scope ? sanitize(opts.scope) : 'top';
    const L = [];
    L.push('$date ' + (opts.date || (doc.meta && doc.meta.modified) || M.nowIso()) + ' $end');
    L.push('$version TimingPad ' + TP.VERSION + ' $end');
    if (doc.meta && doc.meta.title) L.push('$comment ' + doc.meta.title.replace(/\$end/g, '') + ' $end');
    if (offsetFs) L.push('$comment start time ' + doc.time.start + ' ' + doc.time.unit + ' shifted to 0 $end');
    L.push('$timescale ' + ts.label + ' $end');
    L.push('$scope module ' + scopeName + ' $end');
    let cur = null;
    for (const v of vars) {
      const g = v.sig.group && groups.get(v.sig.group);
      const gid = g ? g.id : null;
      if (gid !== cur) {
        if (cur) L.push('$upscope $end');
        if (g) L.push('$scope module ' + sanitize(g.name) + ' $end');
        cur = gid;
      }
      L.push('$var ' + v.type + ' ' + v.width + ' ' + v.id + ' ' + v.ref + ' $end');
    }
    if (cur) L.push('$upscope $end');
    L.push('$upscope $end');
    L.push('$enddefinitions $end');

    // events
    const events = []; // {time, order, line, comment}
    let labelsNoEnum = 0, bangs = 0;
    const encode = (v, value) => {
      const s = v.sig;
      if (s.kind === 'analog') return { line: 'r' + fmtReal(value) + ' ' + v.id };
      const raw = M.strip(value);
      if (s.kind !== 'bus') {
        const map = { '0': '0', '1': '1', x: 'x', z: 'z', h: '1', l: '0', u: '1', d: '0' };
        return { line: (map[raw] || 'x') + v.id };
      }
      const bin = V.toBinary(raw, s);
      if (bin == null) { labelsNoEnum++; return { line: 'bx ' + v.id, comment: v.ref + ' = ' + raw }; }
      return { line: 'b' + bin + ' ' + v.id };
    };
    vars.forEach((v, order) => {
      const s = v.sig;
      if (s.kind === 'analog') {
        const pts = M.valuesOf(s, doc);
        const interp = (s.analog && s.analog.interp) || 'linear';
        let samples = pts.map((p) => [p[0], p[1]]);
        if (interp === 'smooth' && pts.length > 2) {
          const spt = (s.gen && s.gen.samplesPerTick) || 4;
          samples = smoothSamples(pts, spt);
        }
        let last = null;
        for (const [t, val] of samples) {
          if (t >= doc.time.ticks + 1e-9) continue;
          if (val === last) continue;
          last = val;
          events.push({ time: timeAt(t, 0), order, ...encode(v, val) });
        }
        if (!samples.length) events.push({ time: timeAt(0, 0), order, ...encode(v, 0) });
        return;
      }
      const delay = M.isGenerated(s) ? 0 : +R.get(s, 'delay') || 0;
      const vals = M.valuesOf(s, doc);
      for (const e of vals) {
        if (M.isBang(e[1])) { bangs++; continue; }
        events.push({ time: timeAt(e[0], e[0] === 0 ? 0 : delay), order, ...encode(v, e[1]) });
      }
    });
    const t0 = timeAt(0, 0);
    const firstByVar = new Map();
    for (const e of events) if (!firstByVar.has(e.order) || e.time < firstByVar.get(e.order).time) firstByVar.set(e.order, e);
    // $dumpvars holds each signal's starting value at the first time
    L.push('#' + t0);
    L.push('$dumpvars');
    const dumpSet = new Set();
    for (const v of vars.map((_, i) => i)) {
      const e = firstByVar.get(v);
      if (e && e.time === t0) { L.push(e.line); dumpSet.add(e); }
      else { const vv = vars[v]; L.push(vv.type === 'real' ? 'r0 ' + vv.id : vv.width > 1 ? 'bx ' + vv.id : 'x' + vv.id); }
    }
    L.push('$end');
    const rest = events.filter((e) => !dumpSet.has(e)).sort((a, b) => a.time - b.time || a.order - b.order);
    let lastT = t0;
    for (const e of rest) {
      if (e.time !== lastT) { L.push('#' + e.time); lastT = e.time; }
      if (e.comment) L.push('$comment ' + e.comment + ' $end');
      L.push(e.line);
    }
    for (const e of dumpSet) if (e.comment) summary.push('Label at start: ' + e.comment);
    const endT = timeAt(doc.time.ticks, 0);
    if (endT > lastT) L.push('#' + endT);
    if (labelsNoEnum) summary.push(labelsNoEnum + ' bus label value(s) without an enum written as x (labels in $comment).');
    if (bangs) summary.push(bangs + ' re-asserted value(s) (!) dropped: VCD only records changes.');
    return { text: L.join('\n') + '\n', summary, timescale: ts.label };
  }

  function smoothSamples(pts, spt) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const m = TP.waveAnalog.monotoneSlopes(xs, ys);
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const x0 = xs[i], x1 = xs[i + 1], dx = x1 - x0;
      out.push([x0, ys[i]]);
      for (let k = Math.floor(x0 * spt) + 1; k / spt < x1 - 1e-9; k++) {
        const x = k / spt, t = (x - x0) / dx;
        const h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
        out.push([x, TP.units.clean(h00 * ys[i] + h10 * dx * m[i] + h01 * ys[i + 1] + h11 * dx * m[i + 1])]);
      }
    }
    out.push([xs[xs.length - 1], ys[ys.length - 1]]);
    return out;
  }

  return { exportDoc, chooseTimescale, idCode, sanitize };
});
