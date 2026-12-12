// §8.5 (R11) — import analog traces from "time vs value" CSV / text tables.
// Accepts comma, semicolon, tab or whitespace separated columns, an optional
// header row (units like "time [ns]" or "v(out) (V)" are detected), comment
// lines (# % // * ;) and ngspice `wrdata` output (repeated time columns).
// Pure and DOM-free.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.csvImport = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const MAX_ROWS = 2000000;
  const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  const UNIT_RE = /[[(]\s*([^\])]+?)\s*[\])]\s*$/;

  function splitter(line) {
    if (line.includes('\t')) return (l) => l.split('\t');
    if (line.includes(';')) return (l) => l.split(';');
    if (line.includes(',')) return (l) => l.split(',');
    return (l) => l.trim().split(/\s+/);
  }

  function unitOf(header) {
    if (!header) return null;
    const m = UNIT_RE.exec(header);
    if (m) return m[1];
    const s = /[_\s](fs|ps|ns|us|µs|ms|s)$/i.exec(header);
    return s ? s[1] : null;
  }

  function baseName(header) {
    return String(header || '').replace(UNIT_RE, '').trim();
  }

  /**
   * parse(text) -> { headers[], columns: number[][], rows, skipped,
   *                  timeUnit (detected or null), units[] }
   * Column 0 is time unless the caller picks another.
   */
  function parse(text) {
    const lines = String(text).split(/\r?\n/);
    let split = null;
    let headers = null;
    const rowsArr = [];
    let skipped = 0;
    let width = 0;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || /^(#|%|\/\/|\*|;|!)/.test(line)) continue;
      if (!split) split = splitter(line);
      let cells = split(line).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
      if (line.includes(';') && !line.includes('\t')) cells = cells.map((c) => (/^[+-]?\d*,\d+(?:[eE][+-]?\d+)?$/.test(c) ? c.replace(',', '.') : c)); // decimal comma
      if (cells.every((c) => c === '')) continue;
      const nums = cells.map((c) => (NUM.test(c) ? parseFloat(c) : NaN));
      if (nums.some((n) => isNaN(n))) {
        if (!headers && !rowsArr.length) { headers = cells; continue; }
        skipped++;
        continue;
      }
      if (!width) width = nums.length;
      if (nums.length !== width) { skipped++; continue; }
      rowsArr.push(nums);
      if (rowsArr.length > MAX_ROWS) throw new Error('Too many rows (limit ' + MAX_ROWS + ')');
    }
    if (!rowsArr.length) throw new Error('No numeric rows found. Expected lines like "0, 1.2" (time, value).');
    if (width < 2) throw new Error('Need at least two columns: time and value');
    let columns = [];
    for (let c = 0; c < width; c++) columns.push(rowsArr.map((r) => r[c]));
    if (!headers || headers.length !== width) headers = columns.map((_, i) => (i === 0 ? 'time' : 'value' + (width > 2 ? i : '')));
    // ngspice wrdata: "t v1 t v2 ..." — drop repeated copies of the time column
    if (width >= 4 && width % 2 === 0) {
      const same = (a, b) => a.every((v, i) => v === b[i]);
      let pairs = true;
      for (let c = 2; c < width; c += 2) if (!same(columns[0], columns[c])) pairs = false;
      if (pairs) {
        const keep = columns.map((_, i) => i).filter((i) => i === 0 || i % 2 === 1);
        columns = keep.map((i) => columns[i]);
        headers = keep.map((i) => headers[i]);
      }
    }
    const units = headers.map(unitOf);
    let timeUnit = units[0] ? TP.units.normUnit(units[0]) : null;
    return { headers, columns, rows: rowsArr.length, skipped, timeUnit, units };
  }

  /**
   * Converts (time, value) pairs to analog points [tick, value] for `doc`.
   * opts: { tUnit, maxPerTick (decimation, default 8), extend (grow the
   * time range to fit, default false) }.
   * Returns { points, ticksNeeded, dropped: {before, after, inGap, bad}, decimated }.
   */
  function toPoints(doc, times, values, opts) {
    opts = opts || {};
    const tUnit = opts.tUnit || doc.time.unit;
    const k = TP.units.convert(1, tUnit, doc.time.unit);
    const dropped = { before: 0, after: 0, inGap: 0, bad: 0 };
    let pts = [];
    let maxTick = 0;
    for (let i = 0; i < times.length; i++) {
      const v = values[i];
      if (!isFinite(times[i]) || !isFinite(v)) { dropped.bad++; continue; }
      const x = TP.model.tickOfTime(doc, times[i] * k);
      if (x == null) { dropped.inGap++; continue; }
      if (x < -1e-9) { dropped.before++; continue; }
      pts.push([Math.max(0, Math.round(x * 1e6) / 1e6), v]);
      if (x > maxTick) maxTick = x;
    }
    pts.sort((a, b) => a[0] - b[0]);
    const ticksNeeded = Math.max(1, Math.ceil(maxTick - 1e-9));
    const limit = opts.extend ? Math.min(TP.model.LIMITS.ticks, Math.max(doc.time.ticks, ticksNeeded)) : doc.time.ticks;
    const inRange = pts.filter((p) => p[0] <= limit + 1e-9);
    dropped.after = pts.length - inRange.length;
    pts = inRange;
    // decimate: keep min and max of each 1/maxPerTick bucket (peaks survive)
    const per = Math.max(1, opts.maxPerTick || 8);
    let decimated = false;
    if (pts.length > (limit + 1) * per * 2) {
      decimated = true;
      const out = [];
      let b = null, lo = null, hi = null;
      const flush = () => { if (!lo) return; if (lo === hi) out.push(lo); else if (lo[0] < hi[0]) out.push(lo, hi); else out.push(hi, lo); };
      for (const p of pts) {
        const bk = Math.floor(p[0] * per);
        if (bk !== b) { flush(); b = bk; lo = hi = p; continue; }
        if (p[1] < lo[1]) lo = p;
        if (p[1] > hi[1]) hi = p;
      }
      flush();
      if (pts.length && out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
      pts = out;
    }
    // unique ticks (last value wins, as in normalize)
    const map = new Map();
    for (const p of pts) map.set(p[0], p[1]);
    pts = [...map.entries()].sort((a, b) => a[0] - b[0]);
    return { points: pts, ticksNeeded: Math.min(ticksNeeded, TP.model.LIMITS.ticks), limit, dropped, decimated };
  }

  /** Human-readable notes for the import summary. */
  function summary(parsed, res, tUnit, unitGuessed) {
    const out = [];
    out.push(parsed.rows + ' row(s) read, ' + res.points.length + ' point(s) kept; time unit ' + tUnit + (unitGuessed ? ' (from header)' : ''));
    if (parsed.skipped) out.push(parsed.skipped + ' line(s) skipped (not numeric or wrong column count)');
    if (res.dropped.before) out.push(res.dropped.before + ' point(s) before the start time dropped');
    if (res.dropped.after) out.push(res.dropped.after + ' point(s) after the end time dropped (tick “Extend time range” to keep them)');
    if (res.dropped.inGap) out.push(res.dropped.inGap + ' point(s) inside skipped gap time dropped');
    if (res.dropped.bad) out.push(res.dropped.bad + ' non-finite value(s) dropped');
    if (res.decimated) out.push('Dense data reduced to min/max per 1/8 tick (peaks kept)');
    return out;
  }

  return { parse, toPoints, summary, unitOf, baseName };
});
