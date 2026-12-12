// Unit tests: relaxed JSON, WaveDrom export/import, VCD, project files, renderer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const TP = require('../load.js');
const { model: M } = TP;
const { parseVcd } = require('../vcd-parser.js');

const example = () => M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
const golden = (f) => fs.readFileSync(path.join(TP.ROOT, 'test/golden', f), 'utf8');

test('relaxed-json: unquoted keys, single quotes, trailing commas, comments (§8.4)', () => {
  const R = TP.relaxedJson;
  assert.deepEqual(R.parse("{a: 'x', b: [1, 2,], // c\n /* d */ 'e': \"f\",}"), { a: 'x', b: [1, 2], e: 'f' });
  assert.deepEqual(R.parse('[true, false, null, -1.5e3, 0x10]'), [true, false, null, -1500, 16]);
  assert.deepEqual(R.parse("{s: 'it\\'s'}"), { s: "it's" });
  assert.throws(() => R.parse('{a: alert(1)}'), /Only data/);
  assert.throws(() => R.parse('{a: function(){}}'), /Only data/);
  assert.throws(() => R.parse('{a: 1 + 2}'), /Expected/);
  assert.throws(() => R.parse('{a: 1} extra'), /after/);
  assert.throws(() => R.parse("{a: 'x"), /Unclosed|Newline/);
  assert.deepEqual(R.parse('{__proto__: {x: 1}}'), {});
});

test('wavedrom-export: golden file for the §5.11 example (§8.2, F-WDX, G4, US2)', () => {
  const r = TP.wavedromExport.exportDoc(example());
  assert.deepEqual(r.json, JSON.parse(golden('handshake.wavedrom.json')));
  for (const s of r.json.signal) assert.equal(s.wave.length, 16);
  for (const s of r.json.signal) assert.equal(s.wave.indexOf('|'), 12);
  assert.ok(r.summary.some((m) => m.includes('delay')));
  assert.ok(r.summary.some((m) => m.includes('clk') && m.includes('tick 12')));
  assert.deepEqual(JSON.parse(r.text), r.json);
});

test('wavedrom-export: compact clocks, options, groups, nodes and arrows (§8.2, F-WDX, F-GROUPS, F-ANN)', () => {
  const doc = example();
  doc.gaps = [];
  let r = TP.wavedromExport.exportDoc(doc);
  assert.deepEqual(r.json.signal[0], { name: 'clk', wave: 'P.......', period: 2 });
  r = TP.wavedromExport.exportDoc(doc, { compactClocks: false });
  assert.equal(r.json.signal[0].wave, '1010101010101010');
  r = TP.wavedromExport.exportDoc(doc, { prefixNumbers: true, busColors: 'cycle', tickNumbers: true, footer: true, hscale: 2 });
  assert.deepEqual(r.json.signal[3].data, ['0xA5']);
  assert.equal(r.json.signal[3].wave, 'x...2.....x.....');
  assert.equal(r.json.head.tick, 0);
  assert.equal(r.json.foot.text, 'step = 5 ns');
  assert.deepEqual(r.json.config, { hscale: 2 });
  // gaps as extra slot keep every tick
  const g = example();
  r = TP.wavedromExport.exportDoc(g, { gapsAsSlot: true });
  assert.equal(r.json.signal[0].wave, '101010101010|1010');
  // hidden, spacer, groups, nodes and arrows
  const d = example();
  d.signals[2].props = { hidden: true };
  d.signals.push(M.createSignal(d, { kind: 'spacer', name: '' }));
  d.groups.push({ id: 'grp1', name: 'AXI', collapsed: false });
  d.signals[3].group = 'grp1';
  d.annotations.push({ id: 'a1', type: 'node', signal: 's2', tick: 4, name: 'a' }, { id: 'a2', type: 'node', signal: 's4', tick: 10, name: 'b' },
    { id: 'a3', type: 'arrow', from: 'a', to: 'b', style: 'spline', label: 'auto' }, { id: 'a4', type: 'marker', tick: 3, label: 'T' });
  r = TP.wavedromExport.exportDoc(d);
  assert.equal(r.json.signal.length, 4);
  assert.deepEqual(r.json.signal[2][0], 'AXI');
  assert.deepEqual(r.json.signal[3], {});
  assert.equal(r.json.signal[1].node, '....a...........');
  assert.deepEqual(r.json.edge, ['a~>b 30 ns']);
  assert.ok(r.summary.some((m) => m.includes('1 annotation')));
});

function denseOf(doc, sig) {
  const d = M.toDense(M.valuesOf(sig, doc), doc.time.ticks, M.defaultValue(sig));
  return d.map((v) => v);
}

function randomDoc(seed) {
  let x = seed;
  const rnd = (n) => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x % n; };
  const doc = M.createDocument({ title: 'rt' + seed, time: { unit: 'ns', start: 0, step: 5, ticks: 24 } });
  doc.signals.push(M.createSignal(doc, { kind: 'clock', name: 'clk', gen: { type: 'clock', period: 10 * (1 + rnd(2)), periodUnit: 'ns', duty: 0.5, initial: rnd(2) ? '1' : '0', phase: 0, startTick: 0, stopTick: null, idle: '0' } }));
  for (let k = 0; k < 4; k++) {
    const vals = [];
    for (let t = 0; t < 24; t++) if (t === 0 || rnd(4) === 0) vals.push([t, ['0', '1', 'x', 'z'][rnd(4)]]);
    doc.signals.push(M.createSignal(doc, { kind: 'bit', name: 'b' + k, values: vals }));
  }
  for (let k = 0; k < 3; k++) {
    const vals = [];
    let prev = null;
    for (let t = 0; t < 24; t++) {
      if (t === 0 || rnd(3) === 0) {
        let v = ['x', 'z', 'A5', '3F', 'ADDR', '0'][rnd(6)];
        if (v === prev && t > 0) v = '!' + v;
        vals.push([t, v]);
        prev = M.strip(v);
      }
    }
    doc.signals.push(M.createSignal(doc, { kind: 'bus', name: 'd' + k, width: 8, values: vals }));
  }
  return M.normalize(doc);
}

test('wavedrom round trip: export then import gives the same waveforms (AC-8.4.1, US5)', () => {
  const docs = [example(), ...Array.from({ length: 25 }, (_, i) => randomDoc(i + 1))];
  docs[0].gaps = [];
  docs[0].signals[1].props = {}; // no delays
  for (const doc of docs) {
    const exp = TP.wavedromExport.exportDoc(doc);
    const imp = TP.wavedromImport.importWaveDrom(exp.text).doc;
    assert.equal(imp.time.ticks, doc.time.ticks, doc.meta.title);
    assert.equal(imp.signals.length, doc.signals.length);
    doc.signals.forEach((s, i) => {
      const a = denseOf(doc, s), b = denseOf(imp, imp.signals[i]);
      assert.deepEqual(b, a, doc.meta.title + ' signal ' + s.name);
    });
    // clocks come back as generated clocks
    assert.equal(imp.signals[0].kind, 'clock');
  }
});

test('wavedrom round trip with gaps on ticks without changes (AC-8.4.1, AC-6.5)', () => {
  const doc = example();
  doc.signals[1].props = {};
  doc.signals[0] = M.detach(doc, 's1') && doc.signals[0];
  doc.signals.shift(); // clock always changes at the gap tick
  const exp = TP.wavedromExport.exportDoc(doc);
  const imp = TP.wavedromImport.importWaveDrom(exp.json).doc;
  assert.deepEqual(imp.gaps.map((g) => g.tick), [12]);
  doc.signals.forEach((s, i) => assert.deepEqual(denseOf(imp, imp.signals[i]), denseOf(doc, s)));
});

test('wavedrom-import: tutorial fixtures import without errors (AC-8.4.2)', () => {
  const dir = path.join(TP.ROOT, 'test/fixtures/wavedrom');
  const files = fs.readdirSync(dir).filter((f) => /\.(js|json)$/.test(f));
  assert.ok(files.length >= 10);
  for (const f of files) {
    const r = TP.wavedromImport.importWaveDrom(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.ok(r.doc.signals.length > 0, f);
    assert.deepEqual(TP.schema.validate(r.doc).errors, [], f);
    // renders and re-exports
    assert.ok(TP.renderer.exportSvgString(r.doc).includes('<svg'), f);
    TP.wavedromExport.exportDoc(r.doc);
  }
});

test('wavedrom-import: mapping details (§8.4)', () => {
  const W = TP.wavedromImport;
  let d = W.importWaveDrom("{signal:[{name:'clk',wave:'p...'},{name:'bus',wave:'x=.=|=',data:'A B A'},{name:'b',wave:'0hL.'}]}").doc;
  assert.equal(d.signals[0].kind, 'clock');
  assert.equal(d.time.step, 0.5); // odd period -> 2 ticks per slot
  assert.equal(d.time.ticks, 12);
  assert.equal(d.signals[1].kind, 'bus');
  assert.equal(d.signals[1].radix, 'label');
  assert.equal(d.signals[1].width, 8);
  assert.deepEqual(d.signals[1].values, [[0, 'x'], [2, 'A'], [6, 'B'], [10, 'A']]);
  assert.deepEqual(d.gaps.map((g) => g.tick), [8]);
  assert.deepEqual(d.signals[2].values, [[0, '0'], [2, '1'], [4, '0']]);
  assert.equal(d.signals[2].props.edgeArrows, 'negedge');
  d = W.importWaveDrom({ signal: [{ name: 'a', wave: 'hl', period: 2 }] }, { keepWeak: true }).doc;
  assert.deepEqual(d.signals[0].values, [[0, 'h'], [2, 'l']]);
  d = W.importWaveDrom({ signal: [{ name: 'a', wave: '0=', data: ['X1'] }], head: { text: 'T', tick: 3 }, config: { skin: 'narrow' } });
  assert.equal(d.doc.meta.title, 'T');
  assert.ok(d.summary.some((m) => m.includes('skin')));
  assert.throws(() => W.importWaveDrom({ foo: 1 }), /signal/);
});

test('vcd: timescale choice and identifier codes (§9.2, §9.3)', () => {
  const V = TP.vcdExport;
  assert.equal(V.chooseTimescale([0, 5e6, 1.5e6, 5e8]).label, '100ps');
  assert.equal(V.chooseTimescale([10e6]).label, '10ns');
  assert.equal(V.chooseTimescale([1e15]).label, '1s');
  assert.equal(V.chooseTimescale([0.3]).exact, false);
  assert.equal(V.idCode(0), '!');
  assert.equal(V.idCode(1), '"');
  assert.equal(V.idCode(93), '~');
  assert.equal(V.idCode(94), '!!');
  const ids = new Set(Array.from({ length: 300 }, (_, i) => V.idCode(i)));
  assert.equal(ids.size, 300);
  assert.equal(V.sanitize('my sig-1'), 'my_sig_1');
});

test('vcd: golden file for the §5.11 example (§9.5, F-VCD, US4, G4)', () => {
  const r = TP.vcdExport.exportDoc(example(), { date: '2026-11-29T10:05:00Z' });
  assert.equal(r.text, golden('handshake.vcd'));
  assert.equal(r.timescale, '100ps');
});

function checkReadBack(doc, opts) {
  const r = TP.vcdExport.exportDoc(doc, opts);
  const vcd = parseVcd(r.text);
  const scaleFs = vcd.timescaleFs;
  const unitFs = { fs: 1, ps: 1e3, ns: 1e6, us: 1e9, ms: 1e12, s: 1e15 }[doc.time.unit];
  const offset = doc.time.start < 0 ? -doc.time.start : 0;
  const sigs = doc.signals.filter((s) => s.kind !== 'spacer' && !(s.props && s.props.hidden) && s.kind !== 'analog');
  sigs.forEach((s) => {
    const v = vcd.vars.find((x) => x.ref.split(' ')[0] === TP.vcdExport.sanitize(M.baseName(s.name)));
    assert.ok(v, 'var for ' + s.name);
    const vals = M.valuesOf(s, doc);
    const delay = M.isGenerated(s) ? 0 : +(s.props && s.props.delay) || 0;
    for (let t = 0; t < doc.time.ticks; t++) {
      const tt = t === 0 ? 0 : t + delay;
      const timeFs = (doc.time.start + offset + (tt + M.spanBefore(doc, t)) * doc.time.step) * unitFs;
      const got = vcd.valueAt(v.id, Math.round(timeFs / scaleFs));
      const want = M.valueAt(vals, t);
      let exp;
      if (s.kind === 'bus') exp = TP.values.toBinary(want, s) || 'x';
      else exp = { h: '1', l: '0', u: '1', d: '0' }[want] || want;
      assert.equal(got, exp, s.name + ' @ tick ' + t);
    }
  });
  return { r, vcd };
}

test('vcd: read back every value at every tick (§9.5)', () => {
  checkReadBack(example());
  for (let i = 1; i <= 10; i++) checkReadBack(randomDoc(i));
});

test('vcd: labels with and without enum, negative start, gaps with span, analog, >94 signals (§9.4)', () => {
  const doc = example();
  doc.signals[3].values = [[0, 'IDLE'], [3, 'BUSY'], [6, 'OTHER']];
  doc.signals[3].enum = { IDLE: 0, BUSY: 1 };
  doc.time.start = -10;
  doc.signals.push(M.createSignal(doc, { kind: 'analog', name: 'vout', values: [[0, 0], [2.5, 3.3], [8, 1]] }));
  const { r, vcd } = checkReadBack(doc);
  assert.ok(r.text.includes('$comment data [7:0] = OTHER $end'));
  assert.ok(r.text.includes('shifted to 0'));
  assert.ok(r.text.includes('$var real 64 % vout $end'));
  assert.ok(r.text.includes('r3.3 %'));
  assert.ok(r.summary.some((m) => m.includes('without an enum')));
  assert.ok(vcd.vars.length === 5);
  // >94 signals
  const big = M.createDocument();
  for (let i = 0; i < 120; i++) big.signals.push(M.createSignal(big, { kind: 'bit', name: 'n', values: [[0, '0'], [i % 40, '1']] }));
  M.normalize(big);
  const rb = TP.vcdExport.exportDoc(big);
  const pv = parseVcd(rb.text);
  assert.equal(pv.vars.length, 120);
  assert.equal(new Set(pv.vars.map((v) => v.ref)).size, 120); // n, n_2, n_3 ...
  assert.ok(pv.vars.some((v) => v.id.length === 2));
});

test('project: serialize is diff-friendly and round trips (G5, US6)', () => {
  const doc = example();
  const text = TP.project.serialize(doc);
  assert.ok(text.includes('"values": [[0, "0"], [4, "1"], [10, "0"]]'));
  assert.deepEqual(JSON.parse(text), doc);
  assert.deepEqual(TP.project.parseAny(text).doc, doc);
  assert.equal(TP.project.fileName(doc), 'ValidReady_handshake.timingpad.json');
  // WaveDrom detected by content (AC-8.4)
  const w = TP.project.parseAny(golden('handshake.wavedrom.json'));
  assert.equal(w.kind, 'wavedrom');
});

test('renderer: export SVG is self-contained and has no UI overlays (§10.2, AC-10.1, G3, AC-6.2, AC-6.3, NFR-8)', () => {
  const svg = TP.renderer.exportSvgString(example());
  assert.ok(svg.startsWith('<?xml'));
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!svg.includes('class="tp-sel'));
  assert.ok(!/<link|<style|@import/.test(svg));
  assert.ok(svg.includes('>A5<'));
  assert.ok(svg.includes('Valid/Ready handshake'));
  assert.ok(svg.includes('560')); // ruler label after the gap includes the skipped time
  assert.equal(svg, golden('handshake.svg'));
  const r = TP.renderer.renderExport(example(), { include: { title: false, names: false, axis: false } });
  assert.ok(r.width < TP.renderer.renderExport(example()).width);
  const tr = TP.renderer.exportSvgString(example(), { background: 'transparent' });
  assert.ok(!tr.includes('fill="#ffffff" width'));
});

test('renderer: 100 signals x 2000 ticks render under the target (§3.4)', () => {
  const doc = M.createDocument({ time: { unit: 'ns', start: 0, step: 1, ticks: 2000 } });
  doc.signals.push(M.createSignal(doc, { kind: 'clock', gen: { type: 'clock', period: 2, periodUnit: 'ns', duty: 0.5, initial: '0', phase: 0, startTick: 0, stopTick: null, idle: '0' } }));
  for (let i = 1; i < 100; i++) {
    const vals = [];
    for (let t = 0; t < 2000; t += 7 + (i % 5)) vals.push([t, i % 2 ? String((t / 7) & 1) : (t % 3 ? 'A' + (t % 97) : 'x')]);
    doc.signals.push(M.createSignal(doc, { kind: i % 2 ? 'bit' : 'bus', values: vals }));
  }
  M.normalize(doc);
  TP.renderer.renderScreen(doc, {});
  const t0 = Date.now();
  const r = TP.renderer.renderScreen(doc, {});
  const ms = Date.now() - t0;
  assert.ok(r.layout.rows.length === 100);
  assert.ok(ms < 400, 'render took ' + ms + ' ms'); // vnode build only; generous for CI containers
});

test('renderer: setup/hold violations and analog clipping are counted (AC-5.5, AC-7.4, US3)', () => {
  const doc = example();
  doc.signals[1].props = { setupHold: { setup: 0.5, hold: 0.5, edges: 'posedge' }, snapRef: 's1' };
  const r = TP.renderer.renderScreen(doc, {});
  assert.equal(r.stats.violations, 2); // changes at ticks 4 and 10 sit on posedges
  doc.signals[1].props.delay = 0.6;
  assert.equal(TP.renderer.renderScreen(doc, {}).stats.violations, 0);
  doc.signals.push(M.createSignal(doc, { kind: 'analog', values: [[0, 0], [4, 5], [8, 1]], analog: { min: 0, max: 3.3, unit: 'V', interp: 'smooth', rowScale: 3 } }));
  assert.equal(TP.renderer.renderScreen(doc, {}).stats.clipped, 1);
});

test('examples: every file in examples/ loads, validates and exports (§13, F-EXAMPLES)', () => {
  const dir = path.join(TP.ROOT, 'examples');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.timingpad.json'));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const r = TP.project.parseAny(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.equal(r.kind, 'timingpad', f);
    assert.ok(TP.renderer.exportSvgString(r.doc).length > 500, f);
    TP.wavedromExport.exportDoc(r.doc);
    checkReadBack(r.doc);
    assert.equal(TP.generators.misfitClocks(r.doc).length, 0, f + ' clocks fit the grid');
  }
});
