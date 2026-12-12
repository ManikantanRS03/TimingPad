// §6.1, AC-1.3 — time ruler and grid.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.axis = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  /** Label interval in ticks so labels don't overlap at this zoom (1/2/5 x 10^n). */
  function labelInterval(doc, lay) {
    const U = TP.units;
    const sample = U.fmtNum(TP.model.timeOfTick(doc, lay.to)) + ' ' + doc.time.unit;
    const sample2 = U.fmtNum(doc.time.start + doc.time.step * 0.5) + ' ' + doc.time.unit;
    const px = Math.max(TP.svg.textWidth(sample, 10 * lay.fs), TP.svg.textWidth(sample2, 10 * lay.fs)) + 12;
    return U.niceStep(px / lay.tickWidth);
  }

  function minorInterval(lay) { return lay.tickWidth >= 5 ? 1 : TP.units.niceStep(5 / lay.tickWidth); }

  function grid(doc, lay, theme, height) {
    const { h, path } = TP.svg;
    const major = labelInterval(doc, lay);
    const minor = minorInterval(lay);
    const pMinor = path(), pMajor = path();
    const start = Math.ceil(lay.from / minor) * minor;
    for (let t = start; t <= lay.to; t += minor) {
      const x = lay.tickX(t);
      ((t % major === 0) ? pMajor : pMinor).M(x, 0).L(x, height);
    }
    return h('g', { class: 'tp-grid' },
      pMinor.empty() ? null : h('path', { d: pMinor.toString(), stroke: theme.grid, 'stroke-width': 1, fill: 'none' }),
      pMajor.empty() ? null : h('path', { d: pMajor.toString(), stroke: theme.gridMajor, 'stroke-width': 1, fill: 'none' }));
  }

  function ruler(doc, lay, theme) {
    const { h, path, FONT } = TP.svg;
    const H = lay.rulerHeight;
    const major = labelInterval(doc, lay);
    const minor = minorInterval(lay);
    const p = path();
    const labels = [];
    const start = Math.ceil(lay.from / minor) * minor;
    for (let t = start; t <= lay.to; t += minor) {
      const x = lay.tickX(t);
      const isMajor = t % major === 0;
      p.M(x, H).L(x, H - (isMajor ? 8 : 4));
      if (isMajor) {
        const time = TP.model.timeOfTick(doc, t);
        const text = TP.units.fmtNum(time) + (t === lay.from || labels.length === 0 ? ' ' + doc.time.unit : '');
        const afterGap = lay.gapRegions.some((r) => r.gap.tick === t);
        const anchor = t === lay.to ? 'end' : (t === lay.from || afterGap ? 'start' : 'middle');
        labels.push(h('text', { x: x + (anchor === 'start' ? 2 : 0), y: H - 11 * lay.fs, 'font-family': FONT, 'font-size': 10 * lay.fs, fill: theme.axis, 'text-anchor': anchor }, text));
      }
    }
    return h('g', { class: 'tp-ruler' },
      h('rect', { x: 0, y: 0, width: lay.width, height: H, fill: theme.bg }),
      h('path', { d: p.toString(), stroke: theme.axis, 'stroke-width': 1, fill: 'none' }),
      h('line', { x1: 0, y1: H - 0.5, x2: lay.width, y2: H - 0.5, stroke: theme.axis, 'stroke-width': 1 }),
      labels);
  }

  return { grid, ruler, labelInterval };
});
