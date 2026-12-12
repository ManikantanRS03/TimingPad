// §5 — document factory, normalization, value lookup and pure edit operations.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.model = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const LIMITS = { signals: 500, ticks: 100000 }; // §3.4
  const KINDS = ['bit', 'bus', 'clock', 'analog', 'spacer'];
  const BIT_VALUES = ['0', '1', 'x', 'z', 'h', 'l', 'u', 'd'];
  const PALETTE = ['#2a6fdb', '#27ae60', '#8e44ad', '#c0392b', '#d35400', '#16a085',
    '#2c3e50', '#b7950b', '#e84393', '#0984e3', '#6c5ce7', '#00838f'];

  const V = () => TP.values;
  const isBang = (v) => typeof v === 'string' && v.charAt(0) === '!';
  const strip = (v) => (isBang(v) ? v.slice(1) : v);

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function nowIso() { return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); }

  const DEFAULT_VIEW = { tickWidth: 24, rowHeight: 28, gapWidth: 16, showGrid: true, showTimeAxis: true, theme: 'light' };

  /** New empty document (OQ-5 default: 5 ns step, 40 ticks). */
  function createDocument(opts) {
    opts = opts || {};
    const t = nowIso();
    return {
      format: 'timingpad',
      version: 1,
      meta: { title: opts.title || 'Untitled', description: '', created: t, modified: t },
      time: Object.assign({ unit: 'ns', start: 0, step: 5, ticks: 40 }, opts.time || {}),
      signals: [],
      groups: [],
      gaps: [],
      annotations: [],
      view: Object.assign({}, DEFAULT_VIEW, opts.view || {}),
    };
  }

  function allIds(doc) {
    const ids = [];
    for (const k of ['signals', 'gaps', 'groups', 'annotations']) for (const o of doc[k] || []) if (o && o.id) ids.push(o.id);
    return ids;
  }

  /** Next free id with a prefix: s1, s2 ... (§5.1). */
  function nextId(doc, prefix) {
    let max = 0;
    const re = new RegExp('^' + prefix + '(\\d+)$');
    for (const id of allIds(doc)) { const m = re.exec(id); if (m) max = Math.max(max, +m[1]); }
    return prefix + (max + 1);
  }

  function pickColor(doc) {
    const used = new Set((doc.signals || []).map((s) => (s.color || '').toLowerCase()));
    for (const c of PALETTE) if (!used.has(c)) return c;
    return PALETTE[(doc.signals || []).length % PALETTE.length];
  }

  /** Parses "addr[31:0]" -> {base:'addr', width:32} (AC-2.2). */
  function parseNameWidth(name) {
    const m = /^(.*?)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]\s*$/.exec(String(name || ''));
    if (!m) return null;
    return { base: m[1], width: Math.abs(+m[2] - +m[3]) + 1, msb: +m[2], lsb: +m[3] };
  }

  function baseName(name) {
    const p = parseNameWidth(name);
    return p ? p.base : String(name || '');
  }

  function defaultValue(sig) { return sig.kind === 'bus' ? 'x' : '0'; }

  /** Creates a signal with defaults filled in. Does not add it to the doc. */
  function createSignal(doc, opts) {
    opts = opts || {};
    const kind = opts.kind || 'bit';
    const sig = {
      id: opts.id || nextId(doc, 's'),
      name: opts.name != null ? opts.name : 'sig',
      kind,
      width: kind === 'bus' ? Math.max(2, opts.width || 8) : 1,
      color: opts.color || pickColor(doc),
      radix: opts.radix || (kind === 'bus' ? 'hex' : 'bin'),
      group: opts.group || null,
      props: opts.props || {},
      gen: opts.gen || null,
      values: opts.values || [],
      labels: opts.labels || {},
      enum: opts.enum || null,
    };
    if (kind === 'analog') {
      sig.analog = Object.assign({ min: 0, max: 3.3, unit: 'V', interp: 'linear', rowScale: 3 }, opts.analog || {});
      delete sig.width;
      if (!opts.values) sig.values = [[0, sig.analog.min]];
    } else if (kind === 'spacer') {
      sig.values = [];
    } else if (!opts.values && !sig.gen) {
      sig.values = [[0, opts.initial != null ? String(opts.initial) : defaultValue(sig)]];
    }
    if (kind === 'clock' && !sig.gen) sig.gen = defaultClockGen(doc);
    return sig;
  }

  function defaultClockGen(doc) {
    return { type: 'clock', period: (doc.time.step || 5) * 2, periodUnit: doc.time.unit || 'ns', duty: 0.5, initial: '0', phase: 0, startTick: 0, stopTick: null, idle: '0' };
  }

  function isDigital(sig) { return sig.kind === 'bit' || sig.kind === 'bus' || sig.kind === 'clock'; }
  function isGenerated(sig) { return !!(sig.gen && sig.gen.type); }

  function normBitValue(v) {
    if (typeof v === 'number') v = String(v);
    if (typeof v !== 'string') return 'x';
    const bang = isBang(v);
    const s = strip(v).toLowerCase();
    return (bang ? '!' : '') + (BIT_VALUES.includes(s) ? s : 'x');
  }

  /** §5.3 normalization of one signal's values. */
  function normalizeValues(sig, ticks) {
    if (!Array.isArray(sig.values)) sig.values = [];
    if (sig.kind === 'spacer') { sig.values = []; return sig; }
    if (sig.kind === 'analog') {
      const map = new Map();
      for (const e of sig.values) {
        if (!Array.isArray(e) || typeof e[0] !== 'number' || typeof e[1] !== 'number' || !isFinite(e[1])) continue;
        if (e[0] < 0 || e[0] > ticks) continue;
        map.set(e[0], e[1]);
      }
      sig.values = [...map.entries()].sort((a, b) => a[0] - b[0]);
      return sig;
    }
    if (isGenerated(sig) && sig.values.length === 0) return sig;
    const isBit = sig.kind !== 'bus';
    const map = new Map();
    for (const e of sig.values) {
      if (!Array.isArray(e)) continue;
      const t = Math.round(Number(e[0]));
      if (!(t >= 0) || t >= ticks) continue;
      let v = e[1];
      v = isBit ? normBitValue(v) : (v == null ? 'x' : String(v));
      if (isBang(v) && (isBit || /^[xz]$/i.test(strip(v)))) v = strip(v); // re-assert only for bus data
      map.set(t, v);
    }
    const sorted = [...map.entries()].sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [t, v] of sorted) {
      if (!out.length) {
        if (t > 0) out.push([0, defaultValue(sig)]);
        else { out.push([0, strip(v)]); continue; }
      }
      const prev = strip(out[out.length - 1][1]);
      if (strip(v) === prev && !isBang(v)) continue;
      out.push([t, v]);
    }
    if (!out.length) out.push([0, defaultValue(sig)]);
    sig.values = out;
    if (sig.labels) for (const k of Object.keys(sig.labels)) if (+k >= ticks) delete sig.labels[k];
    return sig;
  }

  /** Normalizes the whole document in place and returns it. */
  function normalize(doc) {
    doc.format = doc.format || 'timingpad';
    doc.version = doc.version || 1;
    doc.meta = doc.meta || {};
    doc.time = doc.time || { unit: 'ns', start: 0, step: 5, ticks: 40 };
    doc.time.ticks = Math.max(1, Math.round(doc.time.ticks || 1));
    for (const k of ['signals', 'groups', 'gaps', 'annotations']) if (!Array.isArray(doc[k])) doc[k] = [];
    doc.view = Object.assign({}, DEFAULT_VIEW, doc.view || {});
    const ticks = doc.time.ticks;
    for (const s of doc.signals) {
      if (!s.props) s.props = {};
      if (s.kind === 'clock' && !s.gen) s.kind = 'bit';
      normalizeValues(s, ticks);
    }
    const seen = new Set();
    doc.gaps = doc.gaps
      .filter((g) => Number.isInteger(g.tick) && g.tick > 0 && g.tick < ticks)
      .sort((a, b) => a.tick - b.tick)
      .filter((g) => (seen.has(g.tick) ? false : (seen.add(g.tick), true)));
    for (const g of doc.gaps) g.span = Math.max(0, Math.round(g.span || 0));
    return doc;
  }

  function findSignal(doc, id) { return doc.signals.find((s) => s.id === id) || null; }

  /** Values to draw/export: generated values when a generator is set. */
  function valuesOf(sig, doc) {
    if (isGenerated(sig) && TP.generators) return TP.generators.expand(sig, doc);
    return sig.values;
  }

  /** Index of the last entry with tick <= t (binary search). */
  function indexAt(values, t) {
    let lo = 0, hi = values.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (values[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  /** Value held at tick t (without the '!' marker). */
  function valueAt(values, t) {
    const i = indexAt(values, t);
    return i < 0 ? (values.length ? strip(values[0][1]) : undefined) : strip(values[i][1]);
  }

  function nextChange(values, t) {
    const i = indexAt(values, t);
    return i + 1 < values.length ? values[i + 1][0] : null;
  }

  // ---- dense helpers (simple and fast enough for <= 100k ticks) ----
  function toDense(values, ticks, def) {
    const d = new Array(ticks);
    let vi = 0;
    let cur = values.length ? strip(values[0][1]) : def;
    for (let t = 0; t < ticks; t++) {
      if (vi < values.length && values[vi][0] === t) {
        cur = strip(values[vi][1]);
        d[t] = values[vi][1];
        vi++;
      } else d[t] = cur;
    }
    return d;
  }

  function fromDense(d) {
    if (!d.length) return [];
    const out = [[0, strip(d[0])]];
    for (let t = 1; t < d.length; t++) {
      if (isBang(d[t]) || strip(d[t]) !== strip(d[t - 1])) out.push([t, d[t]]);
    }
    return out;
  }

  function dense(sig, ticks) { return toDense(sig.values, ticks, defaultValue(sig)); }

  function assertEditable(sig) {
    if (!sig) throw new Error('Signal not found');
    if (sig.props && sig.props.locked) throw new Error('Signal "' + sig.name + '" is locked');
    if (isGenerated(sig)) throw new Error('Signal "' + sig.name + '" is generated; detach it first');
  }

  /** Sets [from, to) to value; the value at `to` is kept (AC-4.1, AC-4.2). */
  function setRange(sig, from, to, value, ticks) {
    from = Math.max(0, Math.min(ticks, from)); to = Math.max(from, Math.min(ticks, to));
    if (to <= from) return sig;
    const d = dense(sig, ticks);
    const s = strip(value);
    for (let t = from; t < to; t++) d[t] = s;
    if (isBang(value) && from > 0) d[from] = value;
    sig.values = fromDense(d);
    return sig;
  }

  /** Bus edit: sets value from tick up to the next existing change (AC-4.3). */
  function setFrom(sig, tick, value, ticks) {
    const n = nextChange(sig.values, tick);
    return setRange(sig, tick, n == null ? ticks : n, value, ticks);
  }

  /** Moves the change at fromTick, clamped between its neighbours (AC-4.5). */
  function moveChange(sig, fromTick, toTick, ticks) {
    const k = sig.values.findIndex((e) => e[0] === fromTick);
    if (k <= 0) return fromTick;
    const lo = sig.values[k - 1][0] + 1;
    const hi = k + 1 < sig.values.length ? sig.values[k + 1][0] - 1 : ticks - 1;
    const t = Math.max(lo, Math.min(hi, Math.round(toTick)));
    sig.values[k][0] = t;
    return t;
  }

  /** Delete in a range: buses become x, bits take the value before (AC-4.6). */
  function clearRange(sig, from, to, ticks) {
    if (sig.kind === 'bus') return setRange(sig, from, to, 'x', ticks);
    const before = from > 0 ? valueAt(sig.values, from - 1) : '0';
    return setRange(sig, from, to, before, ticks);
  }

  const INV = { '0': '1', '1': '0', h: 'l', l: 'h', u: 'd', d: 'u' };
  function invertRange(sig, from, to, ticks) {
    if (sig.kind === 'bus') return sig;
    const d = dense(sig, ticks);
    for (let t = Math.max(0, from); t < Math.min(ticks, to); t++) {
      const v = strip(d[t]);
      d[t] = INV[v] || v;
    }
    sig.values = fromDense(d);
    return sig;
  }

  /** Shifts the content of [from, to) by dir (+1/-1) ticks (AC-4.6). */
  function shiftRange(sig, from, to, dir, ticks) {
    const d = dense(sig, ticks);
    const d2 = d.slice();
    if (dir > 0) {
      if (to >= ticks) return false;
      for (let t = to; t > from; t--) d2[t] = d[t - 1];
      d2[from] = from > 0 ? strip(d[from - 1]) : strip(d[from]);
    } else {
      if (from <= 0) return false;
      for (let t = from - 1; t < to - 1; t++) d2[t] = d[t + 1];
      d2[to - 1] = to < ticks ? strip(d[to]) : strip(d[to - 1]);
    }
    sig.values = fromDense(d2);
    return true;
  }

  function shiftTickRefs(doc, fn) {
    for (const g of doc.gaps) g.tick = fn(g.tick, 'gap');
    for (const a of doc.annotations) {
      if (typeof a.tick === 'number') a.tick = fn(a.tick, 'ann');
      if (a.type === 'region') { a.from = fn(a.from, 'ann'); a.to = fn(a.to, 'ann'); }
    }
    for (const s of doc.signals) {
      if (s.gen) {
        if (typeof s.gen.startTick === 'number') s.gen.startTick = fn(s.gen.startTick, 'gen');
        if (typeof s.gen.stopTick === 'number') s.gen.stopTick = fn(s.gen.stopTick, 'gen');
      }
      if (s.labels) {
        const nl = {};
        for (const k of Object.keys(s.labels)) { const t = fn(+k, 'label'); if (t != null) nl[t] = s.labels[k]; }
        s.labels = nl;
      }
    }
  }

  /** Inserts n ticks at `at` for all signals; later values and gaps move (AC-4.6, AC-6.4). */
  function insertTicks(doc, at, n) {
    if (doc.time.ticks + n > LIMITS.ticks) throw new Error('Tick limit (' + LIMITS.ticks + ') reached');
    const oldTicks = doc.time.ticks;
    doc.time.ticks += n;
    for (const s of doc.signals) {
      if (s.kind === 'analog') { for (const e of s.values) if (e[0] >= at) e[0] += n; continue; }
      if (!isDigital(s) || (isGenerated(s) && !s.values.length)) continue;
      const d = toDense(s.values, oldTicks, defaultValue(s));
      const fill = at > 0 ? strip(d[at - 1]) : strip(d[0]);
      d.splice(at, 0, ...new Array(n).fill(fill));
      s.values = fromDense(d);
    }
    shiftTickRefs(doc, (t) => (t >= at ? t + n : t));
    return doc;
  }

  /** Deletes ticks [from, from+n) for all signals; later values move left. */
  function deleteTicks(doc, from, n) {
    const oldTicks = doc.time.ticks;
    n = Math.min(n, oldTicks - from);
    if (n <= 0 || oldTicks - n < 1) throw new Error('Cannot delete all ticks');
    doc.time.ticks -= n;
    const end = from + n;
    for (const s of doc.signals) {
      if (s.kind === 'analog') {
        s.values = s.values.filter((e) => e[0] < from || e[0] >= end).map((e) => [e[0] >= end ? e[0] - n : e[0], e[1]]);
        continue;
      }
      if (!isDigital(s) || (isGenerated(s) && !s.values.length)) continue;
      const d = toDense(s.values, oldTicks, defaultValue(s));
      d.splice(from, n);
      s.values = fromDense(d);
    }
    doc.gaps = doc.gaps.filter((g) => g.tick <= from || g.tick > end);
    doc.annotations = doc.annotations.filter((a) => typeof a.tick !== 'number' || a.tick < from || a.tick >= end);
    shiftTickRefs(doc, (t, kind) => {
      if (kind === 'label' && t >= from && t < end) return null;
      return t >= end ? t - n : (t > from ? from : t);
    });
    return doc;
  }

  /** Copies a rectangle (signals x [from,to)). Returns a clip object. */
  function copyRect(doc, ids, from, to) {
    const ticks = doc.time.ticks;
    const rows = ids.map((id) => {
      const s = findSignal(doc, id);
      if (!s) return null;
      if (s.kind === 'analog') {
        return { kind: 'analog', points: valuesOf(s, doc).filter((e) => e[0] >= from && e[0] < to).map((e) => [e[0] - from, e[1]]) };
      }
      if (!isDigital(s)) return { kind: s.kind };
      const d = toDense(valuesOf(s, doc), ticks, defaultValue(s));
      return { kind: s.kind, width: s.width, radix: s.radix, dense: d.slice(from, to) };
    });
    return { width: to - from, rows };
  }

  /** Pastes a clip with its top-left at (first target signal, tick at). */
  function pasteRect(doc, targetIds, at, clip) {
    const ticks = doc.time.ticks;
    let pasted = 0;
    clip.rows.forEach((row, k) => {
      const s = findSignal(doc, targetIds[k]);
      if (!row || !s || (s.props && s.props.locked) || isGenerated(s)) return;
      if (row.kind === 'analog') {
        if (s.kind !== 'analog') return;
        s.values = s.values.filter((e) => e[0] < at || e[0] >= at + clip.width).concat(row.points.map((e) => [e[0] + at, e[1]]));
        normalizeValues(s, ticks);
        pasted++;
        return;
      }
      if (!row.dense || !isDigital(s) || s.kind === 'analog') return;
      if ((row.kind === 'bus') !== (s.kind === 'bus')) return;
      const d = dense(s, ticks);
      for (let i = 0; i < row.dense.length && at + i < ticks; i++) d[at + i] = i === 0 ? strip(row.dense[i]) : row.dense[i];
      s.values = fromDense(d);
      pasted++;
    });
    return pasted;
  }

  /** Adds a gap at the boundary before `tick` (AC-6.1). Throws on refusal. */
  function addGap(doc, tick, opts) {
    tick = Math.round(tick);
    if (tick <= 0 || tick >= doc.time.ticks) throw new Error('Gaps cannot be at tick 0 or at the end');
    if (doc.gaps.some((g) => g.tick === tick)) throw new Error('There is already a gap at tick ' + tick);
    const g = Object.assign({ id: nextId(doc, 'g'), tick, span: 0, label: '' }, opts || {});
    doc.gaps.push(g);
    doc.gaps.sort((a, b) => a.tick - b.tick);
    return g;
  }

  /** Converts a generated signal into hand-editable values (§5.4 Detach). */
  function detach(doc, id) {
    const s = findSignal(doc, id);
    if (!s || !isGenerated(s)) return false;
    s.values = clone(valuesOf(s, doc));
    s.gen = null;
    if (s.kind === 'clock') s.kind = 'bit';
    return true;
  }

  function duplicateSignal(doc, id) {
    const i = doc.signals.findIndex((s) => s.id === id);
    if (i < 0) return null;
    if (doc.signals.length >= LIMITS.signals) throw new Error('Signal limit (' + LIMITS.signals + ') reached');
    const c = clone(doc.signals[i]);
    c.id = nextId(doc, 's');
    c.name = c.name + '_copy';
    doc.signals.splice(i + 1, 0, c);
    return c;
  }

  function deleteSignals(doc, ids) {
    const set = new Set(ids);
    doc.signals = doc.signals.filter((s) => !set.has(s.id));
    const nodeNames = new Set();
    doc.annotations = doc.annotations.filter((a) => {
      if ((a.type === 'node' || a.type === 'text') && a.signal && set.has(a.signal)) return false;
      if (a.type === 'node') nodeNames.add(a.name);
      return true;
    });
    doc.annotations = doc.annotations.filter((a) => a.type !== 'arrow' || (nodeNames.has(a.from) && nodeNames.has(a.to)));
    for (const s of doc.signals) if (s.props && set.has(s.props.snapRef)) delete s.props.snapRef;
  }

  function moveSignal(doc, id, delta) {
    const i = doc.signals.findIndex((s) => s.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= doc.signals.length) return false;
    const [s] = doc.signals.splice(i, 1);
    doc.signals.splice(j, 0, s);
    return true;
  }

  function moveSignalTo(doc, id, index) {
    const i = doc.signals.findIndex((s) => s.id === id);
    if (i < 0) return false;
    const [s] = doc.signals.splice(i, 1);
    doc.signals.splice(Math.max(0, Math.min(doc.signals.length, index > i ? index - 1 : index)), 0, s);
    return true;
  }

  /** Sum of gap spans for gaps at or before tick t (§5.7). */
  function spanBefore(doc, t) {
    let s = 0;
    for (const g of doc.gaps) if (g.tick <= t) s += g.span || 0;
    return s;
  }

  /** Physical time of tick t, including skipped gap time. */
  function timeOfTick(doc, t) {
    return TP.units.clean(doc.time.start + (t + spanBefore(doc, t)) * doc.time.step);
  }

  /**
   * Inverse of timeOfTick for fractional ticks (CSV import, §8.5): physical
   * time in the doc unit -> tick, or null when the time falls inside the
   * skipped span of a gap.
   */
  function tickOfTime(doc, time) {
    let x = (time - doc.time.start) / doc.time.step;
    const gaps = doc.gaps.slice().sort((a, b) => a.tick - b.tick);
    for (const g of gaps) {
      if (!g.span) continue;
      if (x < g.tick) break;
      if (x < g.tick + g.span) return null;
      x -= g.span;
    }
    return x;
  }

  function endTime(doc) { return TP.units.clean(doc.time.start + doc.time.ticks * doc.time.step); }

  /**
   * Applies new start/end/step from the time bar (§5.2, AC-1.2). Returns
   * {ticks, end, rounded} or throws with a user message.
   */
  function computeTicks(start, end, step) {
    if (!(step > 0)) throw new Error('Step must be greater than 0');
    if (!(end > start)) throw new Error('End must be after start');
    const exact = (end - start) / step;
    let ticks = Math.round(exact);
    let rounded = false;
    if (Math.abs(exact - ticks) > 1e-9) { ticks = Math.ceil(exact - 1e-9); rounded = true; }
    if (ticks < 1) throw new Error('Range must hold at least one step');
    if (ticks > LIMITS.ticks) throw new Error('Too many ticks (' + ticks + ' > ' + LIMITS.ticks + ')');
    return { ticks, end: TP.units.clean(start + ticks * step), rounded };
  }

  /** Signal ids in display order inside a group. */
  function groupMembers(doc, gid) { return doc.signals.filter((s) => s.group === gid).map((s) => s.id); }

  /** Moves a signal to a group, placing it after the group's last member. */
  function setGroup(doc, id, gid) {
    const s = findSignal(doc, id);
    if (!s) return;
    s.group = gid || null;
    if (!gid) return;
    const members = doc.signals.filter((x) => x.group === gid && x.id !== id);
    if (!members.length) return;
    const last = doc.signals.indexOf(members[members.length - 1]);
    moveSignalTo(doc, id, last + 1);
  }

  return {
    LIMITS, KINDS, BIT_VALUES, PALETTE, DEFAULT_VIEW, clone, nowIso, createDocument, createSignal,
    defaultClockGen, nextId, pickColor, parseNameWidth, baseName, defaultValue, isDigital, isGenerated,
    normalizeValues, normalize, findSignal, valuesOf, indexAt, valueAt, nextChange, toDense, fromDense,
    setRange, setFrom, moveChange, clearRange, invertRange, shiftRange, insertTicks, deleteTicks,
    copyRect, pasteRect, addGap, detach, duplicateSignal, deleteSignals, moveSignal, moveSignalTo,
    spanBefore, timeOfTick, tickOfTime, endTime, computeTicks, groupMembers, setGroup, isBang, strip,
  };
});
