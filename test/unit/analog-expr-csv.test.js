// Unit tests: analog equations (R10, F-AEXPR) and CSV import (R11, F-ACSV).
const test = require('node:test');
const assert = require('node:assert/strict');
const TP = require('../load.js');
const { model: M, expr: E, csvImport: C } = TP;

const ev = (s, vars) => E.compile(s).fn(Object.assign({ t: 0, tick: 0 }, vars || {}));

test('expr: arithmetic, precedence, power, unary minus (R10)', () => {
  assert.equal(ev('1 + 2 * 3'), 7);
  assert.equal(ev('(1 + 2) * 3'), 9);
  assert.equal(ev('2 ^ 3 ^ 2'), 512); // right associative
  assert.equal(ev('2 ** 3'), 8);
  assert.equal(ev('-2 ^ 2'), -4);
  assert.equal(ev('10 % 4'), 2);
  assert.equal(ev('1.5e3 / 3'), 500);
  assert.equal(ev('2pi'), 2 * Math.PI); // implicit multiplication
  assert.equal(ev('3t', { t: 2 }), 6);
});

test('expr: variables, constants, functions, comparisons, ternary (R10)', () => {
  assert.equal(ev('t * 2', { t: 5 }), 10);
  assert.equal(ev('tick + 1', { tick: 3 }), 4);
  assert.ok(Math.abs(ev('sin(pi/2)') - 1) < 1e-12);
  assert.equal(ev('max(1, 7, 3)'), 7);
  assert.equal(ev('clamp(5, 0, 3.3)'), 3.3);
  assert.equal(ev('t < 5 ? 0 : 3.3', { t: 4 }), 0);
  assert.equal(ev('t < 5 ? 0 : 3.3', { t: 6 }), 3.3);
  assert.equal(ev('step(t - 2)', { t: 2 }), 1);
  assert.equal(ev('pulse(t, 2, 3)', { t: 4.9 }), 1);
  assert.equal(ev('pulse(t, 2, 3)', { t: 5 }), 0);
  assert.equal(ev('tri(0.25)'), 0);
  assert.equal(ev('sq(0.75)'), -1);
  assert.equal(ev('saw(0.5)'), 0);
  assert.equal(ev('t > 1 && t < 3', { t: 2 }), 1);
  assert.equal(E.compile('1 + t').vars.has('t'), true);
});

test('expr: refuses anything that is not math (no eval) with a column (R10)', () => {
  assert.throws(() => E.compile('alert(1)'), /Unknown function "alert"/);
  assert.throws(() => E.compile('constructor'), /Unknown name/);
  assert.throws(() => E.compile('toString(1)'), /Unknown function/);
  assert.throws(() => E.compile('__proto__'), /Unknown name/);
  assert.throws(() => E.compile('t; 1'), /Unexpected character ";"/);
  assert.throws(() => E.compile('1 +'), /ends too early/);
  assert.throws(() => E.compile('sin(1, 2)'), /takes 1 argument/);
  assert.throws(() => E.compile('(1 + 2'), /Expected "\)" \(at column 7\)/);
  assert.throws(() => E.compile(''), /Enter an expression/);
  assert.throws(() => E.compile('x * 2'), /Unknown name "x"/);
  assert.equal(E.check('1 + t'), null);
});

test('generators: expr expands with physical time, gaps and t unit (R10, F-AEXPR, AC-7.5, AC-7.6)', () => {
  const doc = M.createDocument({ time: { unit: 'ns', start: 10, step: 5, ticks: 4 } });
  const s = M.createSignal(doc, { kind: 'analog', gen: { type: 'expr', expr: 't', tUnit: 'ns', samplesPerTick: 2 } });
  doc.signals.push(s);
  let pts = M.valuesOf(s, doc);
  assert.equal(pts.length, 9);
  assert.deepEqual(pts.slice(0, 3), [[0, 10], [0.5, 12.5], [1, 15]]);
  // t unit conversion
  s.gen = { type: 'expr', expr: 't', tUnit: 'us', samplesPerTick: 1 };
  assert.deepEqual(M.valuesOf(s, doc).slice(0, 2), [[0, 0.01], [1, 0.015]]);
  // gap with span: time jumps after the gap
  M.addGap(doc, 2, { span: 10 });
  s.gen = { type: 'expr', expr: 't', tUnit: 'ns', samplesPerTick: 1 };
  pts = M.valuesOf(s, doc);
  assert.deepEqual(pts.map((p) => p[1]), [10, 15, 70, 75, 80]);
  // tick variable and non-finite results skipped
  s.gen = { type: 'expr', expr: '1 / (tick - 2)', samplesPerTick: 1 };
  assert.deepEqual(M.valuesOf(s, doc).map((p) => p[0]), [0, 1, 3, 4]);
  // exports work through valuesOf
  assert.ok(TP.vcdExport.exportDoc(doc).text.includes('$var real 64'));
  assert.deepEqual(TP.generators.niceRange([[0, 0], [1, 3]]), { min: -0.2, max: 3.2 });
});

test('model: tickOfTime is the inverse of timeOfTick, null inside skipped time (§8.5)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json')); // gap at 12, span 100, step 5
  for (const t of [0, 3, 11, 12, 15]) assert.equal(M.tickOfTime(doc, M.timeOfTick(doc, t)), t);
  assert.equal(M.tickOfTime(doc, 57.5), 11.5);
  assert.equal(M.tickOfTime(doc, 100), null); // 100 ns is inside the 500 ns skipped span
});

test('csv: delimiters, headers with units, comments, decimal comma (R11, F-ACSV)', () => {
  let p = C.parse('# scope dump\ntime [us], v(out) (V)\n0, 0\n1, 1.5\n2.5, 3.3e0\n');
  assert.deepEqual(p.headers, ['time [us]', 'v(out) (V)']);
  assert.equal(p.timeUnit, 'us');
  assert.equal(p.units[1], 'V');
  assert.deepEqual(p.columns, [[0, 1, 2.5], [0, 1.5, 3.3]]);
  assert.equal(C.baseName(p.headers[1]), 'v(out)');
  p = C.parse('0\t1\n1e-9\t2\n');
  assert.deepEqual(p.columns, [[0, 1e-9], [1, 2]]);
  assert.equal(p.timeUnit, null);
  p = C.parse('t;v\n0,5;1,25\n1,0;2\n');
  assert.deepEqual(p.columns, [[0.5, 1], [1.25, 2]]);
  p = C.parse('* ngspice wrdata\n 0 1 0 5\n 1 2 1 6\n');
  assert.deepEqual(p.columns, [[0, 1], [1, 2], [5, 6]]); // repeated time column removed
  p = C.parse('time_ns,a,b\n0,1,2\n1,3\nfoo,4,5\n2,5,6\n');
  assert.equal(p.timeUnit, 'ns');
  assert.equal(p.skipped, 2);
  assert.throws(() => C.parse('hello\nworld'), /No numeric rows/);
  assert.throws(() => C.parse('1\n2\n3'), /two columns/);
});

test('csv: points mapped to ticks with unit, start, gaps, range and decimation (R11, F-ACSV, AC-7.8)', () => {
  const doc = M.createDocument({ time: { unit: 'ns', start: 0, step: 5, ticks: 10 } });
  let r = C.toPoints(doc, [0, 2.5, 10, 60, -5], [0, 1, 2, 9, 7], { tUnit: 'ns' });
  assert.deepEqual(r.points, [[0, 0], [0.5, 1], [2, 2]]);
  assert.equal(r.dropped.after, 1);
  assert.equal(r.dropped.before, 1);
  assert.equal(r.ticksNeeded, 12);
  r = C.toPoints(doc, [0, 0.06], [0, 9], { tUnit: 'us', extend: true });
  assert.deepEqual(r.points, [[0, 0], [12, 9]]);
  M.addGap(doc, 4, { span: 2 }); // ticks 4..5 of real time skipped
  r = C.toPoints(doc, [15, 22, 30, 35], [1, 2, 3, 4], { tUnit: 'ns' });
  assert.deepEqual(r.points, [[3, 1], [4, 3], [5, 4]]);
  assert.equal(r.dropped.inGap, 1);
  // decimation keeps peaks
  const n = 20000, ts = [], vs = [];
  for (let i = 0; i < n; i++) { ts.push(i * 50 / n); vs.push(i === 7777 ? 100 : Math.sin(i / 50)); }
  r = C.toPoints(M.createDocument({ time: { unit: 'ns', start: 0, step: 5, ticks: 10 } }), ts, vs, { tUnit: 'ns' });
  assert.ok(r.decimated && r.points.length < 200, String(r.points.length));
  assert.ok(r.points.some((p) => p[1] === 100));
  assert.ok(C.summary({ rows: n, skipped: 0 }, r, 'ns').some((m) => m.includes('reduced')));
});

test('csv: the example file parses with its header units (F-ACSV)', () => {
  const text = require('fs').readFileSync(require('path').join(TP.ROOT, 'examples/rc-step-response.csv'), 'utf8');
  const p = C.parse(text);
  assert.equal(p.timeUnit, 'us');
  assert.equal(p.rows, 81);
  const doc = M.createDocument({ time: { unit: 'us', start: 0, step: 1, ticks: 40 } });
  const r = C.toPoints(doc, p.columns[0], p.columns[1], { tUnit: p.timeUnit });
  assert.equal(r.points.length, 81);
  assert.ok(Math.abs(r.points[80][1] - 3.3 * (1 - Math.exp(-3.5))) < 1e-3);
});
