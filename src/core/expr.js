// §5.5.1 (R10) — safe math expression engine for analog equations, e.g.
//   1.65 + 1.5*sin(2*pi*t/80)      t < 20 ? 0 : 3.3*(1 - exp(-(t-20)/15))
// Parsed into a closure tree: never uses eval/Function. Pure and DOM-free.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.expr = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CONSTANTS = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };
  const VARIABLES = ['t', 'tick'];

  // name -> [minArgs, maxArgs, fn]
  const FUNCS = {
    sin: [1, 1, Math.sin], cos: [1, 1, Math.cos], tan: [1, 1, Math.tan],
    asin: [1, 1, Math.asin], acos: [1, 1, Math.acos], atan: [1, 1, Math.atan], atan2: [2, 2, Math.atan2],
    sinh: [1, 1, Math.sinh], cosh: [1, 1, Math.cosh], tanh: [1, 1, Math.tanh],
    exp: [1, 1, Math.exp], ln: [1, 1, Math.log], log: [1, 1, Math.log], log10: [1, 1, Math.log10], log2: [1, 1, Math.log2],
    sqrt: [1, 1, Math.sqrt], abs: [1, 1, Math.abs], sign: [1, 1, Math.sign],
    floor: [1, 1, Math.floor], ceil: [1, 1, Math.ceil], round: [1, 1, Math.round],
    frac: [1, 1, (x) => x - Math.floor(x)],
    min: [1, Infinity, Math.min], max: [1, Infinity, Math.max], pow: [2, 2, Math.pow],
    mod: [2, 2, (a, b) => a - b * Math.floor(a / b)],
    clamp: [3, 3, (x, lo, hi) => Math.min(hi, Math.max(lo, x))],
    step: [1, 1, (x) => (x >= 0 ? 1 : 0)], u: [1, 1, (x) => (x >= 0 ? 1 : 0)],
    // square wave with period 1: 1 for frac(x) < duty, else -1
    sq: [1, 2, (x, duty) => (x - Math.floor(x) < (duty == null ? 0.5 : duty) ? 1 : -1)],
    // triangle wave with period 1, range -1..1
    tri: [1, 1, (x) => { const f = x - Math.floor(x); return f < 0.5 ? -1 + 4 * f : 3 - 4 * f; }],
    // sawtooth with period 1, range -1..1
    saw: [1, 1, (x) => -1 + 2 * (x - Math.floor(x))],
    // pulse(x, start, width): 1 inside [start, start+width)
    pulse: [3, 3, (x, s, w) => (x >= s && x < s + w ? 1 : 0)],
  };

  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  class ExprError extends Error {
    constructor(msg, pos) { super(msg + (pos != null ? ' (at column ' + (pos + 1) + ')' : '')); this.name = 'ExprError'; this.pos = pos; }
  }

  function tokenize(src) {
    const toks = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (num) { toks.push({ t: 'num', v: parseFloat(num[0]), pos: i }); i += num[0].length; continue; }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (id) { toks.push({ t: 'id', v: id[0], pos: i }); i += id[0].length; continue; }
      const op = /^(\*\*|<=|>=|==|!=|&&|\|\||[-+*/%^()<>?:,!])/.exec(src.slice(i));
      if (op) { toks.push({ t: 'op', v: op[0] === '**' ? '^' : op[0], pos: i }); i += op[0].length; continue; }
      throw new ExprError('Unexpected character "' + c + '"', i);
    }
    toks.push({ t: 'end', pos: src.length });
    return toks;
  }

  /**
   * compile(text) -> { fn(vars) -> number, vars: Set of variables used, text }
   * Throws ExprError with a column on bad input.
   */
  function compile(text) {
    const src = String(text == null ? '' : text);
    if (src.length > 2000) throw new ExprError('Expression is too long');
    if (!src.trim()) throw new ExprError('Enter an expression, e.g. 1.65 + 1.5*sin(2*pi*t/80)');
    const toks = tokenize(src);
    let k = 0;
    const used = new Set();
    const peek = () => toks[k];
    const isOp = (v) => toks[k].t === 'op' && toks[k].v === v;
    const expect = (v) => { if (!isOp(v)) throw new ExprError('Expected "' + v + '"', toks[k].pos); k++; };

    // precedence: ternary < || < && < comparison < additive < multiplicative < unary < power < call/primary
    function ternary() {
      const c = or();
      if (isOp('?')) {
        k++;
        const a = ternary();
        expect(':');
        const b = ternary();
        return (v) => (c(v) ? a(v) : b(v));
      }
      return c;
    }
    function or() { let l = and(); while (isOp('||')) { k++; const a = l, b = and(); l = (v) => (a(v) || b(v) ? 1 : 0); } return l; }
    function and() { let l = cmp(); while (isOp('&&')) { k++; const a = l, b = cmp(); l = (v) => (a(v) && b(v) ? 1 : 0); } return l; }
    function cmp() {
      let l = add();
      for (;;) {
        const t = peek();
        if (t.t !== 'op' || !['<', '<=', '>', '>=', '==', '!='].includes(t.v)) return l;
        k++;
        const a = l, b = add(), o = t.v;
        l = o === '<' ? (v) => +(a(v) < b(v)) : o === '<=' ? (v) => +(a(v) <= b(v)) : o === '>' ? (v) => +(a(v) > b(v))
          : o === '>=' ? (v) => +(a(v) >= b(v)) : o === '==' ? (v) => +(a(v) === b(v)) : (v) => +(a(v) !== b(v));
      }
    }
    function add() {
      let l = mul();
      while (isOp('+') || isOp('-')) {
        const o = toks[k++].v, a = l, b = mul();
        l = o === '+' ? (v) => a(v) + b(v) : (v) => a(v) - b(v);
      }
      return l;
    }
    function mul() {
      let l = unary();
      for (;;) {
        if (isOp('*') || isOp('/') || isOp('%')) {
          const o = toks[k++].v, a = l, b = unary();
          l = o === '*' ? (v) => a(v) * b(v) : o === '/' ? (v) => a(v) / b(v) : (v) => a(v) % b(v);
        } else if (peek().t === 'num' || peek().t === 'id' || isOp('(')) {
          // implicit multiplication: 2pi, 2(t+1), 3t
          const a = l, b = unary();
          l = (v) => a(v) * b(v);
        } else return l;
      }
    }
    function unary() {
      if (isOp('-')) { k++; const a = unary(); return (v) => -a(v); }
      if (isOp('+')) { k++; return unary(); }
      if (isOp('!')) { k++; const a = unary(); return (v) => +!a(v); }
      return power();
    }
    function power() {
      const base = primary();
      if (isOp('^')) { k++; const ex = unary(); return (v) => Math.pow(base(v), ex(v)); } // right-assoc via unary()
      return base;
    }
    function primary() {
      const t = peek();
      if (t.t === 'num') { k++; const n = t.v; return () => n; }
      if (isOp('(')) { k++; const e = ternary(); expect(')'); return e; }
      if (t.t === 'id') {
        k++;
        const name = t.v;
        if (isOp('(')) {
          const f = own(FUNCS, name.toLowerCase()) ? FUNCS[name.toLowerCase()] : null;
          if (!f) throw new ExprError('Unknown function "' + name + '"', t.pos);
          k++;
          const args = [];
          if (!isOp(')')) { args.push(ternary()); while (isOp(',')) { k++; args.push(ternary()); } }
          expect(')');
          if (args.length < f[0] || args.length > f[1]) throw new ExprError(name + '() takes ' + (f[0] === f[1] ? f[0] : f[0] + (f[1] === Infinity ? '+' : '–' + f[1])) + ' argument(s)', t.pos);
          const fn = f[2];
          if (args.length === 1) { const a = args[0]; return (v) => fn(a(v)); }
          return (v) => fn(...args.map((a) => a(v)));
        }
        if (VARIABLES.includes(name)) { used.add(name); return (v) => v[name]; }
        if (own(CONSTANTS, name.toLowerCase())) { const c = CONSTANTS[name.toLowerCase()]; return () => c; }
        throw new ExprError('Unknown name "' + name + '" (use t, tick, pi, e or a function)', t.pos);
      }
      if (t.t === 'end') throw new ExprError('Expression ends too early', t.pos);
      throw new ExprError('Unexpected "' + t.v + '"', t.pos);
    }

    const fn = ternary();
    if (peek().t !== 'end') throw new ExprError('Unexpected "' + peek().v + '"', peek().pos);
    return { fn, vars: used, text: src };
  }

  /** Returns null when valid, or the error message. */
  function check(text) {
    try { compile(text); return null; } catch (e) { return e.message; }
  }

  return { compile, check, FUNCS, CONSTANTS, VARIABLES, ExprError };
});
