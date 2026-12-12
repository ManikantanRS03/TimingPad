// §7.1 — time bar: start, end, step, unit (AC-1.1 .. AC-1.5).
(function (root) {
  const TP = root.TP;
  const M = TP.model;
  const U = TP.units;
  const T = TP.T;
  const { $ } = TP.dom;
  const app = () => TP.app;

  function msg(text, ok) {
    const m = $('#tb-msg');
    m.textContent = text || '';
    m.classList.toggle('ok', !!ok);
    clearTimeout(msg.t);
    if (text) msg.t = setTimeout(() => { m.textContent = ''; }, 5000);
  }

  /** Number from text, accepting an optional unit ("80ns") converted to the doc unit. */
  function readNum(text, unit) {
    const t = U.parseTime(text, unit);
    if (!t) return null;
    return U.convert(t.value, t.unit, unit);
  }

  function refresh() {
    const doc = app().store.doc;
    const set = (id, v) => { const i = $(id); if (document.activeElement !== i) { i.value = v; i.classList.remove('bad'); } };
    set('#tb-title', doc.meta.title || '');
    set('#tb-start', U.fmtNum(doc.time.start));
    set('#tb-end', U.fmtNum(M.endTime(doc)));
    set('#tb-step', U.fmtNum(doc.time.step));
    if (document.activeElement !== $('#tb-unit')) $('#tb-unit').value = doc.time.unit;
    $('#tb-ticks').textContent = String(doc.time.ticks);
  }

  function bad(input, text) {
    input.classList.add('bad');
    msg(text);
    setTimeout(() => { input.classList.remove('bad'); refresh(); }, 50); // AC-1.2: last valid value comes back
  }

  function applyRange(start, end, step) {
    const doc = app().store.doc;
    let r;
    try { r = M.computeTicks(start, end, step); } catch (e) { return e.message; }
    const old = doc.time.ticks;
    const res = app().store.apply('Time range', (d) => { d.time.start = start; d.time.step = step; d.time.ticks = r.ticks; });
    if (!res.ok) return res.error ? res.error.message : 'Refused';
    if (r.rounded) msg('End rounded up to ' + U.fmtNum(r.end) + ' ' + doc.time.unit + ' (whole steps)', true);
    if (r.ticks < old) TP.toast.toast(T.cutNotice(old - r.ticks), { actions: [{ label: 'Undo', fn: () => app().store.undo() }] }); // AC-1.4
    return null;
  }

  async function onStep(input) {
    const doc = app().store.doc;
    const v = readNum(input.value, doc.time.unit);
    if (!(v > 0)) { bad(input, 'Step must be a number greater than 0'); return; }
    if (v === doc.time.step) return;
    const hasContent = doc.signals.some((s) => !M.isGenerated(s) && s.values.length > 1) || doc.gaps.length || doc.annotations.length;
    let mode = 'ticks';
    if (hasContent) { // AC-1.5
      mode = await TP.toast.choose(T.stepChoiceTitle, T.stepChoiceMsg, [{ label: T.keepTicks, value: 'ticks' }, { label: T.keepPhysical, value: 'physical' }]);
      if (!mode) { refresh(); return; }
    }
    if (mode === 'ticks' && doc.time.ticks > M.LIMITS.ticks) { bad(input, 'Too many ticks'); return; }
    app().store.apply('Change step', (d) => TP.generators.changeStep(d, v, mode));
    const mis = TP.generators.misfitClocks(app().store.doc);
    if (mis.length) TP.toast.toast(T.gridFitClocks(mis.length), { type: 'warn' });
  }

  function init() {
    const on = (id, fn) => {
      const i = $(id);
      i.addEventListener('change', () => fn(i));
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } if (e.key === 'Escape') { refresh(); i.blur(); } });
    };
    on('#tb-title', (i) => app().store.apply('Title', (d) => { d.meta.title = i.value; }));
    on('#tb-start', (i) => {
      const doc = app().store.doc;
      const v = readNum(i.value, doc.time.unit);
      if (v == null) { bad(i, 'Start must be a number'); return; }
      const err = applyRange(v, M.endTime(doc), doc.time.step);
      if (err) bad(i, err);
    });
    on('#tb-end', (i) => {
      const doc = app().store.doc;
      const v = readNum(i.value, doc.time.unit);
      if (v == null) { bad(i, 'End must be a number'); return; }
      const err = applyRange(doc.time.start, v, doc.time.step);
      if (err) bad(i, err);
    });
    on('#tb-step', onStep);
    $('#tb-unit').addEventListener('change', () => {
      const u = $('#tb-unit').value;
      app().store.apply('Time unit', (d) => {
        const from = d.time.unit;
        d.time.start = U.convert(d.time.start, from, u);
        d.time.step = U.convert(d.time.step, from, u);
        d.time.unit = u;
      });
    });
  }

  TP.timebar = { init, refresh };
})(typeof globalThis !== 'undefined' ? globalThis : this);
