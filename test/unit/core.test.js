// Unit tests: units, values, model, history (§15.1).
const test = require('node:test');
const assert = require('node:assert/strict');
const TP = require('../load.js');
const { units: U, values: V, model: M } = TP;

test('units: parse time and frequency (§15.1)', () => {
  assert.deepEqual(U.parseTime('2.5 ns'), { value: 2.5, unit: 'ns' });
  assert.deepEqual(U.parseTime('10ps'), { value: 10, unit: 'ps' });
  assert.deepEqual(U.parseTime('3', 'us'), { value: 3, unit: 'us' });
  assert.deepEqual(U.parseTime('1 µs'), { value: 1, unit: 'us' });
  assert.equal(U.parseTime('abc'), null);
  assert.equal(U.parseTime('5 parsecs'), null);
  assert.equal(U.parseFreq('100MHz'), 1e8);
  assert.equal(U.parseFreq('33.3 kHz'), 33300);
  assert.equal(U.parseFreq('-5MHz'), null);
  assert.equal(U.parsePeriod('100MHz', 'ns'), 10);
  assert.equal(U.parsePeriod('2.5 ns', 'ps'), 2500);
  assert.equal(U.freqToPeriod(1e8, 'ns'), 10);
  assert.equal(U.freqToPeriod(33e6, 'ns'), 30.3030303030);
});

test('units: convert, format, nice steps, gcd', () => {
  assert.equal(U.convert(5, 'ns', 'ps'), 5000);
  assert.equal(U.convert(0.1, 'us', 'ns'), 100);
  assert.equal(U.formatAuto(1.5e-8), '15 ns');
  assert.equal(U.formatFreq(1e8), '100 MHz');
  assert.equal(U.niceStep(3), 5);
  assert.equal(U.niceStep(1), 1);
  assert.equal(U.niceStep(11), 20);
  assert.equal(U.niceStep(0.3), 1);
  assert.equal(U.gcdReal([5, 2.5]), 2.5);
  assert.equal(U.gcdReal([15, 10]), 5);
  assert.equal(U.clean(0.1 + 0.2), 0.3);
});

test('values: radix parse and format (AC-4.4)', () => {
  assert.equal(V.parseBusInput('0x1f', 'hex', 8).value, '1F');
  assert.equal(V.parseBusInput('1f', 'hex', 8).value, '1F');
  assert.equal(V.parseBusInput('DEAD_BEEF', 'hex', 32).value, 'DEAD_BEEF');
  assert.equal(V.parseBusInput('0b1010', 'hex', 8).value, 'A');
  assert.equal(V.parseBusInput("8'hFF", 'dec', 8).value, '255');
  assert.equal(V.parseBusInput('ADDR', 'hex', 8).kind, 'label');
  assert.equal(V.parseBusInput('ADD', 'hex', 12).kind, 'num');
});

test('values: labels, x/z, bang, overflow (AC-4.3, AC-4.4, AC-2.4)', () => {
  assert.deepEqual(V.parseBusInput('READ', 'hex', 8), { value: 'READ', kind: 'label', bang: false, overflow: false });
  assert.equal(V.parseBusInput('x', 'hex', 8).value, 'x');
  assert.equal(V.parseBusInput('Z', 'hex', 8).value, 'z');
  assert.equal(V.parseBusInput('!A5', 'hex', 8).value, '!A5');
  assert.equal(V.parseBusInput('!A5', 'hex', 8).bang, true);
  assert.equal(V.parseBusInput('1FF', 'hex', 8).overflow, true);
  assert.equal(V.fitsWidth('1FF', 'hex', 8), false);
  assert.equal(V.fitsWidth('FF', 'hex', 8), true);
  assert.equal(V.parseBusInput('5', 'label', 8).kind, 'label');
});

test('values: signed decimal, ascii, binary for VCD, enum', () => {
  assert.equal(V.parseBusInput('-1', 'sdec', 8).value, '-1');
  assert.equal(V.toBinary('-1', { radix: 'sdec', width: 8 }), '11111111');
  assert.equal(V.formatBig(255n, 'sdec', 8), '-1');
  assert.equal(V.fitsWidth('-128', 'sdec', 8), true);
  assert.equal(V.fitsWidth('-129', 'sdec', 8), false);
  assert.equal(V.toBinary('A5', { radix: 'hex', width: 8 }), '10100101');
  assert.equal(V.toBinary('05', { radix: 'hex', width: 8 }), '101');
  assert.equal(V.toBinary('x', { radix: 'hex', width: 8 }), 'x');
  assert.equal(V.toBinary('BUSY', { radix: 'hex', width: 2, enum: { IDLE: 0, BUSY: 1 } }), '1');
  assert.equal(V.toBinary('OTHER', { radix: 'hex', width: 2, enum: { IDLE: 0 } }), null);
  assert.equal(V.toBinary('Hi', { radix: 'ascii', width: 16 }), '100100001101001');
  assert.equal(V.formatBig(0x4869n, 'ascii', 16), 'Hi');
  assert.deepEqual(V.parseEnum('IDLE=0, BUSY=1'), { IDLE: 0, BUSY: 1 });
  assert.throws(() => V.parseEnum('IDLE'));
  assert.equal(V.reformat('A5', 'hex', 'dec', 8), '165');
  assert.equal(V.reformat('ADDR', 'hex', 'dec', 8), 'ADDR');
  assert.equal(V.displayText('A5', { radix: 'hex', width: 8, props: { valueFormat: '0x{v} #{n}' } }, 3), '0xA5 #3');
});

test('model.normalize: sort, merge, drop repeats, bang, cut at end (§5.3)', () => {
  const s = { kind: 'bus', values: [[5, 'B'], [2, 'A'], [2, 'C'], [3, 'C'], [7, '!B'], [9, 'B'], [50, 'Z']] };
  M.normalizeValues(s, 20);
  assert.deepEqual(s.values, [[0, 'x'], [2, 'C'], [5, 'B'], [7, '!B']]);
  const b = { kind: 'bit', values: [[3, 1], [0, '0'], [4, '1'], [6, 'X']] };
  M.normalizeValues(b, 10);
  assert.deepEqual(b.values, [[0, '0'], [3, '1'], [6, 'x']]);
  const e = { kind: 'bit', values: [] };
  M.normalizeValues(e, 10);
  assert.deepEqual(e.values, [[0, '0']]);
});

test('model: valueAt, setRange keeps the value after (R5, AC-4.1, AC-4.2)', () => {
  const s = { kind: 'bit', values: [[0, '0'], [4, '1'], [8, '0']] };
  assert.equal(M.valueAt(s.values, 5), '1');
  assert.equal(M.valueAt(s.values, 0), '0');
  M.setRange(s, 2, 3, '1', 16);
  assert.deepEqual(s.values, [[0, '0'], [2, '1'], [3, '0'], [4, '1'], [8, '0']]);
  M.setRange(s, 5, 6, '0', 16);
  assert.deepEqual(s.values, [[0, '0'], [2, '1'], [3, '0'], [4, '1'], [5, '0'], [6, '1'], [8, '0']]);
  M.setRange(s, 0, 16, 'z', 16);
  assert.deepEqual(s.values, [[0, 'z']]);
});

test('model: bus setFrom up to next change, bang forces a segment (R5, AC-4.3)', () => {
  const s = { kind: 'bus', values: [[0, 'x'], [4, 'A5'], [10, 'x']] };
  M.setFrom(s, 6, 'B7', 16);
  assert.deepEqual(s.values, [[0, 'x'], [4, 'A5'], [6, 'B7'], [10, 'x']]);
  M.setFrom(s, 8, '!B7', 16);
  assert.deepEqual(s.values, [[0, 'x'], [4, 'A5'], [6, 'B7'], [8, '!B7'], [10, 'x']]);
  M.setFrom(s, 12, '11', 16);
  assert.deepEqual(s.values[s.values.length - 1], [12, '11']);
});

test('model: moveChange is clamped by neighbours (AC-4.5)', () => {
  const s = { kind: 'bit', values: [[0, '0'], [4, '1'], [8, '0']] };
  assert.equal(M.moveChange(s, 4, 10, 16), 7);
  assert.deepEqual(s.values, [[0, '0'], [7, '1'], [8, '0']]);
  assert.equal(M.moveChange(s, 7, 0, 16), 1);
  assert.equal(M.moveChange(s, 8, 99, 16), 15);
});

test('model: clear, invert, shift a range (AC-4.6)', () => {
  const bus = { kind: 'bus', values: [[0, 'x'], [4, 'A5'], [10, 'x']] };
  M.clearRange(bus, 4, 6, 16);
  assert.deepEqual(bus.values, [[0, 'x'], [6, 'A5'], [10, 'x']]);
  const bit = { kind: 'bit', values: [[0, '0'], [4, '1'], [8, '0']] };
  M.clearRange(bit, 4, 6, 16);
  assert.deepEqual(bit.values, [[0, '0'], [6, '1'], [8, '0']]);
  const b2 = { kind: 'bit', values: [[0, '0'], [4, '1'], [8, '0']] };
  M.invertRange(b2, 2, 6, 16);
  assert.deepEqual(b2.values, [[0, '0'], [2, '1'], [4, '0'], [6, '1'], [8, '0']]);
  const b3 = { kind: 'bit', values: [[0, '0'], [4, '1'], [6, '0']] };
  M.shiftRange(b3, 4, 6, 1, 16);
  assert.deepEqual(b3.values, [[0, '0'], [5, '1'], [7, '0']]);
  M.shiftRange(b3, 5, 7, -1, 16);
  assert.deepEqual(b3.values, [[0, '0'], [4, '1'], [6, '0']]);
});

test('model: insert and delete ticks move gaps too (AC-4.6, AC-6.4)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  M.insertTicks(doc, 2, 3);
  assert.equal(doc.time.ticks, 19);
  assert.deepEqual(doc.signals[1].values, [[0, '0'], [7, '1'], [13, '0']]);
  assert.equal(doc.gaps[0].tick, 15);
  M.deleteTicks(doc, 2, 3);
  assert.equal(doc.time.ticks, 16);
  assert.deepEqual(doc.signals[1].values, [[0, '0'], [4, '1'], [10, '0']]);
  assert.equal(doc.gaps[0].tick, 12);
  // deleting a range that contains the gap removes it
  M.deleteTicks(doc, 11, 2);
  assert.equal(doc.gaps.length, 0);
  // value at the end of a deleted range survives
  const d2 = M.createDocument(); d2.time.ticks = 10;
  const s = M.createSignal(d2, { kind: 'bit', values: [[0, '0'], [3, '1'], [5, '0']] }); d2.signals.push(s);
  M.deleteTicks(d2, 2, 2);
  assert.deepEqual(s.values, [[0, '0'], [2, '1'], [3, '0']]);
});

test('model: copy/paste a rectangle keeps the shape (AC-4.6)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  const clip = M.copyRect(doc, ['s2', 's4'], 3, 6);
  assert.equal(clip.width, 3);
  assert.deepEqual(clip.rows[0].dense, ['0', '1', '1']);
  const n = M.pasteRect(doc, ['s2', 's4'], 12, clip);
  assert.equal(n, 2);
  assert.deepEqual(doc.signals[1].values, [[0, '0'], [4, '1'], [10, '0'], [13, '1'], [15, '0']]);
  assert.deepEqual(doc.signals[3].values, [[0, 'x'], [4, 'A5'], [10, 'x'], [13, 'A5'], [15, 'x']]);
  // paste onto a generated clock is ignored
  assert.equal(M.pasteRect(doc, ['s1'], 0, clip), 0);
});

test('model: gaps refused at 0, end and duplicates (AC-6.1, §5.7)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  assert.throws(() => M.addGap(doc, 12), /already/);
  assert.throws(() => M.addGap(doc, 0));
  assert.throws(() => M.addGap(doc, 16));
  const g = M.addGap(doc, 5, { label: 'x' });
  assert.equal(g.id, 'g2');
  assert.deepEqual(doc.gaps.map((x) => x.tick), [5, 12]);
});

test('model: time setup and derived end (§5.2, AC-1.2)', () => {
  assert.deepEqual(M.computeTicks(0, 80, 5), { ticks: 16, end: 80, rounded: false });
  assert.deepEqual(M.computeTicks(0, 82, 5), { ticks: 17, end: 85, rounded: true });
  assert.throws(() => M.computeTicks(0, 80, 0), /Step/);
  assert.throws(() => M.computeTicks(10, 5, 1), /End/);
  assert.throws(() => M.computeTicks(0, 1e9, 1), /Too many/);
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  assert.equal(M.timeOfTick(doc, 11), 55);
  assert.equal(M.timeOfTick(doc, 12), 560); // 12 + span 100 ticks, ×5 ns
});

test('model: parse name width (AC-2.2), duplicate, delete, move, detach (AC-2.3)', () => {
  assert.deepEqual(M.parseNameWidth('addr[31:0]'), { base: 'addr', width: 32, msb: 31, lsb: 0 });
  assert.equal(M.parseNameWidth('clk'), null);
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  const c = M.duplicateSignal(doc, 's2');
  assert.equal(doc.signals[2].id, c.id);
  M.moveSignal(doc, c.id, 1);
  assert.equal(doc.signals[3].id, c.id);
  M.deleteSignals(doc, [c.id]);
  assert.equal(doc.signals.length, 4);
  M.detach(doc, 's1');
  assert.equal(doc.signals[0].kind, 'bit');
  assert.equal(doc.signals[0].gen, null);
  assert.equal(doc.signals[0].values.length, 16);
  M.moveSignalTo(doc, 's4', 0);
  assert.equal(doc.signals[0].id, 's4');
});

test('history: undo/redo snapshots, >= 200 steps (AC-9.1, AC-9.2)', () => {
  const h = TP.history.createHistory(250);
  let doc = { n: 0 };
  for (let i = 1; i <= 220; i++) { h.push(doc); doc = { n: i }; }
  assert.equal(h.size(), 220);
  let r = h.undo(doc); assert.equal(r.doc.n, 219); doc = r.doc;
  r = h.undo(doc); assert.equal(r.doc.n, 218); doc = r.doc;
  r = h.redo(doc); assert.equal(r.doc.n, 219); doc = r.doc;
  h.push(doc); assert.equal(h.canRedo(), false);
});

test('ruler labels use 1/2/5 x 10^n intervals that do not overlap (AC-1.3)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  for (const tw of [4, 8, 24, 60, 200]) {
    const lay = TP.layout.createLayout(doc, { tickWidth: tw });
    const n = TP.axis.labelInterval(doc, lay);
    assert.ok([1, 2, 5, 10, 20, 50, 100].includes(n), 'interval ' + n);
    const widest = TP.svg.textWidth(TP.units.fmtNum(TP.model.timeOfTick(doc, 16)) + ' ns', 10);
    assert.ok(n * tw >= widest, 'labels overlap at ' + tw + ' px/tick');
  }
});

test('longer range holds the last value, shorter range cuts values (AC-1.4)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  doc.time.ticks = 30;
  M.normalize(doc);
  assert.equal(M.valueAt(doc.signals[1].values, 29), '0');
  assert.equal(M.valueAt(doc.signals[3].values, 29), 'x');
  assert.equal(M.valuesOf(doc.signals[0], doc).length, 30); // clock extends
  doc.time.ticks = 8;
  M.normalize(doc);
  assert.deepEqual(doc.signals[1].values, [[0, '0'], [4, '1']]);
  assert.equal(doc.gaps.length, 0); // gap at 12 is past the end
});

test('renderer: values too wide for the bus are drawn in red (AC-2.4)', () => {
  const doc = M.normalize(TP.readJSON('examples/handshake.timingpad.json'));
  doc.signals[3].width = 4; // A5 no longer fits
  const svg = TP.renderer.exportSvgString(doc);
  assert.ok(svg.includes('fill="' + TP.svg.THEMES.light.warn + '">A5<'));
});
