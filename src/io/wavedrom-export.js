// §8.1–8.3 — WaveDrom WaveJSON export. One WaveDrom slot = one tick.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.wavedromExport = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const DEFAULTS = {
    compactClocks: true, tickNumbers: false, prefixNumbers: false, busColors: 'none', // 'none'|'cycle'|'match'
    gapsAsSlot: false, analog: 'bus', hscale: 1, footer: false,
  };

  const BIT_CH = { '0': '0', '1': '1', x: 'x', z: 'z', h: 'h', l: 'l', u: 'u', d: 'd' };

  function hashIdx(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 2 + (h % 8); }

  function busText(v, sig, opts) {
    const V = TP.values;
    if (opts.prefixNumbers && V.isNumeric(v, sig.radix, sig.width)) {
      const p = { hex: '0x', bin: '0b', oct: '0o' }[sig.radix];
      if (p) return p + v;
    }
    return String(v);
  }

  /** Compact clock form possible? (§8.2) */
  function compactClock(doc, sig, opts, hasNodes) {
    if (!opts.compactClocks || hasNodes || !sig.gen || sig.gen.type !== 'clock') return null;
    if (doc.gaps.length) return null;
    const g = sig.gen;
    const f = TP.generators.gridFit(g, doc.time);
    if (!f.fits || f.initTicks !== f.otherTicks || f.phaseR !== 0) return null;
    if ((g.startTick || 0) !== 0 || (g.stopTick != null && g.stopTick < doc.time.ticks)) return null;
    const P = f.initR + f.otherR;
    if (doc.time.ticks % P !== 0) return null;
    const arrows = TP.registry.get(sig, 'edgeArrows') !== 'none';
    let c = g.initial === '1' ? 'p' : 'n';
    if (arrows) c = c.toUpperCase();
    return { wave: c + '.'.repeat(doc.time.ticks / P - 1), period: P };
  }

  /**
   * Per-tick wave characters with gaps. Returns {chars[], data[]} where chars
   * has one entry per tick (or ticks + gaps with gapsAsSlot).
   */
  function encode(doc, sig, opts, summary) {
    const ticks = doc.time.ticks;
    const M = TP.model;
    const gapSet = new Set(doc.gaps.map((g) => g.tick));
    let dense;
    const isBus = sig.kind === 'bus' || sig.kind === 'analog';
    if (sig.kind === 'analog') {
      const pts = M.valuesOf(sig, doc);
      dense = new Array(ticks);
      let k = 0, cur = pts.length ? pts[0][1] : 0;
      for (let t = 0; t < ticks; t++) {
        while (k < pts.length && pts[k][0] <= t + 1e-9) { cur = pts[k][1]; k++; }
        dense[t] = TP.units.fmtNum(cur, 3);
      }
    } else {
      dense = M.toDense(M.valuesOf(sig, doc), ticks, M.defaultValue(sig));
    }
    const chars = [], data = [];
    let pending = false, segNo = 0;
    const emit = (t) => {
      const raw = dense[t];
      const v = M.strip(raw);
      if (!isBus) return BIT_CH[v] || 'x';
      if (/^x$/i.test(v)) return 'x';
      if (/^z$/i.test(v)) return 'z';
      const label = sig.labels && sig.labels[t];
      data.push(label != null ? String(label) : busText(v, sig, opts));
      segNo++;
      if (opts.busColors === 'cycle') return String(2 + ((segNo - 1) % 8));
      if (opts.busColors === 'match') return String(hashIdx(v));
      return '=';
    };
    for (let t = 0; t < ticks; t++) {
      const changed = t === 0 || M.isBang(dense[t]) || M.strip(dense[t]) !== M.strip(dense[t - 1]);
      if (gapSet.has(t)) {
        if (opts.gapsAsSlot) chars.push('|');
        else {
          chars.push('|');
          if (changed) {
            pending = true;
            summary.push('"' + sig.name + '": change at tick ' + t + ' falls on a gap; written at tick ' + (t + 1) + '.');
          }
          continue;
        }
      }
      if (changed || pending) { chars.push(emit(t)); pending = false; } else chars.push('.');
    }
    return { chars, data };
  }

  function nodeString(doc, sig, len, opts, summary) {
    const nodes = (doc.annotations || []).filter((a) => a.type === 'node' && a.signal === sig.id);
    if (!nodes.length) return null;
    const arr = new Array(len).fill('.');
    for (const n of nodes) {
      let idx = Math.round(n.tick);
      if (opts.gapsAsSlot) idx += doc.gaps.filter((g) => g.tick <= n.tick).length;
      if (idx < 0 || idx >= len) continue;
      const name = String(n.name || '');
      if (name.length !== 1) summary.push('Node name "' + name + '" shortened to one character.');
      arr[idx] = name.charAt(0) || 'a';
    }
    return arr.join('');
  }

  function exportSignal(doc, sig, opts, summary) {
    if (sig.kind === 'spacer') return {};
    if (sig.kind === 'analog' && opts.analog === 'omit') return null;
    const hasNodes = (doc.annotations || []).some((a) => a.type === 'node' && a.signal === sig.id);
    const out = { name: sig.name };
    const cc = sig.kind === 'clock' ? compactClock(doc, sig, opts, hasNodes) : null;
    if (cc) {
      out.wave = cc.wave;
      out.period = cc.period;
      return out;
    }
    const enc = encode(doc, sig, opts, summary);
    out.wave = enc.chars.join('');
    if (enc.data.length) out.data = enc.data;
    const node = nodeString(doc, sig, enc.chars.length, opts, summary);
    if (node) out.node = node;
    return out;
  }

  /**
   * Export. Returns { json, text, summary[] }.
   */
  function exportDoc(doc, options) {
    const opts = Object.assign({}, DEFAULTS, options || {});
    const summary = [];
    const groups = new Map((doc.groups || []).map((g) => [g.id, g]));
    const signal = [];
    let curGroup = null, curArr = null;
    let delays = 0, analogs = 0, setupHold = 0;
    for (const s of doc.signals) {
      if (s.props && s.props.hidden) continue;
      if (s.props && +s.props.delay) delays++;
      if (s.props && s.props.setupHold) setupHold++;
      if (s.kind === 'analog') analogs++;
      const e = exportSignal(doc, s, opts, summary);
      if (!e) continue;
      const g = s.group && groups.get(s.group);
      if (g) {
        if (curGroup !== g.id) { curGroup = g.id; curArr = [g.name]; signal.push(curArr); }
        curArr.push(e);
      } else { curGroup = null; signal.push(e); }
    }
    const json = { signal };
    const title = doc.meta && doc.meta.title;
    if (title || opts.tickNumbers) {
      json.head = {};
      if (title) json.head.text = title;
      if (opts.tickNumbers) json.head.tick = 0;
    }
    if (opts.footer) json.foot = { text: 'step = ' + TP.units.fmtNum(doc.time.step) + ' ' + doc.time.unit };
    const hs = Math.max(1, Math.min(4, Math.round(opts.hscale || 1)));
    if (hs !== 1) json.config = { hscale: hs };
    // arrows -> edge
    const anns = doc.annotations || [];
    const nodeByName = new Map(anns.filter((a) => a.type === 'node').map((a) => [a.name, a]));
    const edge = [];
    let dropped = 0;
    for (const a of anns) {
      if (a.type === 'arrow') {
        const op = a.style === 'straight' ? '->' : a.style === 'bracket' ? '<->' : '~>';
        let label = a.label || '';
        if (label === 'auto') {
          const na = nodeByName.get(a.from), nb = nodeByName.get(a.to);
          label = na && nb ? TP.annotationsRender.arrowLabel(doc, a, na, nb) : '';
        }
        edge.push(String(a.from).charAt(0) + op + String(a.to).charAt(0) + (label ? ' ' + label : ''));
      } else if (a.type !== 'node') dropped++;
    }
    if (edge.length) json.edge = edge;
    if (dropped) summary.push(dropped + ' annotation(s) (markers, text, regions) not supported in WaveDrom.');
    if (delays) summary.push(delays + ' signal delay(s) (tCO) dropped: no WaveDrom equivalent.');
    if (setupHold) summary.push('Setup/hold windows are not exported.');
    if (analogs && opts.analog !== 'omit') summary.push(analogs + ' analog signal(s) exported as sampled buses.');
    if (analogs && opts.analog === 'omit') summary.push(analogs + ' analog signal(s) left out.');
    if (doc.gaps.length && !opts.gapsAsSlot) summary.push('In WaveDrom, each gap takes the place of one tick.');
    if (doc.gaps.some((g) => g.span)) summary.push('Gap time spans are lost.');
    if (doc.time.start) summary.push('Start time (' + doc.time.start + ' ' + doc.time.unit + ') is lost.');
    return { json, text: stringify(json), summary };
  }

  // JSON on one line with spaces; string contents are never touched because
  // JSON.stringify escapes newlines inside strings.
  function oneLine(v) { return JSON.stringify(v, null, 1).replace(/\n\s*/g, ' '); }

  /** Readable JSON: one signal per line. */
  function stringify(json) {
    const lines = ['{'];
    const keys = Object.keys(json);
    keys.forEach((k, ki) => {
      const comma = ki < keys.length - 1 ? ',' : '';
      if (k === 'signal') {
        lines.push('  "signal": [');
        const fmt = (e, ind) => {
          if (Array.isArray(e)) {
            const inner = e.map((x, i) => (i === 0 ? ind + '  ' + JSON.stringify(x) : fmt(x, ind + '  ')));
            return ind + '[\n' + inner.join(',\n') + '\n' + ind + ']';
          }
          return ind + oneLine(e);
        };
        json.signal.forEach((e, i) => lines.push(fmt(e, '    ') + (i < json.signal.length - 1 ? ',' : '')));
        lines.push('  ]' + comma);
      } else {
        lines.push('  ' + JSON.stringify(k) + ': ' + oneLine(json[k]) + comma);
      }
    });
    lines.push('}');
    return lines.join('\n') + '\n';
  }

  return { DEFAULTS, exportDoc, stringify };
});
