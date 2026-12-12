// §5.5, §6.1, AC-7.4 — analog traces (step / linear / smooth).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.waveAnalog = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const PAD = 5;

  function band(sig, row) {
    const a = sig.analog || {};
    const min = a.min == null ? 0 : a.min, max = a.max == null ? 1 : a.max;
    const top = row.y + PAD, bot = row.y + row.h - PAD;
    const span = max - min || 1;
    return {
      min, max, top, bot,
      y: (v) => bot - ((v - min) / span) * (bot - top),
      v: (y) => min + ((bot - y) / (bot - top)) * span,
    };
  }

  /** Screen points of the signal, with clip flags. */
  function screenPoints(doc, sig, row, lay) {
    const b = band(sig, row);
    const pts = TP.model.valuesOf(sig, doc);
    return pts.map((p, i) => [p, i]).filter(([p]) => p[0] >= lay.from - 1 && p[0] <= lay.to + 1).map(([p, i]) => {
      const clipped = p[1] < b.min || p[1] > b.max;
      const v = Math.max(b.min, Math.min(b.max, p[1]));
      return { tick: p[0], value: p[1], x: lay.tickX(Math.max(lay.from, Math.min(lay.to, p[0]))), y: b.y(v), clipped, index: i };
    });
  }

  /** Monotone cubic slopes (Fritsch–Carlson). */
  function monotoneSlopes(xs, ys) {
    const n = xs.length;
    const d = [], m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / ((xs[i + 1] - xs[i]) || 1e-9));
    if (n < 2) return m;
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return m;
  }

  function render(doc, sig, row, lay, theme) {
    const fs = lay.fs || 1;
    const { h, path, FONT } = TP.svg;
    const b = band(sig, row);
    const a = sig.analog || {};
    const pts = screenPoints(doc, sig, row, lay);
    const p = path();
    const interp = a.interp || 'linear';
    if (pts.length) {
      p.M(pts[0].tick > lay.from ? lay.tickX(lay.from) : pts[0].x, pts[0].y);
      if (pts[0].tick > lay.from) p.L(pts[0].x, pts[0].y);
      if (interp === 'step') {
        for (let i = 1; i < pts.length; i++) p.L(pts[i].x, pts[i - 1].y).L(pts[i].x, pts[i].y);
      } else if (interp === 'smooth' && pts.length > 2) {
        const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
        const m = monotoneSlopes(xs, ys);
        for (let i = 0; i < pts.length - 1; i++) {
          const dx = xs[i + 1] - xs[i];
          const c = (v) => Math.max(b.top, Math.min(b.bot, v));
          p.C(xs[i] + dx / 3, c(ys[i] + (m[i] * dx) / 3), xs[i + 1] - dx / 3, c(ys[i + 1] - (m[i + 1] * dx) / 3), xs[i + 1], ys[i + 1]);
        }
      } else {
        for (let i = 1; i < pts.length; i++) p.L(pts[i].x, pts[i].y);
      }
      const last = pts[pts.length - 1];
      if (last.x < lay.width) p.L(lay.width, last.y);
    }
    const unit = a.unit || '';
    const clipMarks = pts.filter((q) => q.clipped).map((q) => h('circle', { cx: q.x, cy: q.y, r: 3, fill: theme.warn }, h('title', {}, 'Value ' + q.value + ' outside ' + b.min + '…' + b.max)));
    const node = h('g', { class: 'tp-wave tp-analog', 'data-id': sig.id },
      h('line', { x1: 0, y1: b.top, x2: lay.width, y2: b.top, stroke: theme.gridMajor, 'stroke-dasharray': '2 3' }),
      h('line', { x1: 0, y1: b.bot, x2: lay.width, y2: b.bot, stroke: theme.gridMajor, 'stroke-dasharray': '2 3' }),
      h('path', { d: p.toString(), stroke: sig.color, 'stroke-width': 1.6, fill: 'none', 'stroke-linejoin': 'round' }),
      clipMarks,
      h('text', { x: 3, y: b.top + 9 * fs, 'font-family': FONT, 'font-size': 9 * fs, fill: theme.muted }, TP.units.fmtNum(b.max) + ' ' + unit),
      h('text', { x: 3, y: b.bot - 2, 'font-family': FONT, 'font-size': 9 * fs, fill: theme.muted }, TP.units.fmtNum(b.min) + ' ' + unit));
    return { node, violations: 0, clipped: clipMarks.length };
  }

  return { render, band, screenPoints, monotoneSlopes };
});
