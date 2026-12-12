// Unit tests: generators, snap, schema, layout, registry (§15.1).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const TP = require('../load.js');
const { model: M, generators: G } = TP;

const time = (step, ticks, unit) => ({ unit: unit || 'ns', start: 0, step, ticks });
const clk = (o) => Object.assign({ type: 'clock', period: 10, periodUnit: 'ns', duty: 0.5, initial: '0', phase: 0, startTick: 0, stopTick: null, idle: '0' }, o);

test('generators: 100 MHz with 5 ns step = 1 tick high, 1 tick low (AC-3.2)', () => {
  const v = G.expandClock(clk({}), time(5, 6));
  assert.deepEqual(v, [[0, '0'], [1, '1'], [2, '0'], [3, '1'], [4, '0'], [5, '1']]);
  const f = G.gridFit(clk({}), time(5, 6));
  assert.equal(f.fits, true);
  assert.equal(f.initTicks, 1);
});

test('generators: duty, initial, phase, gating (§5.4)', () => {
  // 25% duty, initial 0: 0 for 3 ticks, 1 for 1 tick (period 4 ticks)
  assert.deepEqual(G.expandClock(clk({ period: 4, duty: 0.25 }), time(1, 8)), [[0, '0'], [3, '1'], [4, '0'], [7, '1']]);
  // initial 1
  assert.deepEqual(G.expandClock(clk({ period: 4, initial: '1' }), time(1, 4)), [[0, '1'], [2, '0']]);
  // phase shifts right by 1 tick
  assert.deepEqual(G.expandClock(clk({ period: 4, phase: 1 }), time(1, 6)), [[0, '1'], [1, '0'], [3, '1'], [5, '0']]);
  // negative phase
  assert.deepEqual(G.expandClock(clk({ period: 4, phase: -1 }), time(1, 4)), [[0, '0'], [1, '1'], [3, '0']]);
  // gated: idle outside [start, stop)
  assert.deepEqual(G.expandClock(clk({ period: 2, startTick: 2, stopTick: 6 }), time(1, 8)), [[0, '0'], [3, '1'], [4, '0'], [5, '1'], [6, '0']]);
});

test('generators: grid fit message and GCD fit step (AC-3.3, AC-3.6)', () => {
  const f = G.gridFit(clk({ period: 5 }), time(1, 10));
  assert.equal(f.fits, false);
  assert.equal(f.message, 'Half-period is 2.5 ticks');
  const doc = M.createDocument({ time: { unit: 'ns', start: 0, step: 5, ticks: 40 } });
  doc.signals.push(M.createSignal(doc, { kind: 'clock', gen: clk({ period: 10 }) }));
  assert.equal(G.fitStep(doc, [clk({ period: 30 })]), 5);
  assert.equal(G.fitStep(doc, [clk({ period: 5 })]), 2.5);
  // 100 MHz + 33.333 MHz (30 ns) fit with 5 ns
  assert.equal(G.misfitClocks(doc).length, 0);
});

test('generators: change step keeps ticks or resamples (AC-1.5, AC-3.3)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  const a = G.changeStep(M.clone(doc), 10, 'ticks');
  assert.equal(a.time.step, 10);
  assert.deepEqual(a.signals[1].values, doc.signals[1].values);
  const b = G.changeStep(M.clone(doc), 2.5, 'physical');
  assert.equal(b.time.ticks, 32);
  assert.deepEqual(b.signals[1].values, [[0, '0'], [8, '1'], [20, '0']]);
  assert.equal(b.gaps[0].tick, 24);
  assert.equal(b.signals[1].props.delay, 0.6);
  // clock re-expands from its physical period: now 2 ticks per phase
  assert.deepEqual(M.valuesOf(b.signals[0], b).slice(0, 3), [[0, '1'], [2, '0'], [4, '1']]);
});

test('generators: counter and pattern (§5.4 Phase 2)', () => {
  const doc = M.createDocument({ time: { unit: 'ns', start: 0, step: 5, ticks: 8 } });
  const c = M.createSignal(doc, { kind: 'clock', gen: clk({ initial: '0' }) });
  doc.signals.push(c);
  const cnt = M.createSignal(doc, { kind: 'bus', width: 4, radix: 'hex', gen: { type: 'counter', initial: 'E', stepValue: 1, every: 2 } });
  doc.signals.push(cnt);
  assert.deepEqual(M.valuesOf(cnt, doc), [[0, 'E'], [2, 'F'], [4, '0'], [6, '1']]);
  cnt.gen = { type: 'counter', initial: '0', stepValue: 1, ref: c.id, edge: 'posedge' };
  assert.deepEqual(M.valuesOf(cnt, doc), [[0, '0'], [1, '1'], [3, '2'], [5, '3'], [7, '4']]);
  const pat = M.createSignal(doc, { kind: 'bit', gen: { type: 'pattern', pattern: ['0', '1', '1', '0'], every: 1 } });
  assert.deepEqual(M.valuesOf(pat, doc), [[0, '0'], [1, '1'], [3, '0'], [5, '1'], [7, '0']]);
  const pb = M.createSignal(doc, { kind: 'bus', gen: { type: 'pattern', pattern: ['A', 'A', 'B'], every: 2 } });
  assert.deepEqual(M.valuesOf(pb, doc), [[0, 'A'], [2, '!A'], [4, 'B'], [6, 'A']]);
});

test('generators: analog sine sampling and shapes (§5.5, AC-7.3, US8)', () => {
  const doc = M.createDocument({ time: { unit: 'ns', start: 0, step: 1, ticks: 8 } });
  const s = M.createSignal(doc, { kind: 'analog', gen: { type: 'sine', amplitude: 1, offset: 0, period: 8, periodUnit: 'ns', phaseDeg: 0, samplesPerTick: 2 } });
  const pts = M.valuesOf(s, doc);
  assert.equal(pts.length, 17);
  assert.equal(pts[0][1], 0);
  assert.equal(pts[4][1], 1); // tick 2 = quarter period
  assert.equal(pts[8][1], 0);
  const tri = M.createSignal(doc, { kind: 'analog', gen: { type: 'triangle', amplitude: 1, offset: 1, period: 4, periodUnit: 'ns' } });
  const tp = M.valuesOf(tri, doc);
  assert.deepEqual(tp.slice(0, 3), [[0, 0], [2, 2], [4, 0]]);
  const sq = M.createSignal(doc, { kind: 'analog', gen: { type: 'square', amplitude: 1, offset: 0, period: 4, periodUnit: 'ns' } });
  const sp = M.valuesOf(sq, doc);
  assert.equal(sp[0][1], 1);
  assert.ok(sp.some((p) => p[0] === 2 && p[1] === -1));
});

test('snap: nearest posedge/negedge/both, ties to earlier, none (R6, AC-5.2, AC-5.3)', () => {
  const S = TP.snap;
  assert.equal(S.nearest(5, [2, 6, 10]), 6);
  assert.equal(S.nearest(4, [2, 6, 10]), 2); // tie -> earlier
  assert.equal(S.nearest(0, [2, 6]), 2);
  assert.equal(S.nearest(99, [2, 6]), 6);
  assert.equal(S.nearest(3, []), null);
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  // clk initial 1, period 2 ticks: rises at 2,4,6..; falls at 1,3,5..
  const valid = doc.signals[1];
  assert.equal(S.snapTick(doc, valid, 4.6).tick, 4);
  assert.equal(S.snapTick(doc, valid, 5).tick, 4);
  valid.props.snap = 'negedge';
  assert.equal(S.snapTick(doc, valid, 4).tick, 3);
  valid.props.snap = 'bothedges';
  assert.equal(S.snapTick(doc, valid, 4).tick, 4);
  assert.equal(S.snapTick(doc, valid, 4, { disable: true }).mode, 'bothedges');
  valid.props.snap = 'posedge';
  const r = S.snapRange(doc, valid, 5, 5);
  assert.deepEqual(r, { from: 4, to: 6, fallback: false });
  // no edges -> fallback to grid
  doc.signals[0].gen.stopTick = 0;
  const f = S.snapTick(doc, valid, 5);
  assert.equal(f.fallback, true);
  assert.equal(f.tick, 5);
});

test('schema: file copy matches embedded schema (§5.10)', () => {
  const onDisk = JSON.parse(fs.readFileSync(path.join(TP.ROOT, 'schema/timingpad.schema.json'), 'utf8'));
  assert.deepEqual(TP.schema.SCHEMA, onDisk);
});

test('schema: good and bad files, unknown fields kept, migration (AC-8.2)', () => {
  const good = TP.readJSON('examples/handshake.timingpad.json');
  assert.deepEqual(TP.schema.validate(good), { ok: true, errors: [] });
  const bad = JSON.parse(JSON.stringify(good));
  bad.time.step = 0;
  bad.signals[0].kind = 'wire';
  bad.signals[1].id = 's1';
  const r = TP.schema.validate(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('time.step')));
  assert.ok(r.errors.some((e) => e.includes('kind')));
  const dup = JSON.parse(JSON.stringify(good)); dup.signals[1].id = 's1';
  assert.ok(TP.schema.validate(dup).errors.some((e) => e.includes('duplicate')));
  const extra = JSON.parse(JSON.stringify(good));
  extra.futureField = { a: 1 };
  extra.signals[0].shiny = true;
  const parsed = TP.project.parseAny(JSON.stringify(extra));
  assert.deepEqual(parsed.doc.futureField, { a: 1 });
  assert.equal(parsed.doc.signals[0].shiny, true);
  const old = JSON.parse(JSON.stringify(good)); delete old.version;
  const m = TP.schema.migrate(old);
  assert.equal(m.doc.version, 1);
  assert.equal(m.notes.length, 1);
  assert.throws(() => TP.project.parseAny('{"hello":1}'), /neither/);
  assert.throws(() => TP.project.parseAny('{{{'), /JSON/);
  assert.equal(TP.schema.detect({ signal: [] }), 'wavedrom');
});

test('layout: tick <-> x with zoom and several gaps, groups (§15.1, AC-6.2, F-GROUPS)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  M.addGap(doc, 4);
  const lay = TP.layout.createLayout(doc, { tickWidth: 10 });
  assert.equal(lay.tickX(0), 0);
  assert.equal(lay.tickX(3), 30);
  assert.equal(lay.tickX(4), 56); // + one gap (16 px)
  assert.equal(lay.tickX(12), 120 + 32);
  assert.equal(lay.width, 160 + 32);
  assert.equal(lay.xToTick(35).tick, 3.5);
  assert.equal(lay.xToTick(45).inGap.tick, 4);
  assert.equal(lay.xToTick(56).tick, 4);
  assert.equal(Math.floor(lay.xToTick(155).tick), 12);
  assert.equal(lay.rows.length, 4);
  assert.equal(lay.rowAt(30).signal.id, 's2');
  // range layout
  const r = TP.layout.createLayout(doc, { tickWidth: 10, range: { from: 5, to: 10 } });
  assert.equal(r.tickX(5), 0);
  assert.equal(r.width, 50);
  // hidden + groups + analog row height
  doc.signals[2].props.hidden = true;
  doc.groups.push({ id: 'grp1', name: 'G', collapsed: false });
  doc.signals[3].group = 'grp1';
  const l2 = TP.layout.createLayout(doc);
  assert.deepEqual(l2.rows.map((x) => x.type), ['signal', 'signal', 'group', 'signal']);
});

test('registry: defaults, groups, set removes defaults, register new property (R6, F-PROPS, AC-5.1, AC-5.6)', () => {
  const R = TP.registry;
  const bus = { kind: 'bus', props: {} };
  const bit = { kind: 'bit', props: {} };
  assert.equal(R.get(bus, 'edgeStyle'), 'slope');
  assert.equal(R.get(bit, 'edgeStyle'), 'sharp');
  R.set(bit, 'snap', 'posedge');
  assert.equal(bit.props.snap, 'posedge');
  R.set(bit, 'snap', 'grid');
  assert.equal('snap' in bit.props, false);
  const n = R.forKind('bit').length;
  R.register({ key: 'jitter', label: 'Jitter (ticks)', group: 'analysis', type: 'number', default: 0, appliesTo: ['clock', 'bit'] });
  assert.equal(R.forKind('bit').length, n + 1);
  R.set(bit, 'jitter', 0.2);
  // saved with the document like any other prop
  const doc = M.createDocument(); doc.signals.push(Object.assign(M.createSignal(doc, { kind: 'bit' }), { props: bit.props }));
  const back = TP.project.parseAny(TP.project.serialize(doc)).doc;
  assert.equal(back.signals[0].props.jitter, 0.2);
  assert.throws(() => R.register({ key: 'snap' }));
  assert.ok(R.GROUPS.map((g) => g.id).join() === 'edit,display,analysis');
});
