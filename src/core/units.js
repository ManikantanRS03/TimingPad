// §5.2, §5.4 — time and frequency units: parsing, conversion, formatting.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.units = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const TIME_UNITS = ['fs', 'ps', 'ns', 'us', 'ms', 's'];
  const TIME_SCALE = { fs: 1e-15, ps: 1e-12, ns: 1e-9, us: 1e-6, ms: 1e-3, s: 1 };
  const EXP = { fs: -15, ps: -12, ns: -9, us: -6, ms: -3, s: 0 };
  const FREQ_SCALE = { hz: 1, khz: 1e3, mhz: 1e6, ghz: 1e9, thz: 1e12 };
  const FREQ_NAMES = { hz: 'Hz', khz: 'kHz', mhz: 'MHz', ghz: 'GHz', thz: 'THz' };

  /** Removes floating point noise: 0.30000000000000004 -> 0.3 */
  function clean(x) {
    if (!isFinite(x)) return x;
    return parseFloat(x.toPrecision(12));
  }

  function normUnit(u) {
    if (!u) return null;
    u = String(u).trim().replace('µ', 'u').replace('μ', 'u');
    const l = u.toLowerCase();
    if (l === 'sec') return 's';
    if (TIME_SCALE[l] !== undefined) return l;
    return null;
  }

  function normFreqUnit(u) {
    if (!u) return null;
    const l = String(u).trim().toLowerCase();
    return FREQ_SCALE[l] !== undefined ? l : null;
  }

  /** Converts a value between time units exactly (powers of ten). */
  function convert(value, from, to) {
    const e = EXP[from] - EXP[to];
    return clean(value * Math.pow(10, e));
  }

  function toSeconds(value, unit) { return value * TIME_SCALE[unit]; }

  const NUM_RE = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-zA-Zµμ]*)\s*$/i;

  /**
   * Parses "2.5 ns", "10ps", "3" (uses defaultUnit). Returns {value, unit} or null.
   */
  function parseTime(text, defaultUnit) {
    const m = NUM_RE.exec(String(text));
    if (!m) return null;
    const value = parseFloat(m[1]);
    if (!isFinite(value)) return null;
    const unit = m[2] ? normUnit(m[2]) : (defaultUnit || null);
    if (!unit) return null;
    return { value, unit };
  }

  /** Parses "100MHz", "33.3 khz". Returns frequency in Hz or null. */
  function parseFreq(text, defaultUnit) {
    const m = NUM_RE.exec(String(text));
    if (!m) return null;
    const value = parseFloat(m[1]);
    const unit = m[2] ? normFreqUnit(m[2]) : normFreqUnit(defaultUnit);
    if (!unit || !(value > 0)) return null;
    return value * FREQ_SCALE[unit];
  }

  /** Accepts either a period or a frequency; returns period in `unit`. */
  function parsePeriod(text, unit) {
    const t = parseTime(text);
    if (t) return t.value > 0 ? convert(t.value, t.unit, unit) : null;
    const f = parseFreq(text);
    if (f) return freqToPeriod(f, unit);
    return null;
  }

  /** period = 1 / frequency, expressed in `unit`. */
  function freqToPeriod(hz, unit) {
    return clean(1 / hz / TIME_SCALE[unit]);
  }

  function periodToFreq(period, unit) {
    return clean(1 / (period * TIME_SCALE[unit]));
  }

  function fmtNum(x, maxDigits) {
    const v = clean(x);
    if (Number.isInteger(v)) return String(v);
    return String(parseFloat(v.toFixed(maxDigits == null ? 6 : maxDigits)));
  }

  function formatTime(value, unit) { return fmtNum(value) + ' ' + unit; }

  /** Formats seconds with the most readable unit (e.g. 1.5e-8 -> "15 ns"). */
  function formatAuto(seconds) {
    if (seconds === 0) return '0 s';
    const a = Math.abs(seconds);
    for (const u of ['s', 'ms', 'us', 'ns', 'ps', 'fs']) {
      if (a >= TIME_SCALE[u] * 0.9999999 || u === 'fs') return fmtNum(seconds / TIME_SCALE[u], 4) + ' ' + u;
    }
    return seconds + ' s';
  }

  function formatFreq(hz) {
    for (const u of ['thz', 'ghz', 'mhz', 'khz', 'hz']) {
      if (hz >= FREQ_SCALE[u] || u === 'hz') return fmtNum(hz / FREQ_SCALE[u], 4) + ' ' + FREQ_NAMES[u];
    }
  }

  /** Smallest of 1,2,5 x 10^n that is >= x (used for ruler label spacing, AC-1.3). */
  function niceStep(x) {
    if (!(x > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(x)));
    for (const m of [1, 2, 5, 10]) if (m * p >= x - 1e-12) return Math.max(1, Math.round(m * p));
    return Math.round(10 * p);
  }

  function isWhole(x, tol) { return Math.abs(x - Math.round(x)) < (tol || 1e-9); }

  /** GCD of positive real numbers (to 1e-9 relative precision). */
  function gcdReal(list) {
    const vals = list.filter((v) => v > 0);
    if (!vals.length) return null;
    // scale to integers
    let scale = 1;
    for (let i = 0; i < 12 && !vals.every((v) => isWhole(v * scale, 1e-6)); i++) scale *= 10;
    const ints = vals.map((v) => Math.round(v * scale));
    const g2 = (a, b) => { while (b) { const t = a % b; a = b; b = t; } return a; };
    return clean(ints.reduce(g2) / scale);
  }

  return {
    TIME_UNITS, TIME_SCALE, FREQ_SCALE, clean, convert, toSeconds, parseTime, parseFreq,
    parsePeriod, freqToPeriod, periodToFreq, formatTime, formatAuto, formatFreq, fmtNum,
    niceStep, isWhole, gcdReal, normUnit,
  };
});
