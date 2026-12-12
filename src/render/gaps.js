// §5.7, §6.1, AC-6.2 — gaps drawn as "//" across all rows and the ruler.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.gapsRender = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  function slashes(p, x, w, top, bot) {
    const a = Math.max(2, w * 0.2), off = w * 0.35;
    p.M(x + a, bot).L(x + a + off, top);
    p.M(x + w - a - off, bot).L(x + w - a, top);
  }

  function body(doc, lay, theme, height) {
    const { h, path } = TP.svg;
    const nodes = [];
    for (const r of lay.gapRegions) {
      const p = path();
      for (const row of lay.rows) slashes(p, r.x, r.w, row.y + 3, row.y + row.h - 3);
      nodes.push(h('g', { class: 'tp-gap', 'data-gap': r.gap.id },
        h('rect', { x: r.x, y: 0, width: r.w, height, fill: theme.gapBg }),
        h('path', { d: p.toString(), stroke: theme.axis, 'stroke-width': 1.2, fill: 'none' }),
        h('title', {}, 'Gap' + (r.gap.label ? ': ' + r.gap.label : '') + (r.gap.span ? ' (skips ' + r.gap.span + ' ticks)' : ''))));
    }
    return h('g', { class: 'tp-gaps' }, nodes);
  }

  function ruler(doc, lay, theme) {
    const { h, path, FONT } = TP.svg;
    const H = lay.rulerHeight;
    const nodes = [];
    for (const r of lay.gapRegions) {
      const p = path();
      slashes(p, r.x, r.w, H - 12, H);
      nodes.push(h('g', {},
        h('rect', { x: r.x, y: H - 13, width: r.w, height: 13, fill: theme.bg }),
        h('path', { d: p.toString(), stroke: theme.axis, 'stroke-width': 1.2, fill: 'none' }),
        r.gap.label ? h('text', { x: r.x + r.w / 2, y: 8 * lay.fs, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 9 * lay.fs, 'font-style': 'italic', fill: theme.axis }, r.gap.label) : null));
    }
    return h('g', { class: 'tp-ruler-gaps' }, nodes);
  }

  return { body, ruler };
});
