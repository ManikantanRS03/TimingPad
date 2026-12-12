// §12.1 — tick <-> x mapping (with gaps and zoom) and row positions. Pure.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.layout = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const RULER_H = 30;

  function rowHeightFor(sig, rh) {
    const hp = (sig.props && sig.props.height) || 1;
    if (sig.kind === 'analog') return Math.round(rh * ((sig.analog && sig.analog.rowScale) || 3) * hp);
    return Math.round(rh * hp);
  }

  /**
   * createLayout(doc, opts)
   *  opts.tickWidth   px per tick (zoom), defaults to doc.view.tickWidth
   *  opts.range       {from, to} tick range (export of a selection)
   *  opts.signalIds   only these signals (export of a selection)
   *  opts.includeHidden
   */
  function createLayout(doc, opts) {
    opts = opts || {};
    const view = doc.view || {};
    const tw = opts.tickWidth || view.tickWidth || 24;
    const gw = view.gapWidth == null ? 16 : view.gapWidth;
    // diagram text size (view.fontScale): text scales, rows grow to fit when > 1
    const fs = Math.max(0.75, Math.min(2.5, +view.fontScale || 1));
    const rh = Math.round((view.rowHeight || 28) * Math.max(1, fs));
    const from = opts.range ? opts.range.from : 0;
    const to = opts.range ? opts.range.to : doc.time.ticks;
    const gaps = (doc.gaps || []).filter((g) => g.tick > from && g.tick < to).sort((a, b) => a.tick - b.tick);
    const gapTicks = gaps.map((g) => g.tick);

    function gapsUpTo(t) { // number of gaps with tick <= t
      let lo = 0, hi = gapTicks.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (gapTicks[m] <= t) lo = m + 1; else hi = m; }
      return lo;
    }

    /** x of tick t (fractional allowed). Gaps sit just before their tick. */
    function tickX(t) { return (t - from) * tw + gw * gapsUpTo(t); }

    /** Inverse mapping. Returns a fractional tick; inGap set when x is inside a gap. */
    function xToTick(x) {
      for (let k = 0; k < gaps.length; k++) {
        const gs = (gaps[k].tick - from) * tw + gw * k;
        if (x < gs) return { tick: from + (x - gw * k) / tw, inGap: null };
        if (x < gs + gw) return { tick: gaps[k].tick, inGap: gaps[k] };
      }
      return { tick: from + (x - gw * gaps.length) / tw, inGap: null };
    }

    const gapRegions = gaps.map((g, k) => ({ gap: g, x: (g.tick - from) * tw + gw * k, w: gw }));

    // rows
    const rows = [];
    let y = 0;
    let curGroup = null;
    const groups = new Map((doc.groups || []).map((g) => [g.id, g]));
    const only = opts.signalIds ? new Set(opts.signalIds) : null;
    for (const s of doc.signals) {
      if (only && !only.has(s.id)) continue;
      if (!opts.includeHidden && s.props && s.props.hidden) continue;
      const g = s.group && groups.get(s.group);
      if ((g ? g.id : null) !== curGroup) {
        curGroup = g ? g.id : null;
        if (g) { const h = Math.round(rh * 0.8); rows.push({ type: 'group', group: g, y, h, fs }); y += h; }
      }
      if (g && g.collapsed) continue;
      const h = rowHeightFor(s, rh);
      rows.push({ type: 'signal', signal: s, y, h, group: g ? g.id : null, fs });
      y += h;
    }

    function rowAt(yy) {
      for (const r of rows) if (yy >= r.y && yy < r.y + r.h) return r;
      return null;
    }

    function rowOf(id) { return rows.find((r) => r.type === 'signal' && r.signal.id === id) || null; }

    return {
      tickWidth: tw, gapWidth: gw, rowHeight: rh, from, to, fs,
      width: tickX(to), height: y, rulerHeight: view.showTimeAxis === false ? 0 : Math.round(RULER_H * Math.max(1, fs)),
      rows, gapRegions, tickX, xToTick, rowAt, rowOf, gapsUpTo,
    };
  }

  return { createLayout, rowHeightFor, RULER_H };
});
