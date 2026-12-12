// §12.1 — small helpers for SVG elements. The renderer builds a light
// virtual tree ({tag, attrs, children}) so it stays pure and testable; the
// same tree becomes DOM on screen and a string for SVG export (§10.2).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.svg = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  /** h('rect', {x:1}, child...) — children may be arrays, strings, null. */
  function h(tag, attrs) {
    const children = [];
    for (let i = 2; i < arguments.length; i++) push(children, arguments[i]);
    return { tag, attrs: attrs || {}, children };
  }
  function push(arr, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { for (const x of c) push(arr, x); return; }
    arr.push(c);
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function num(v) { return typeof v === 'number' ? String(Math.round(v * 100) / 100) : v; }

  function toString(node, indent) {
    if (typeof node === 'string' || typeof node === 'number') return esc(node);
    let s = '<' + node.tag;
    for (const k of Object.keys(node.attrs)) {
      const v = node.attrs[k];
      if (v == null || v === false) continue;
      s += ' ' + k + '="' + esc(num(v)) + '"';
    }
    if (!node.children.length) return s + '/>';
    s += '>';
    const nl = indent && node.children.some((c) => typeof c === 'object') ? '\n' : '';
    for (const c of node.children) s += nl + toString(c, indent);
    return s + nl + '</' + node.tag + '>';
  }

  function toDOM(node, doc) {
    doc = doc || document;
    if (typeof node === 'string' || typeof node === 'number') return doc.createTextNode(String(node));
    const el = doc.createElementNS(NS, node.tag);
    for (const k of Object.keys(node.attrs)) {
      const v = node.attrs[k];
      if (v == null || v === false) continue;
      el.setAttribute(k, num(v));
    }
    for (const c of node.children) el.appendChild(toDOM(c, doc));
    return el;
  }

  /** Path builder. */
  function path() {
    const parts = [];
    const f = (v) => Math.round(v * 100) / 100;
    return {
      M(x, y) { parts.push('M' + f(x) + ' ' + f(y)); return this; },
      L(x, y) { parts.push('L' + f(x) + ' ' + f(y)); return this; },
      C(a, b, c, d, x, y) { parts.push('C' + [a, b, c, d, x, y].map(f).join(' ')); return this; },
      Z() { parts.push('Z'); return this; },
      empty() { return !parts.length; },
      toString() { return parts.join(''); },
    };
  }

  /** Mixes a hex color with white (t=0 color, t=1 white). */
  function tint(hex, t) {
    const c = parseHex(hex);
    if (!c) return hex;
    const m = (x) => Math.round(x + (255 - x) * t);
    return '#' + [m(c[0]), m(c[1]), m(c[2])].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  function shade(hex, t, base) {
    const c = parseHex(hex), b = parseHex(base || '#000000');
    if (!c || !b) return hex;
    const m = (x, y) => Math.round(x + (y - x) * t);
    return '#' + [m(c[0], b[0]), m(c[1], b[1]), m(c[2], b[2])].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  function parseHex(hex) {
    let s = String(hex || '').replace('#', '');
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}/.test(s)) return null;
    return [0, 2, 4].map((i) => parseInt(s.substr(i, 2), 16));
  }

  const FONT = 'Arial, Helvetica, sans-serif';
  const MONO = 'Menlo, Consolas, monospace';

  const THEMES = {
    light: { bg: '#ffffff', fg: '#1d2330', muted: '#8a93a3', grid: '#eef0f4', gridMajor: '#dfe3ea', axis: '#5b6475', hatch: '#9aa2b1', xfill: '#f1f2f5', z: '#7f8899', gapBg: '#ffffff', name: '#1d2330', group: '#5b6475', tintAmount: 0.82, region: 0.55, warn: '#d63031', setup: '#f39c12', marker: '#888888' },
    dark: { bg: '#1b1e24', fg: '#e3e6eb', muted: '#8a93a3', grid: '#262a32', gridMajor: '#323844', axis: '#a7afbd', hatch: '#69707e', xfill: '#262a32', z: '#8f98a8', gapBg: '#1b1e24', name: '#e3e6eb', group: '#a7afbd', tintAmount: 0.7, region: 0.35, warn: '#ff6b6b', setup: '#f39c12', marker: '#9aa2b1' },
  };

  /** Rough text width estimate (no DOM): monospace 0.6em, sans 0.55em. */
  function textWidth(text, size, mono) { return String(text).length * size * (mono ? 0.6 : 0.56); }

  return { NS, h, toString, toDOM, path, tint, shade, esc, FONT, MONO, THEMES, textWidth };
});
