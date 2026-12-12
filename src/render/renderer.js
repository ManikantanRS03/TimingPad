// §12.3 — the renderer is a pure function of (doc, options, layout) -> SVG tree.
// renderScreen() returns the ruler and body for the editor; renderExport()
// returns one self-contained SVG (inline styles, no CSS) for all exports (§10).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.renderer = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  function defs(theme) {
    const { h } = TP.svg;
    return h('defs', {},
      h('pattern', { id: 'tp-hatch', patternUnits: 'userSpaceOnUse', width: 6, height: 6, patternTransform: 'rotate(45)' },
        h('rect', { x: 0, y: 0, width: 6, height: 6, fill: theme.xfill }),
        h('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: theme.hatch, 'stroke-width': 1.2 })),
      h('marker', { id: 'tp-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' },
        h('path', { d: 'M0 0L10 5L0 10Z', fill: theme.fg })),
      h('marker', { id: 'tp-arrow-s', viewBox: '0 0 10 10', refX: 1, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' },
        h('path', { d: 'M10 0L0 5L10 10Z', fill: theme.fg })));
  }

  function themeOf(name) { return TP.svg.THEMES[name] || TP.svg.THEMES.light; }

  /** Waves, grid, gaps and annotations in body coordinates. */
  function renderBody(doc, lay, theme, opts) {
    opts = opts || {};
    const { h } = TP.svg;
    const height = Math.max(lay.height, 1);
    const stats = { violations: 0, clipped: 0 };
    const showGrid = opts.grid != null ? opts.grid : doc.view.showGrid !== false;
    const ann = opts.annotations === false ? null : TP.annotationsRender.render(doc, lay, theme, height);
    const waves = [];
    for (const row of lay.rows) {
      if (row.type !== 'signal') continue;
      const s = row.signal;
      if (s.kind === 'spacer') continue;
      let r;
      if (s.kind === 'analog') r = TP.waveAnalog.render(doc, s, row, lay, theme, opts);
      else r = TP.waveDigital.render(doc, s, row, lay, theme, opts);
      stats.violations += r.violations || 0;
      stats.clipped += r.clipped || 0;
      waves.push(r.node);
    }
    const node = h('g', { class: 'tp-body' },
      showGrid ? TP.axis.grid(doc, lay, theme, height) : null,
      ann ? ann.back : null,
      waves,
      TP.gapsRender.body(doc, lay, theme, height),
      ann ? ann.front : null);
    return { node, stats, rulerAnn: ann ? ann.ruler : null };
  }

  function renderRuler(doc, lay, theme, rulerAnn) {
    const { h } = TP.svg;
    return h('g', {}, TP.axis.ruler(doc, lay, theme), TP.gapsRender.ruler(doc, lay, theme), rulerAnn || null);
  }

  /**
   * Editor rendering. Returns { ruler, body, layout, stats } where ruler and
   * body are <svg> trees.
   */
  function renderScreen(doc, ui) {
    ui = ui || {};
    const { h } = TP.svg;
    const theme = themeOf(doc.view.theme);
    const lay = TP.layout.createLayout(doc, { tickWidth: ui.tickWidth });
    const b = renderBody(doc, lay, theme, { viewRange: ui.viewRange });
    const W = Math.max(lay.width, 1);
    const body = h('svg', { xmlns: TP.svg.NS, width: W, height: Math.max(lay.height, 1), class: 'tp-svg-body' }, defs(theme), b.node);
    const ruler = h('svg', { xmlns: TP.svg.NS, width: W, height: lay.rulerHeight || 1, class: 'tp-svg-ruler' }, renderRuler(doc, lay, theme, b.rulerAnn));
    return { ruler, body, layout: lay, stats: b.stats };
  }

  function nameColumn(doc, lay, theme, x0, width) {
    const { h, FONT, textWidth } = TP.svg;
    const fs = lay.fs || 1;
    const nodes = [];
    const groupSpans = new Map();
    for (const row of lay.rows) {
      if (row.type === 'group') {
        nodes.push(h('text', { x: x0 + 6, y: row.y + row.h / 2 + 4 * fs, 'font-family': FONT, 'font-size': 11 * fs, 'font-weight': 'bold', fill: theme.group }, row.group.name + (row.group.collapsed ? ' ▸' : '')));
        groupSpans.set(row.group.id, { y0: row.y + row.h, y1: row.y + row.h });
        continue;
      }
      const s = row.signal;
      const indent = row.group ? 14 : 6;
      if (row.group && groupSpans.has(row.group)) groupSpans.get(row.group).y1 = row.y + row.h;
      const y = row.y + row.h / 2 + 4 * fs;
      const label = s.name;
      nodes.push(h('text', { x: x0 + indent, y, 'font-family': FONT, 'font-size': 12 * fs, fill: s.kind === 'spacer' ? theme.muted : theme.name, 'font-style': s.kind === 'spacer' ? 'italic' : null }, label));
      if (TP.registry.get(s, 'activeLow')) {
        const w = textWidth(label, 12 * fs);
        nodes.push(h('line', { x1: x0 + indent, y1: y - 11 * fs, x2: x0 + indent + w, y2: y - 11 * fs, stroke: theme.name, 'stroke-width': 1 }));
      }
    }
    for (const sp of groupSpans.values()) {
      if (sp.y1 > sp.y0) nodes.push(h('path', { d: 'M' + (x0 + 9) + ' ' + (sp.y0 + 2) + 'L' + (x0 + 6) + ' ' + (sp.y0 + 2) + 'L' + (x0 + 6) + ' ' + (sp.y1 - 2) + 'L' + (x0 + 9) + ' ' + (sp.y1 - 2), stroke: theme.group, fill: 'none' }));
    }
    return h('g', { class: 'tp-names' }, nodes);
  }

  function nameWidthFor(doc, lay) {
    let w = 40;
    for (const row of lay.rows) {
      const t = row.type === 'group' ? row.group.name : row.signal.name;
      w = Math.max(w, TP.svg.textWidth(t, 12 * (lay.fs || 1)) + (row.group || row.type === 'group' ? 22 : 14));
    }
    return Math.ceil(w + 8);
  }

  /**
   * Clean export SVG (§10). opts: theme, background ('white'|'transparent'|
   * 'theme'), include {title, axis, grid, names, annotations}, range,
   * signalIds, tickWidth.
   */
  function renderExport(doc, opts) {
    opts = opts || {};
    const { h, FONT } = TP.svg;
    const inc = Object.assign({ title: true, axis: true, grid: true, names: true, annotations: true }, opts.include || {});
    const theme = themeOf(opts.theme || 'light');
    const lay = TP.layout.createLayout(doc, { tickWidth: opts.tickWidth, range: opts.range, signalIds: opts.signalIds });
    const margin = 10;
    const title = inc.title && doc.meta && doc.meta.title ? doc.meta.title : '';
    const titleH = title ? Math.round(26 * lay.fs) : 0;
    const rulerH = inc.axis && doc.view.showTimeAxis !== false ? lay.rulerHeight : 0;
    const nameW = inc.names ? nameWidthFor(doc, lay) : 0;
    const W = Math.ceil(margin * 2 + nameW + lay.width);
    const H = Math.ceil(margin * 2 + titleH + rulerH + lay.height);
    const b = renderBody(doc, lay, theme, { grid: inc.grid && doc.view.showGrid !== false, annotations: inc.annotations });
    const bg = opts.background === 'transparent' ? null : (opts.background === 'theme' ? theme.bg : '#ffffff');
    const x0 = margin + nameW, yRuler = margin + titleH, yBody = yRuler + rulerH;
    const svg = h('svg', { xmlns: TP.svg.NS, width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'font-family': FONT },
      defs(theme),
      bg ? h('rect', { x: 0, y: 0, width: W, height: H, fill: bg }) : null,
      title ? h('text', { x: margin, y: margin + 15 * lay.fs, 'font-family': FONT, 'font-size': 15 * lay.fs, 'font-weight': 'bold', fill: theme.fg }, title) : null,
      inc.names ? h('g', { transform: 'translate(0 ' + yBody + ')' }, nameColumn(doc, lay, theme, margin, nameW)) : null,
      rulerH ? h('g', { transform: 'translate(' + x0 + ' ' + yRuler + ')' }, renderRuler(doc, lay, theme, b.rulerAnn)) : null,
      h('g', { transform: 'translate(' + x0 + ' ' + yBody + ')' }, b.node));
    if (bg === null && rulerH) {
      // ruler draws its own background rect; make it transparent too
      svg.children.forEach(function strip(n) { if (n && n.children) { if (n.tag === 'rect' && n.attrs.fill === theme.bg && n.attrs.height === lay.rulerHeight) n.attrs.fill = 'none'; n.children.forEach(strip); } });
    }
    return { svg, width: W, height: H, layout: lay, stats: b.stats };
  }

  function exportSvgString(doc, opts) {
    const r = renderExport(doc, opts);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + TP.svg.toString(r.svg, true) + '\n';
  }

  return { renderScreen, renderExport, exportSvgString, renderBody, themeOf, nameWidthFor };
});
