// §8.4 — safe parser for WaveDrom's relaxed JS object syntax: unquoted keys,
// single quotes, trailing commas, comments. Data only — never uses eval.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.relaxedJson = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function parse(text) {
    const s = String(text);
    let i = 0;

    function fail(msg) {
      const line = s.slice(0, i).split('\n').length;
      throw new SyntaxError(msg + ' (line ' + line + ')');
    }

    function ws() {
      for (;;) {
        const c = s[i];
        if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '﻿') { i++; continue; }
        if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
        if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); if (e < 0) fail('Unclosed comment'); i = e + 2; continue; }
        break;
      }
    }

    function str() {
      const q = s[i++];
      let out = '';
      while (i < s.length && s[i] !== q) {
        let c = s[i++];
        if (c === '\\') {
          c = s[i++];
          const map = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
          if (c === 'u') { const hex = s.substr(i, 4); if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('Bad \\u escape'); out += String.fromCharCode(parseInt(hex, 16)); i += 4; }
          else if (c === '\n') { /* line continuation */ }
          else out += map[c] !== undefined ? map[c] : c;
        } else {
          if (c === '\n') fail('Newline in string');
          out += c;
        }
      }
      if (s[i] !== q) fail('Unclosed string');
      i++;
      return out;
    }

    function ident() {
      const m = /^[A-Za-z_$][\w$]*/.exec(s.slice(i, i + 256));
      if (!m) return null;
      i += m[0].length;
      return m[0];
    }

    function number() {
      const m = /^[+-]?(?:0x[0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s.slice(i, i + 64));
      if (!m) fail('Unexpected character "' + s[i] + '"');
      i += m[0].length;
      return Number(m[0]);
    }

    function value() {
      ws();
      const c = s[i];
      if (c === '{') return obj();
      if (c === '[') return arr();
      if (c === '"' || c === "'") return str();
      if (c === undefined) fail('Unexpected end of input');
      if (/[A-Za-z_$]/.test(c)) {
        const id = ident();
        if (id === 'true') return true;
        if (id === 'false') return false;
        if (id === 'null') return null;
        if (id === 'Infinity' || id === 'NaN' || id === 'undefined') fail('"' + id + '" is not allowed');
        fail('Only data is allowed, found "' + id + '"');
      }
      return number();
    }

    function obj() {
      i++;
      const o = {};
      ws();
      while (s[i] !== '}') {
        ws();
        let key;
        if (s[i] === '"' || s[i] === "'") key = str();
        else if (/[0-9]/.test(s[i])) key = String(number());
        else { key = ident(); if (key == null) fail('Expected a key'); }
        ws();
        if (s[i] !== ':') fail('Expected ":" after key "' + key + '"');
        i++;
        if (key === '__proto__') { value(); } else o[key] = value();
        ws();
        if (s[i] === ',') { i++; ws(); continue; }
        if (s[i] !== '}') fail('Expected "," or "}"');
      }
      i++;
      return o;
    }

    function arr() {
      i++;
      const a = [];
      ws();
      while (s[i] !== ']') {
        a.push(value());
        ws();
        if (s[i] === ',') { i++; ws(); continue; }
        if (s[i] !== ']') fail('Expected "," or "]"');
      }
      i++;
      return a;
    }

    ws();
    // Allow a leading "var x =" style? No: only data. Allow surrounding parens.
    let paren = false;
    if (s[i] === '(') { paren = true; i++; }
    const v = value();
    ws();
    if (paren) { if (s[i] !== ')') fail('Expected ")"'); i++; ws(); }
    if (s[i] === ';') { i++; ws(); }
    if (i < s.length) fail('Unexpected text after the value');
    return v;
  }

  return { parse };
});
