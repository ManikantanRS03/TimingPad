// §5.4, §5.5 — clock, counter, pattern and analog generators (pure).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.generators = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const U = () => TP.units;
  const DIGITAL_TYPES = ['clock', 'counter', 'pattern'];
  const ANALOG_TYPES = ['sine', 'triangle', 'square', 'ramp', 'expr'];
  const mod = (a, n) => ((a % n) + n) % n;

  /** Converts a duration in `unit` to ticks of the document time base. */
  function toTicks(value, unit, time) {
    return U().clean(U().convert(value || 0, unit || time.unit, time.unit) / time.step);
  }

  /**
   * Grid fit for a clock generator (§5.4). Returns tick counts for the phase
   * at the initial value, the other phase, and the phase shift, plus whether
   * they are all whole numbers.
   */
  function gridFit(gen, time) {
    const periodTicks = toTicks(gen.period, gen.periodUnit, time);
    const duty = gen.duty > 0 && gen.duty < 1 ? gen.duty : 0.5;
    const otherTicks = U().clean(periodTicks * duty);
    const initTicks = U().clean(periodTicks - otherTicks);
    const phaseTicks = toTicks(gen.phase || 0, gen.periodUnit, time);
    const w = U().isWhole;
    const fits = w(initTicks) && w(otherTicks) && w(phaseTicks) && initTicks >= 1 && otherTicks >= 1;
    let message = '';
    if (!fits) {
      if (initTicks < 1 || otherTicks < 1) message = 'A clock phase is shorter than one tick (' + U().fmtNum(Math.min(initTicks, otherTicks), 3) + ' ticks)';
      else if (!w(initTicks) || !w(otherTicks)) message = (duty === 0.5 ? 'Half-period is ' + U().fmtNum(initTicks, 3) : 'Phases are ' + U().fmtNum(initTicks, 3) + ' / ' + U().fmtNum(otherTicks, 3)) + ' ticks';
      else message = 'Phase shift is ' + U().fmtNum(phaseTicks, 3) + ' ticks';
    }
    return {
      periodTicks, initTicks, otherTicks, phaseTicks, fits, message,
      initR: Math.max(1, Math.round(initTicks)),
      otherR: Math.max(1, Math.round(otherTicks)),
      phaseR: Math.round(phaseTicks),
    };
  }

  function expandClock(gen, time) {
    const ticks = time.ticks;
    const f = gridFit(gen, time);
    const P = f.initR + f.otherR;
    const init = gen.initial === '1' ? '1' : '0';
    const other = init === '1' ? '0' : '1';
    const idle = gen.idle || '0';
    const start = gen.startTick || 0;
    const stop = gen.stopTick == null ? Infinity : gen.stopTick;
    const out = [];
    let prev = null;
    for (let t = 0; t < ticks; t++) {
      let v;
      if (t < start || t >= stop) v = idle;
      else v = mod(t - start - f.phaseR, P) < f.initR ? init : other;
      if (v !== prev) { out.push([t, v]); prev = v; }
    }
    return out;
  }

  /** Ticks where a bit signal rises/falls (also used by counters). */
  function edgeTicks(values, kind) {
    const hi = (v) => v === '1' || v === 'h';
    const lo = (v) => v === '0' || v === 'l';
    const out = [];
    for (let i = 1; i < values.length; i++) {
      const a = TP.model.strip(values[i - 1][1]);
      const b = TP.model.strip(values[i][1]);
      const pos = lo(a) && hi(b);
      const neg = hi(a) && lo(b);
      if ((kind === 'posedge' && pos) || (kind === 'negedge' && neg) || (kind === 'bothedges' && (pos || neg))) out.push(values[i][0]);
    }
    return out;
  }

  function expandCounter(sig, doc) {
    const gen = sig.gen;
    const ticks = doc.time.ticks;
    const width = sig.width || 8;
    const radix = sig.radix && sig.radix !== 'label' && sig.radix !== 'ascii' ? sig.radix : 'hex';
    const V = TP.values;
    let cur = V.toBig(String(gen.initial || '0'), radix, width);
    if (cur == null) cur = 0n;
    const m = (1n << BigInt(width)) - 1n;
    const step = BigInt(Math.round(gen.stepValue == null ? 1 : gen.stepValue));
    const start = gen.startTick || 0;
    const stop = gen.stopTick == null ? Infinity : gen.stopTick;
    let times;
    if (gen.ref) {
      const ref = TP.model.findSignal(doc, gen.ref);
      times = ref && ref.id !== sig.id && !(ref.gen && ref.gen.type === 'counter') ? edgeTicks(TP.model.valuesOf(ref, doc), gen.edge || 'posedge') : [];
    } else {
      const every = Math.max(1, Math.round(gen.every || 1));
      times = [];
      for (let t = start + every; t < ticks; t += every) times.push(t);
    }
    const fmt = (b) => V.formatBig(((b % (m + 1n)) + (m + 1n)) & m, radix, width);
    const out = [[0, fmt(cur)]];
    let prev = fmt(cur);
    for (const t of times) {
      if (t <= start || t >= stop || t >= ticks) continue;
      cur += step;
      const v = fmt(cur);
      out.push([t, v === prev ? '!' + v : v]);
      prev = v;
    }
    return TP.model.normalizeValues({ kind: 'bus', values: out }, ticks).values;
  }

  function expandPattern(sig, doc) {
    const gen = sig.gen;
    const ticks = doc.time.ticks;
    const pat = Array.isArray(gen.pattern) && gen.pattern.length ? gen.pattern.map(String) : ['0', '1'];
    const every = Math.max(1, Math.round(gen.every || 1));
    const start = gen.startTick || 0;
    const stop = gen.stopTick == null ? Infinity : gen.stopTick;
    const idle = gen.idle != null ? String(gen.idle) : (sig.kind === 'bus' ? 'x' : '0');
    const out = [];
    if (start > 0) out.push([0, idle]);
    let k = 0;
    let prev = start > 0 ? idle : null;
    for (let t = start; t < ticks && t < stop; t += every, k++) {
      const v = pat[k % pat.length];
      out.push([t, sig.kind === 'bus' && v === prev && t > 0 ? '!' + v : v]);
      prev = v;
    }
    if (stop < ticks) out.push([stop, idle]);
    return TP.model.normalizeValues({ kind: sig.kind === 'bus' ? 'bus' : 'bit', values: out }, ticks).values;
  }

  /**
   * Equation generator (§5.5.1, R10): gen = { type:'expr', expr, tUnit, samplesPerTick }.
   * t = physical time of the sample (including skipped gap time) in tUnit;
   * tick = fractional tick index. Non-finite results are skipped.
   */
  function expandExpr(sig, doc) {
    const gen = sig.gen;
    const time = doc.time;
    const c = TP.expr.compile(gen.expr);
    const spt = Math.max(1, Math.min(32, Math.round(gen.samplesPerTick || 4)));
    const tUnit = gen.tUnit || time.unit;
    const k = U().convert(1, time.unit, tUnit);
    const gaps = (doc.gaps || []).slice().sort((a, b) => a.tick - b.tick);
    const out = [];
    const vars = { t: 0, tick: 0 };
    for (let i = 0; i <= time.ticks * spt; i++) {
      const x = i / spt;
      let span = 0;
      for (const g of gaps) if (g.tick <= x) span += g.span || 0;
      vars.tick = x;
      vars.t = (time.start + (x + span) * time.step) * k;
      const v = c.fn(vars);
      if (typeof v === 'number' && isFinite(v)) out.push([Math.round(x * 1e6) / 1e6, U().clean(Math.round(v * 1e9) / 1e9)]);
    }
    return out;
  }

  /** Min/max of a list of points padded to a readable range (for "fit range"). */
  function niceRange(points) {
    const vs = points.map((p) => p[1]).filter((v) => isFinite(v));
    if (!vs.length) return { min: 0, max: 1 };
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo < 1e-12) { const d = Math.abs(hi) * 0.1 || 1; lo -= d; hi += d; }
    const pad = (hi - lo) * 0.05;
    const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 10 || 1)));
    return { min: U().clean(Math.floor((lo - pad) / step) * step), max: U().clean(Math.ceil((hi + pad) / step) * step) };
  }

  /** Analog generators: sine, triangle, square, ramp (§5.5). */
  function expandAnalog(sig, doc) {
    if (sig.gen.type === 'expr') return expandExpr(sig, doc);
    const gen = sig.gen;
    const time = doc.time;
    const ticks = time.ticks;
    const P = toTicks(gen.period, gen.periodUnit, time);
    if (!(P > 0)) return [[0, gen.offset || 0]];
    const A = gen.amplitude == null ? 1 : gen.amplitude;
    const O = gen.offset || 0;
    const spt = Math.max(1, Math.min(32, Math.round(gen.samplesPerTick || 4)));
    const shift = ((gen.phaseDeg || 0) / 360) * P;
    const duty = gen.duty > 0 && gen.duty < 1 ? gen.duty : 0.5;
    const u = (x) => mod((x + shift) / P, 1);
    const shapes = {
      sine: (x) => Math.sin(2 * Math.PI * u(x)),
      triangle: (x) => { const v = u(x); return v < 0.5 ? -1 + 4 * v : 3 - 4 * v; },
      square: (x) => (u(x) < duty ? 1 : -1),
      ramp: (x) => -1 + 2 * u(x),
    };
    const f = shapes[gen.type] || shapes.sine;
    const xs = new Set();
    const eps = 1e-3;
    const r6 = (x) => Math.round(x * 1e6) / 1e6;
    if (gen.type === 'sine') {
      for (let i = 0; i <= ticks * spt; i++) xs.add(r6(i / spt));
    } else {
      xs.add(0); xs.add(ticks);
      const corners = gen.type === 'triangle' ? [0, 0.5] : gen.type === 'square' ? [0, duty] : [0];
      const kEnd = Math.ceil((ticks + shift) / P) + 1;
      for (let k = Math.floor(shift / P) - 1; k <= kEnd; k++) {
        for (const c of corners) {
          const x = (k + c) * P - shift;
          if (x > 0 && x < ticks) {
            xs.add(r6(x));
            if (gen.type !== 'triangle') xs.add(r6(x - eps));
          }
        }
      }
    }
    return [...xs].filter((x) => x >= 0 && x <= ticks).sort((a, b) => a - b)
      .map((x) => [x, U().clean(Math.round((O + A * f(x)) * 1e9) / 1e9)]);
  }

  // Small cache: rendering calls expand() often with identical inputs.
  const cache = new Map();
  function expand(sig, doc) {
    const gen = sig.gen;
    if (!gen || !gen.type) return sig.values;
    const ref = gen.ref ? TP.model.findSignal(doc, gen.ref) : null;
    const key = sig.kind + '|' + sig.width + '|' + sig.radix + '|' + JSON.stringify(gen) + '|' + JSON.stringify(doc.time) +
      (gen.type === 'expr' ? '|' + JSON.stringify(doc.gaps) : '') +
      (ref ? '|' + JSON.stringify(ref.gen || ref.values) : '');
    if (cache.has(key)) return cache.get(key);
    let out;
    if (gen.type === 'clock') out = expandClock(gen, doc.time);
    else if (gen.type === 'counter') out = expandCounter(sig, doc);
    else if (gen.type === 'pattern') out = expandPattern(sig, doc);
    else if (ANALOG_TYPES.includes(gen.type)) out = expandAnalog(sig, doc);
    else out = sig.values;
    if (cache.size > 200) cache.clear();
    cache.set(key, out);
    return out;
  }

  /** All clock generators in the document whose phases are not whole ticks. */
  function misfitClocks(doc) {
    return doc.signals.filter((s) => s.gen && s.gen.type === 'clock').map((s) => ({ signal: s, fit: gridFit(s.gen, doc.time) })).filter((x) => !x.fit.fits);
  }

  /**
   * Largest step that fits every clock (GCD of all phase durations, §5.4).
   * `extra` may hold generators not yet in the document (the dialog).
   */
  function fitStep(doc, extra) {
    const gens = doc.signals.filter((s) => s.gen && s.gen.type === 'clock').map((s) => s.gen).concat(extra || []);
    const durs = [];
    for (const g of gens) {
      const p = U().convert(g.period, g.periodUnit, doc.time.unit);
      const duty = g.duty > 0 && g.duty < 1 ? g.duty : 0.5;
      durs.push(U().clean(p * duty), U().clean(p * (1 - duty)));
      if (g.phase) durs.push(Math.abs(U().convert(g.phase, g.periodUnit, doc.time.unit)));
    }
    return U().gcdReal(durs);
  }

  /**
   * Changes time.step (AC-1.5, AC-3.3). mode 'ticks' keeps tick indices
   * (stretches time); 'physical' resamples so physical times stay.
   */
  function changeStep(doc, newStep, mode) {
    const old = doc.time.step;
    if (!(newStep > 0)) throw new Error('Step must be greater than 0');
    if (mode !== 'physical') { doc.time.step = newStep; return doc; }
    const r = old / newStep;
    const newTicks = Math.max(1, Math.round(doc.time.ticks * r));
    if (newTicks > TP.model.LIMITS.ticks) throw new Error('Resampling would need ' + newTicks + ' ticks (limit ' + TP.model.LIMITS.ticks + ')');
    const R = (t) => Math.round(t * r);
    for (const s of doc.signals) {
      if (s.kind === 'analog') s.values = s.values.map(([t, v]) => [U().clean(t * r), v]);
      else s.values = s.values.map(([t, v]) => [R(t), v]);
      if (s.labels) { const nl = {}; for (const k of Object.keys(s.labels)) nl[R(+k)] = s.labels[k]; s.labels = nl; }
      if (s.gen) {
        if (typeof s.gen.startTick === 'number') s.gen.startTick = R(s.gen.startTick);
        if (typeof s.gen.stopTick === 'number') s.gen.stopTick = R(s.gen.stopTick);
        if (typeof s.gen.every === 'number') s.gen.every = Math.max(1, R(s.gen.every));
      }
      if (s.props) {
        if (typeof s.props.delay === 'number') s.props.delay = U().clean(s.props.delay * r);
        if (s.props.setupHold) { s.props.setupHold.setup = U().clean(s.props.setupHold.setup * r); s.props.setupHold.hold = U().clean(s.props.setupHold.hold * r); }
      }
    }
    for (const g of doc.gaps) { g.tick = R(g.tick); g.span = R(g.span || 0); }
    for (const a of doc.annotations) {
      if (typeof a.tick === 'number') a.tick = R(a.tick);
      if (a.type === 'region') { a.from = R(a.from); a.to = R(a.to); }
    }
    doc.time.step = newStep;
    doc.time.ticks = newTicks;
    return TP.model.normalize(doc);
  }

  return { DIGITAL_TYPES, ANALOG_TYPES, toTicks, gridFit, expandClock, edgeTicks, expand, expandExpr, niceRange, misfitClocks, fitStep, changeStep };
});
