// §5.9 — nodes, arrows, markers, text and regions.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.annotationsRender = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  function nodePos(doc, lay, node) {
    const row = lay.rowOf(node.signal);
    if (!row) return null;
    const L = TP.waveDigital.levels(row, row.signal);
    return { x: lay.tickX(node.tick), y: L.mid, tick: node.tick };
  }

  /** Text of an arrow label; "auto" shows the time difference (§5.9). */
  function arrowLabel(doc, a, na, nb) {
    if (a.label !== 'auto') return a.label || '';
    const dt = Math.abs(TP.model.timeOfTick(doc, nb.tick) - TP.model.timeOfTick(doc, na.tick));
    return TP.units.fmtNum(dt) + ' ' + doc.time.unit;
  }

  let FS = 1; // diagram text scale for the current render

  function labelBox(x, y, text, theme) {
    const { h, FONT, textWidth } = TP.svg;
    if (!text) return null;
    const w = textWidth(text, 10 * FS) + 6;
    return h('g', {},
      h('rect', { x: x - w / 2, y: y - 7 * FS, width: w, height: 13 * FS, rx: 2, fill: theme.bg, 'fill-opacity': 0.9 }),
      h('text', { x, y: y + 3.5 * FS, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 10 * FS, fill: theme.fg }, text));
  }

  function render(doc, lay, theme, height) {
    const { h, path, FONT } = TP.svg;
    FS = lay.fs || 1;
    const back = [], front = [], ruler = [];
    const anns = doc.annotations || [];
    const nodes = new Map();
    for (const a of anns) if (a.type === 'node') { const p = nodePos(doc, lay, a); if (p) nodes.set(a.name, p); }
    for (const a of anns) {
      const color = a.color || theme.marker;
      const sel = { 'data-ann': a.id };
      if (a.type === 'region') {
        if (a.to <= lay.from || a.from >= lay.to) continue;
        const x0 = lay.tickX(Math.max(lay.from, a.from)), x1 = lay.tickX(Math.min(lay.to, a.to));
        back.push(h('g', sel, h('rect', { x: x0, y: 0, width: Math.max(1, x1 - x0), height, fill: a.color || '#ffe08a', 'fill-opacity': theme.region }),
          a.label ? h('text', { x: (x0 + x1) / 2, y: 10 * FS, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 10 * FS, fill: theme.fg }, a.label) : null));
      } else if (a.type === 'marker') {
        if (a.tick < lay.from || a.tick > lay.to) continue;
        const x = lay.tickX(a.tick);
        front.push(h('line', Object.assign({ x1: x, y1: 0, x2: x, y2: height, stroke: color, 'stroke-width': 1, 'stroke-dasharray': '4 3' }, sel)));
        if (a.label) ruler.push(h('g', sel, h('text', { x: x + 3, y: 9 * FS, 'font-family': FONT, 'font-size': 9 * FS, 'font-weight': 'bold', fill: color }, a.label)));
      } else if (a.type === 'text') {
        const row = lay.rowOf(a.signal);
        if (!row || a.tick < lay.from || a.tick > lay.to) continue;
        front.push(h('text', Object.assign({ x: lay.tickX(a.tick) + 2, y: row.y + 10 * FS, 'font-family': FONT, 'font-size': 10 * FS, 'font-style': 'italic', fill: a.color || theme.fg }, sel), a.text || ''));
      } else if (a.type === 'node') {
        const p = nodes.get(a.name);
        if (!p) continue;
        front.push(h('g', sel, h('circle', { cx: p.x, cy: p.y, r: 2.5, fill: theme.fg }),
          a.name ? h('text', { x: p.x + 3, y: p.y - 4, 'font-family': FONT, 'font-size': 9 * FS, fill: theme.muted }, a.name) : null));
      } else if (a.type === 'arrow') {
        const pa = nodes.get(a.from), pb = nodes.get(a.to);
        if (!pa || !pb) continue;
        const text = arrowLabel(doc, a, pa, pb);
        const col = a.color || theme.fg;
        const stroke = { stroke: col, 'stroke-width': 1.2, fill: 'none' };
        if (a.style === 'bracket') {
          // dimension line above the nodes, or below them when there is no room
          const above = Math.min(pa.y, pb.y) - 14 >= 16;
          const y = above ? Math.min(pa.y, pb.y) - 14 : Math.max(pa.y, pb.y) + 14;
          const ext = above ? -4 : 4;
          front.push(h('g', sel,
            h('path', Object.assign({ d: path().M(pa.x, pa.y).L(pa.x, y + ext).M(pb.x, pb.y).L(pb.x, y + ext).toString(), 'stroke-dasharray': '2 2' }, stroke, { 'stroke-width': 0.8 })),
            h('line', Object.assign({ x1: pa.x, y1: y, x2: pb.x, y2: y, 'marker-start': 'url(#tp-arrow-s)', 'marker-end': 'url(#tp-arrow)' }, stroke)),
            labelBox((pa.x + pb.x) / 2, above ? y - 8 : y + 9, text, theme)));
        } else if (a.style === 'straight') {
          front.push(h('g', sel, h('line', Object.assign({ x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, 'marker-end': 'url(#tp-arrow)' }, stroke)),
            labelBox((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, text, theme)));
        } else {
          const dx = Math.max(12, Math.abs(pb.x - pa.x) / 2);
          front.push(h('g', sel, h('path', Object.assign({ d: path().M(pa.x, pa.y).C(pa.x + dx, pa.y, pb.x - dx, pb.y, pb.x, pb.y).toString(), 'marker-end': 'url(#tp-arrow)' }, stroke)),
            labelBox((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, text, theme)));
        }
      }
    }
    return { back: h('g', { class: 'tp-ann-back' }, back), front: h('g', { class: 'tp-ann-front' }, front), ruler: h('g', { class: 'tp-ann-ruler' }, ruler) };
  }

  return { render, nodePos, arrowLabel };
});
