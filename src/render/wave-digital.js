// §6.1 — bits, buses and clocks.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.waveDigital = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const strip = (v) => (typeof v === 'string' && v.charAt(0) === '!' ? v.slice(1) : v);

  /** Splits values into segments clipped to the layout range. */
  function segments(values, from, to) {
    const segs = [];
    for (let i = 0; i < values.length; i++) {
      const t0 = values[i][0];
      const t1 = i + 1 < values.length ? values[i + 1][0] : Infinity;
      if (t1 <= from || t0 >= to) continue;
      segs.push({ t0: Math.max(t0, from), t1: Math.min(t1, to), v: strip(values[i][1]), real: t0 > from && t0 > 0, idx: i });
    }
    return segs;
  }

  function levels(row, sig) {
    const hp = (sig.props && sig.props.height) || 1;
    const wh = Math.max(6, Math.min(row.h - 10, 16 * hp * Math.max(1, row.fs || 1)));
    const hi = row.y + (row.h - wh) / 2;
    return { hi, lo: hi + wh, mid: hi + wh / 2, wh };
  }

  function visible(opts, x0, x1) {
    const vr = opts && opts.viewRange;
    return !vr || (x1 >= vr.x0 - 40 && x0 <= vr.x1 + 40);
  }

  function setupHold(doc, sig, row, lay, theme, L, delay, changeTicks) {
    const { h } = TP.svg;
    const sh = TP.registry.get(sig, 'setupHold');
    if (!sh) return { nodes: [], violations: 0 };
    const edges = TP.snap.edgesFor(doc, sig, sh.edges || 'posedge');
    const nodes = [];
    let violations = 0;
    const su = +sh.setup || 0, ho = +sh.hold || 0;
    for (const e of edges) {
      if (e < lay.from || e > lay.to) continue;
      const xa = lay.tickX(Math.max(lay.from, e - su)), xb = lay.tickX(Math.min(lay.to, e + ho));
      nodes.push(h('rect', { x: xa, y: row.y + 2, width: Math.max(1, xb - xa), height: row.h - 4, fill: theme.setup, 'fill-opacity': 0.18 }));
      for (const t of changeTicks) {
        const tt = t + delay;
        if (tt > e - su && tt < e + ho) {
          violations++;
          const x = lay.tickX(tt);
          nodes.push(h('rect', { x: x - 4, y: L.hi - 3, width: 8, height: L.wh + 6, fill: 'none', stroke: theme.warn, 'stroke-width': 1.5, rx: 2 },
            h('title', {}, 'Setup/hold violation at tick ' + t)));
        }
      }
    }
    return { nodes, violations };
  }

  function renderBit(doc, sig, row, lay, theme, opts) {
    const { h, path } = TP.svg;
    const R = TP.registry;
    const values = TP.model.valuesOf(sig, doc);
    const L = levels(row, sig);
    const delay = TP.model.isGenerated(sig) ? 0 : +R.get(sig, 'delay') || 0;
    const s = R.get(sig, 'edgeStyle') === 'slope' ? Math.min(4, lay.tickWidth / 3) : 0;
    const arrows = R.get(sig, 'edgeArrows');
    const segs = segments(values, lay.from, lay.to);
    const pSolid = path(), pDash = path(), pZ = path(), arrowsP = path();
    const xboxes = [];
    const glitches = [];
    const lv = (v) => (v === '1' || v === 'h' || v === 'u' ? L.hi : v === '0' || v === 'l' || v === 'd' ? L.lo : v === 'z' ? L.mid : null);
    const xOf = (t, real) => (real ? lay.tickX(t + delay) : lay.tickX(t));
    segs.forEach((g, i) => {
      const x0 = xOf(g.t0, g.real);
      const nxt = segs[i + 1];
      const x1 = nxt ? xOf(nxt.t0, nxt.real) : lay.tickX(g.t1);
      if (!visible(opts, x0, x1)) return;
      const y = lv(g.v);
      const prev = segs[i - 1];
      const yp = prev ? lv(prev.v) : null;
      const slow = g.v === 'u' || g.v === 'd';
      const inW = g.real ? (slow ? Math.min((x1 - x0) * 0.7, lay.tickWidth * 1.2) : s / 2) : 0;
      const outW = nxt && nxt.real ? s / 2 : 0;
      if (y == null) {
        xboxes.push(h('path', { d: path().M(x0 + inW, L.hi).L(x1 - outW, L.hi).L(x1 - outW, L.lo).L(x0 + inW, L.lo).Z().toString(), fill: 'url(#tp-hatch)', stroke: theme.hatch, 'stroke-width': 1 }));
      } else {
        const p = g.v === 'z' ? pZ : (g.v === 'h' || g.v === 'l' ? pDash : pSolid);
        p.M(x0 + inW, y).L(x1 - outW, y);
      }
      if (g.real && prev) {
        // transition from previous level into this one
        const ya = yp == null ? (y == null ? null : (y === L.hi ? L.lo : L.hi)) : yp;
        if (y != null && ya != null) pSolid.M(x0 - (slow ? 0 : s / 2), ya).L(x0 + inW, y);
        else if (y == null && yp != null) pSolid.M(x0 - s / 2, yp).L(x0 + inW, yp === L.hi ? L.lo : L.hi);
        const rising = (yp === L.lo || yp === L.mid) && y === L.hi;
        const falling = (yp === L.hi || yp === L.mid) && y === L.lo;
        if ((rising && (arrows === 'posedge' || arrows === 'both'))) arrowsP.M(x0 - 3.5, L.mid + 3).L(x0, L.mid - 3).L(x0 + 3.5, L.mid + 3).Z();
        if ((falling && (arrows === 'negedge' || arrows === 'both'))) arrowsP.M(x0 - 3.5, L.mid - 3).L(x0, L.mid + 3).L(x0 + 3.5, L.mid - 3).Z();
      }
      if (R.get(sig, 'glitchMark') && g.real && nxt && g.t1 - g.t0 <= 1) glitches.push(glitchMark((x0 + x1) / 2, row.y + 9, theme));
    });
    const changeTicks = values.filter((e) => e[0] > 0).map((e) => e[0]);
    const sh = setupHold(doc, sig, row, lay, theme, L, delay, changeTicks);
    const node = h('g', { class: 'tp-wave tp-bit', 'data-id': sig.id },
      sh.nodes,
      xboxes,
      pZ.empty() ? null : h('path', { d: pZ.toString(), stroke: theme.z, 'stroke-width': 1.5, fill: 'none' }),
      pDash.empty() ? null : h('path', { d: pDash.toString(), stroke: sig.color, 'stroke-width': 1.5, 'stroke-dasharray': '4 3', fill: 'none' }),
      pSolid.empty() ? null : h('path', { d: pSolid.toString(), stroke: sig.color, 'stroke-width': 1.5, fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
      arrowsP.empty() ? null : h('path', { d: arrowsP.toString(), fill: sig.color, stroke: 'none' }),
      glitches);
    return { node, violations: sh.violations };
  }

  function glitchMark(x, y, theme) {
    const { h } = TP.svg;
    return h('g', {}, h('path', { d: 'M' + x + ' ' + (y - 6) + 'L' + (x + 5) + ' ' + (y + 2) + 'L' + (x - 5) + ' ' + (y + 2) + 'Z', fill: theme.warn }),
      h('title', {}, 'Glitch (one-tick pulse)'));
  }

  function fitText(text, avail, size) {
    const cw = size * 0.6;
    if (avail < cw * 1.5) return '';
    if (text.length * cw <= avail) return text;
    const n = Math.floor(avail / cw) - 1;
    return n >= 1 ? text.slice(0, n) + '…' : '';
  }

  function renderBus(doc, sig, row, lay, theme, opts) {
    const { h, path, MONO, shade } = TP.svg;
    const R = TP.registry;
    const V = TP.values;
    const values = TP.model.valuesOf(sig, doc);
    const L = levels(row, sig);
    const delay = TP.model.isGenerated(sig) ? 0 : +R.get(sig, 'delay') || 0;
    const slope = R.get(sig, 'edgeStyle') === 'slope' ? Math.min(4, lay.tickWidth / 3) : 0;
    const showValues = R.get(sig, 'showValues') !== false;
    const segs = segments(values, lay.from, lay.to);
    const fill = shade(sig.color, theme.tintAmount, theme.bg);
    const nodes = [];
    const pZ = path();
    const glitches = [];
    const fontSize = Math.min(12 * (lay.fs || 1), Math.max(8, L.wh - 3));
    const xOf = (t, real) => (real ? lay.tickX(t + delay) : lay.tickX(t));
    let segNo = 0;
    segs.forEach((g, i) => {
      const nxt = segs[i + 1];
      const x0 = xOf(g.t0, g.real);
      const x1 = nxt ? xOf(nxt.t0, nxt.real) : lay.tickX(g.t1);
      if (!/^[xz]$/i.test(g.v)) segNo++;
      if (!visible(opts, x0, x1)) return;
      const w = x1 - x0;
      const sl = Math.min(slope, w / 2);
      const ls = g.real ? sl : 0, rs = nxt && nxt.real ? sl : 0;
      if (/^z$/i.test(g.v)) {
        pZ.M(x0, L.mid).L(x1, L.mid);
        return;
      }
      const d = path().M(x0, L.mid).L(x0 + ls, L.hi).L(x1 - rs, L.hi).L(x1, L.mid).L(x1 - rs, L.lo).L(x0 + ls, L.lo).Z().toString();
      if (/^x$/i.test(g.v)) {
        nodes.push(h('path', { d, fill: 'url(#tp-hatch)', stroke: theme.hatch, 'stroke-width': 1 }));
        return;
      }
      const label = sig.labels && sig.labels[values[g.idx][0]];
      const full = label != null ? String(label) : V.displayText(g.v, sig, segNo);
      const overflow = sig.radix !== 'label' && !V.fitsWidth(g.v, sig.radix, sig.width || 8);
      const avail = w - ls - rs - 3;
      let fs = fontSize;
      let text = showValues ? fitText(full, avail, fs) : '';
      const small = 9 * Math.min(1, lay.fs || 1);
      if (showValues && text !== full && fs > small) { const t9 = fitText(full, avail, small); if (t9 === full) { text = t9; fs = small; } }
      nodes.push(h('g', {},
        h('path', { d, fill, stroke: sig.color, 'stroke-width': 1.2 }),
        text ? h('text', { x: (x0 + x1) / 2, y: L.mid + fs * 0.36, 'text-anchor': 'middle', 'font-family': MONO, 'font-size': fs, fill: overflow ? theme.warn : theme.fg }, text) : null,
        h('title', {}, full + (overflow ? ' (too wide for ' + sig.width + ' bits)' : ''))));
      if (R.get(sig, 'glitchMark') && g.real && nxt && g.t1 - g.t0 <= 1) glitches.push(glitchMark((x0 + x1) / 2, row.y + 9, theme));
    });
    const changeTicks = values.filter((e) => e[0] > 0).map((e) => e[0]);
    const sh = setupHold(doc, sig, row, lay, theme, L, delay, changeTicks);
    const node = h('g', { class: 'tp-wave tp-bus', 'data-id': sig.id },
      sh.nodes,
      pZ.empty() ? null : h('path', { d: pZ.toString(), stroke: theme.z, 'stroke-width': 1.5, fill: 'none' }),
      nodes, glitches);
    return { node, violations: sh.violations };
  }

  function render(doc, sig, row, lay, theme, opts) {
    if (sig.kind === 'bus') return renderBus(doc, sig, row, lay, theme, opts);
    return renderBit(doc, sig, row, lay, theme, opts);
  }

  /** Transition x positions for edge hit testing (AC-4.5). */
  function transitionXs(doc, sig, lay) {
    if (TP.model.isGenerated(sig)) return [];
    const delay = +TP.registry.get(sig, 'delay') || 0;
    return sig.values.filter((e) => e[0] > lay.from && e[0] < lay.to).map((e) => ({ tick: e[0], x: lay.tickX(e[0] + delay) }));
  }

  return { render, segments, levels, transitionXs };
});
