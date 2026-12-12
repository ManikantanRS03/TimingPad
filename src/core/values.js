// §5.3 — bus value parse / format by radix and width, enum handling.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.values = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  const RADIXES = ['bin', 'oct', 'dec', 'hex', 'sdec', 'ascii', 'label'];
  const BASE = { bin: 2, oct: 8, dec: 10, hex: 16, sdec: 10 };
  const DIGITS = {
    bin: /^[01]+$/,
    oct: /^[0-7]+$/,
    dec: /^\d+$/,
    hex: /^[0-9a-fA-F]+$/,
    sdec: /^-?\d+$/,
  };

  function isBang(v) { return typeof v === 'string' && v.charAt(0) === '!'; }
  function strip(v) { return isBang(v) ? v.slice(1) : v; }

  function isXZ(v) {
    const s = strip(v);
    return s === 'x' || s === 'X' || s === 'z' || s === 'Z';
  }

  /** Detects a typed prefix (0x, 0b, 0o, 8'hFF). Returns {radix, digits} or null. */
  function splitPrefix(text) {
    let m = /^0([xbo])(.+)$/i.exec(text);
    if (m) return { radix: { x: 'hex', b: 'bin', o: 'oct' }[m[1].toLowerCase()], digits: m[2] };
    m = /^(\d+)?'([hbdo])(.+)$/i.exec(text);
    if (m) return { radix: { h: 'hex', b: 'bin', d: 'dec', o: 'oct' }[m[2].toLowerCase()], digits: m[3] };
    return null;
  }

  function mask(width) { return (1n << BigInt(width)) - 1n; }

  /** Converts digit text in a radix to BigInt, or null when not a number. */
  function digitsToBig(digits, radix) {
    digits = String(digits).replace(/_/g, '');
    if (!DIGITS[radix] || !DIGITS[radix].test(digits)) return null;
    if (radix === 'sdec' || radix === 'dec') return BigInt(digits);
    const prefix = { bin: '0b', oct: '0o', hex: '0x' }[radix];
    return BigInt(prefix + digits);
  }

  /**
   * Numeric value of a stored bus value (two's-complement for negatives, NOT
   * masked, so callers can detect overflow). Returns null for x/z/labels.
   */
  function toBig(value, radix, width) {
    const v = strip(value);
    if (v == null || isXZ(v) || radix === 'label') return null;
    const s = String(v);
    if (radix === 'ascii') {
      let big = 0n;
      for (const ch of s) big = (big << 8n) | BigInt(ch.charCodeAt(0) & 0xff);
      return s.length ? big : null;
    }
    const p = splitPrefix(s);
    let big = p ? digitsToBig(p.digits, p.radix) : digitsToBig(s, radix);
    if (big == null) return null;
    if (big < 0n) big = (1n << BigInt(width || 64)) + big; // two's complement
    return big;
  }

  function fitsWidth(value, radix, width) {
    const v = strip(value);
    if (radix === 'sdec' && /^-\d+$/.test(String(v).replace(/_/g, ''))) {
      return BigInt(String(v).replace(/_/g, '')) >= -(1n << BigInt(width - 1));
    }
    const big = toBig(value, radix, width);
    if (big == null) return true;
    if (radix === 'sdec') return big < (1n << BigInt(width));
    return big <= mask(width);
  }

  /** Formats a BigInt in a radix (display canonical form). */
  function formatBig(big, radix, width) {
    switch (radix) {
      case 'bin': return big.toString(2);
      case 'oct': return big.toString(8);
      case 'hex': return big.toString(16).toUpperCase();
      case 'dec': return big.toString(10);
      case 'sdec': {
        const w = BigInt(width);
        const m = big & mask(width);
        return (m >> (w - 1n)) & 1n ? (m - (1n << w)).toString(10) : m.toString(10);
      }
      case 'ascii': {
        let s = '';
        let b = big;
        while (b > 0n) { const c = Number(b & 0xffn); s = (c >= 32 && c < 127 ? String.fromCharCode(c) : '.') + s; b >>= 8n; }
        return s || '.';
      }
      default: return big.toString(16).toUpperCase();
    }
  }

  /**
   * Parses what a user typed into a bus value (AC-4.3, AC-4.4).
   * Returns { value, kind: 'num'|'label'|'x'|'z', bang, overflow }.
   * `value` is the string to store (with a leading '!' when bang).
   */
  function parseBusInput(text, radix, width) {
    let t = String(text == null ? '' : text).trim();
    let bang = false;
    if (t.charAt(0) === '!') { bang = true; t = t.slice(1).trim(); }
    const out = (value, kind, overflow) => ({ value: (bang ? '!' : '') + value, kind, bang, overflow: !!overflow });
    if (t === '') return out('x', 'x');
    if (/^x$/i.test(t)) return out('x', 'x');
    if (/^z$/i.test(t)) return out('z', 'z');
    if (radix === 'label') return out(t, 'label');
    if (radix === 'ascii') {
      const q = /^["'](.*)["']$/.exec(t);
      const s = q ? q[1] : t;
      return out(s, 'num', s.length * 8 > width);
    }
    const p = splitPrefix(t.replace(/\s+/g, ''));
    let big = null;
    if (p) big = digitsToBig(p.digits, p.radix);
    else if (DIGITS[radix] && DIGITS[radix].test(t.replace(/_/g, ''))) {
      // keep as typed (upper-cased hex) so "DEAD_BEEF" stays readable
      const canon = radix === 'hex' ? t.toUpperCase() : t;
      return out(canon, 'num', !fitsWidth(canon, radix, width));
    }
    if (big == null) return out(t, 'label');
    let canon;
    if (radix === 'sdec' && big >= 0n) canon = formatBig(big, 'sdec', Math.max(width, big.toString(2).length + 1));
    else canon = formatBig(big, radix, width);
    return out(canon, 'num', big > mask(width));
  }

  function isNumeric(value, radix, width) { return toBig(value, radix, width) != null; }

  /** Converts a stored value to another radix (labels and x/z unchanged). */
  function reformat(value, fromRadix, toRadix, width) {
    const bang = isBang(value);
    const big = toBig(value, fromRadix, width);
    if (big == null || toRadix === 'label') return value;
    return (bang ? '!' : '') + formatBig(big & mask(width), toRadix, width);
  }

  /**
   * Binary string for VCD (§9.4): 'x', 'z', '0101...', or null for a label
   * that has no enum entry. Leading zeros removed.
   */
  function toBinary(value, signal) {
    const v = strip(value);
    if (/^x$/i.test(v)) return 'x';
    if (/^z$/i.test(v)) return 'z';
    const width = signal.width || 1;
    let big = toBig(v, signal.radix || 'hex', width);
    if (big == null && signal.enum && Object.prototype.hasOwnProperty.call(signal.enum, v)) {
      big = BigInt(signal.enum[v]);
      if (big < 0n) big = (1n << BigInt(width)) + big;
    }
    if (big == null) return null;
    return (big & mask(width)).toString(2);
  }

  /** Text drawn on a bus segment (§5.6 valueFormat). */
  function displayText(value, signal, segIndex) {
    const v = strip(value);
    if (isXZ(v)) return '';
    const fmt = signal.props && signal.props.valueFormat;
    if (!fmt) return String(v);
    const big = toBig(v, signal.radix, signal.width);
    return fmt.replace(/\{v\}/g, String(v)).replace(/\{n\}/g, String(segIndex))
      .replace(/\{d\}/g, big != null ? big.toString(10) : String(v));
  }

  /** Parses "IDLE=0, BUSY=1" into an enum object. */
  function parseEnum(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    const out = {};
    for (const part of t.split(/[,;\n]+/)) {
      const m = /^\s*([^=]+?)\s*=\s*(-?(?:0x[0-9a-f]+|0b[01]+|\d+))\s*$/i.exec(part);
      if (!m) throw new Error('Bad enum entry: "' + part.trim() + '" (use NAME=number)');
      out[m[1]] = Number(m[2].toLowerCase().startsWith('0b') ? parseInt(m[2].slice(2), 2) : m[2]);
    }
    return out;
  }

  function formatEnum(e) {
    if (!e) return '';
    return Object.keys(e).map((k) => k + '=' + e[k]).join(', ');
  }

  return {
    RADIXES, isBang, strip, isXZ, toBig, fitsWidth, formatBig, parseBusInput, isNumeric,
    reformat, toBinary, displayText, parseEnum, formatEnum, BASE,
  };
});
