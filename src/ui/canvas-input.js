// §7.4–7.7 — mouse and keyboard editing on the canvas: paint and select
// tools, edge dragging, inline bus editor, analog points, gaps, annotation
// tools and the measure tool.
(function (root) {
  const TP = root.TP;
  const M = TP.model;
  const T = TP.T;
  const { el, $ } = TP.dom;
  const app = () => TP.app;
  const store = () => TP.app.store;
  const ui = () => TP.app.ui;
  let drag = null;
  let editor = null;
  let fallbackWarned = false;

  function wrap() { return $('#canvas-wrap'); }
  function pos(e) { const r = wrap().getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  function hit(p) {
    const lay = app().layout;
    if (!lay) return null;
    const ticks = store().doc.time.ticks;
    const row = lay.rowAt(p.y);
    const xt = lay.xToTick(Math.max(0, p.x));
    const tf = xt.tick;
    // look the signal up in the current document: the layout may be one frame old
    const sig = row && row.type === 'signal' ? M.findSignal(store().doc, row.signal.id) : null;
    return {
      x: p.x, y: p.y, row: sig ? Object.assign({}, row, { signal: sig }) : row, sig, tickF: tf,
      tick: Math.max(0, Math.min(ticks - 1, Math.floor(tf))),
      boundary: Math.max(0, Math.min(ticks, Math.round(tf))),
      inGap: xt.inGap, inside: p.x >= 0 && p.x <= lay.width && p.y >= 0 && p.y <= lay.height,
    };
  }

  function edgeAt(h) {
    if (!h || !h.sig || !M.isDigital(h.sig) || M.isGenerated(h.sig)) return null;
    let best = null;
    for (const t of TP.waveDigital.transitionXs(store().doc, h.sig, app().layout)) {
      const d = Math.abs(t.x - h.x);
      if (d <= 4 && (!best || d < best.d)) best = { tick: t.tick, d };
    }
    return best;
  }

  function pointAt(h) {
    if (!h || !h.sig || h.sig.kind !== 'analog') return null;
    let best = null;
    for (const q of TP.waveAnalog.screenPoints(store().doc, h.sig, h.row, app().layout)) {
      const d = Math.hypot(q.x - h.x, q.y - h.y);
      if (d <= 7 && (!best || d < best.d)) best = { index: q.index, d };
    }
    return best;
  }

  function analogAt(h, alt) {
    const b = TP.waveAnalog.band(h.sig, h.row);
    const v = Math.max(b.min, Math.min(b.max, b.v(h.y)));
    const span = b.max - b.min;
    const value = TP.units.clean(Math.round(v / span * 1000) / 1000 * span); // 0.1 % resolution
    const tick = alt ? Math.round(h.tickF * 4) / 4 : Math.round(h.tickF);
    return { tick: Math.max(0, Math.min(store().doc.time.ticks, tick)), value };
  }

  function selectOnly(patch) {
    const u = ui();
    u.selection = null; u.selectedSignals = []; u.selectedGap = null; u.selectedAnn = null; u.selectedPoint = null;
    Object.assign(u, patch || {});
  }

  async function askDetach(sig) {
    const ok = await TP.toast.confirm(T.detachAsk.replace('clock', sig.gen.type === 'clock' ? 'clock' : 'generator'), T.detachYes, T.cancel); // AC-3.5
    if (ok) app().actions.detach(sig.id);
  }

  function noteFallback(r) {
    if (r && r.fallback && !fallbackWarned) { fallbackWarned = true; TP.toast.toast(T.snapFallback, { type: 'warn' }); }
  }

  function nextNodeName(doc) {
    const used = new Set(doc.annotations.filter((a) => a.type === 'node').map((a) => a.name));
    for (const c of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.has(c)) return c;
    return 'n' + used.size;
  }

  // ---------------- pointer handlers ----------------
  function onDown(e) {
    if (e.button !== 0) return;
    if (editor) closeEditor(true);
    TP.names.closeMenus();
    $('#workspace').focus({ preventScroll: true });
    const h = hit(pos(e));
    if (!h || !h.inside) return;
    const u = ui();
    const doc = store().doc;
    app().altKey = e.altKey;
    let annEl = e.target.closest && e.target.closest('[data-ann]');
    // regions are a background: with the Paint tool they must not swallow clicks on signals
    if (annEl && u.tool === 'paint') {
      const a = doc.annotations.find((x) => x.id === annEl.getAttribute('data-ann'));
      if (a && a.type === 'region') annEl = null;
    }
    if (u.tool === 'gap') {
      if (h.boundary > 0 && h.boundary < doc.time.ticks) { if (app().addGapAt(h.boundary)) app().setTool('paint'); }
      return;
    }
    if (u.tool === 'marker') {
      const n = doc.annotations.filter((a) => a.type === 'marker').length + 1;
      const r = store().apply('Add marker', (d) => { const a = { id: M.nextId(d, 'a'), type: 'marker', tick: h.boundary, label: 'T' + n, color: '#888888' }; d.annotations.push(a); return a.id; });
      if (r.ok) { selectOnly({ selectedAnn: r.result }); app().setTool('paint'); }
      return;
    }
    if (u.tool === 'text') {
      if (!h.sig) return;
      const r = store().apply('Add text', (d) => { const a = { id: M.nextId(d, 'a'), type: 'text', signal: h.sig.id, tick: h.boundary, text: 'note' }; d.annotations.push(a); return a.id; });
      if (r.ok) { selectOnly({ selectedAnn: r.result }); app().setTool('paint'); setTimeout(() => { const f = document.querySelector('[data-key="ann.text"]'); if (f) { f.focus(); f.select(); } }, 30); }
      return;
    }
    if (u.tool === 'region') {
      u.regionDrag = { from: h.boundary, to: h.boundary };
      drag = { type: 'region' };
      capture(e);
      return;
    }
    if (u.tool === 'arrow') {
      if (!h.sig) return;
      const pt = { signal: h.sig.id, tick: h.boundary };
      if (!u.arrowFrom) { u.arrowFrom = pt; app().renderOverlay(); return; }
      const from = u.arrowFrom;
      u.arrowFrom = null;
      const r = store().apply('Add arrow', (d) => {
        const node = (p) => {
          const ex = d.annotations.find((a) => a.type === 'node' && a.signal === p.signal && a.tick === p.tick);
          if (ex) return ex.name;
          const name = nextNodeName(d);
          d.annotations.push({ id: M.nextId(d, 'a'), type: 'node', signal: p.signal, tick: p.tick, name, auto: true });
          return name;
        };
        const fromName = node(from), toName = node(pt);
        const a = { id: M.nextId(d, 'a'), type: 'arrow', from: fromName, to: toName, style: e.shiftKey ? 'bracket' : 'spline', label: 'auto' };
        d.annotations.push(a);
        return a.id;
      });
      if (r.ok) selectOnly({ selectedAnn: r.result });
      return;
    }
    if (u.tool === 'measure') {
      let t = h.boundary;
      if (h.sig) {
        let best = null;
        for (const v of M.valuesOf(h.sig, doc)) {
          if (v[0] <= 0) continue;
          const d = Math.abs(app().layout.tickX(v[0]) - h.x);
          if (d <= 10 && (!best || d < best.d)) best = { t: v[0], d };
        }
        if (best) t = best.t;
      }
      u.measure = u.measure.length >= 2 ? [t] : u.measure.concat([t]);
      app().renderOverlay();
      app().updateStatus();
      return;
    }
    if (annEl && u.tool === 'select') {
      selectOnly({ selectedAnn: annEl.getAttribute('data-ann') });
      app().render();
      return;
    }
    if (h.inGap) {
      selectOnly({ selectedGap: h.inGap.id });
      app().render();
      return;
    }
    if (u.tool === 'select' || !h.sig) {
      if (!h.sig && u.tool !== 'select') { selectOnly(); app().render(); return; }
      startSelect(h, e);
      return;
    }
    // ---- paint tool ----
    const sig = h.sig;
    if (sig.kind === 'spacer') { selectOnly({ selectedSignals: [sig.id] }); app().render(); return; }
    if (annEl) { selectOnly({ selectedAnn: annEl.getAttribute('data-ann') }); app().render(); return; }
    if (sig.props && sig.props.locked) { TP.toast.toast(T.locked + ': ' + sig.name); return; }
    if (M.isGenerated(sig)) { askDetach(sig); return; }
    const edge = edgeAt(h);
    if (edge) {
      drag = { type: 'edge', id: sig.id, from: edge.tick, last: edge.tick };
      store().begin();
      wrap().classList.add('dragging');
      capture(e);
      return;
    }
    if (sig.kind === 'analog') {
      const p = pointAt(h);
      if (p) {
        selectOnly({ selectedPoint: { signal: sig.id, index: p.index } });
        drag = { type: 'point', id: sig.id, index: p.index };
        store().begin();
        capture(e);
        app().render();
        return;
      }
      const a = analogAt(h, e.altKey);
      const r = store().apply('Add point', (d) => { M.findSignal(d, sig.id).values.push([a.tick, a.value]); });
      if (r.ok) {
        const idx = M.findSignal(store().doc, sig.id).values.findIndex((v) => v[0] === a.tick);
        selectOnly({ selectedPoint: { signal: sig.id, index: idx } });
        drag = { type: 'point', id: sig.id, index: idx };
        store().begin();
        capture(e);
      }
      return;
    }
    if (sig.kind === 'bus') {
      startSelect(h, e, true);
      return;
    }
    // bit: flip the clicked tick; drag paints that value (AC-4.1)
    const cur = M.valueAt(sig.values, h.tick);
    const value = cur === '1' ? '0' : '1';
    drag = { type: 'paint', id: sig.id, start: h.tick, value, alt: e.altKey };
    selectOnly();
    store().begin();
    paintTo(h.tick);
    capture(e);
  }

  function startSelect(h, e, singleRow) {
    const lay = app().layout;
    const rows = lay.rows.filter((r) => r.type === 'signal');
    const startIdx = h.sig ? rows.findIndex((r) => r.signal.id === h.sig.id) : rows.findIndex((r) => r.y > h.y);
    if (startIdx < 0) return;
    drag = { type: 'select', rowIdx: startIdx, tick: h.tick, rows, singleRow };
    selectOnly({ selection: { signals: [rows[startIdx].signal.id], from: h.tick, to: h.tick + 1 } });
    app().render();
    capture(e);
  }

  function paintTo(tick) {
    const d0 = drag;
    store().preview((d) => {
      const s = M.findSignal(d, d0.id);
      const r = TP.snap.snapRange(d, s, d0.start, tick, { disable: d0.alt });
      noteFallback(r);
      M.setRange(s, r.from, r.to, d0.value, d.time.ticks);
    });
  }

  function capture(e) { try { wrap().setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }

  function onMove(e) {
    const h = hit(pos(e));
    const u = ui();
    app().altKey = e.altKey;
    if (drag && h) {
      if (drag.type === 'paint') paintTo(h.tick);
      else if (drag.type === 'edge') {
        const d0 = drag;
        let target = h.boundary;
        const s0 = M.findSignal(store()._base || store().doc, d0.id);
        if (!e.altKey) { const sn = TP.snap.snapTick(store().doc, s0, h.tickF); if (sn.edges) target = sn.tick; }
        store().preview((d) => { d0.last = M.moveChange(M.findSignal(d, d0.id), d0.from, target, d.time.ticks); });
      } else if (drag.type === 'point') {
        const d0 = drag;
        const row = app().layout.rowOf(d0.id);
        if (row) {
          const a = analogAt(Object.assign({}, h, { sig: row.signal, row }), e.altKey);
          store().preview((d) => {
            const s = M.findSignal(d, d0.id);
            const moved = s.values[d0.index];
            if (!moved) return;
            s.values = s.values.filter((v, i) => i === d0.index || v[0] !== a.tick);
            s.values[s.values.indexOf(moved)] = [a.tick, a.value];
            d0.tick = a.tick;
          });
        }
      } else if (drag.type === 'select') {
        const rows = drag.rows;
        let idx = rows.findIndex((r) => h.y >= r.y && h.y < r.y + r.h);
        if (idx < 0) idx = h.y < 0 ? 0 : rows.length - 1;
        if (drag.singleRow) idx = drag.rowIdx;
        const a = Math.min(drag.rowIdx, idx), b = Math.max(drag.rowIdx, idx);
        u.selection = { signals: rows.slice(a, b + 1).map((r) => r.signal.id), from: Math.min(drag.tick, h.tick), to: Math.max(drag.tick, h.tick) + 1 };
        app().renderOverlay();
        app().updateStatus();
      } else if (drag.type === 'region') {
        u.regionDrag.to = h.boundary;
        app().renderOverlay();
      }
    }
    // hover, ghost marker (AC-5.2) and edge cursor (AC-4.5)
    u.hover = h && h.inside ? h : null;
    u.ghost = null;
    const cw = wrap();
    cw.classList.toggle('edge-hover', !drag && u.tool === 'paint' && !!edgeAt(h));
    if (h && h.sig && u.tool === 'paint' && (h.sig.kind === 'bit' || h.sig.kind === 'bus') && !M.isGenerated(h.sig) && !e.altKey) {
      const mode = TP.registry.get(h.sig, 'snap');
      if (mode !== 'grid' && mode !== 'none') {
        const sn = TP.snap.snapTick(store().doc, h.sig, h.tick); // same tick the paint/edit will use
        if (sn.edges) u.ghost = { x: app().layout.tickX(sn.tick), y0: h.row.y, y1: h.row.y + h.row.h };
      }
    }
    app().renderOverlay();
    app().updateStatus();
  }

  function onUp() {
    if (!drag) return;
    const d0 = drag;
    drag = null;
    wrap().classList.remove('dragging');
    const u = ui();
    if (d0.type === 'paint') store().commit('Paint');
    else if (d0.type === 'edge') store().commit('Move edge');
    else if (d0.type === 'point') {
      store().commit('Move point');
      const s = M.findSignal(store().doc, d0.id);
      if (s && d0.tick != null) { const i = s.values.findIndex((v) => v[0] === d0.tick); if (i >= 0) u.selectedPoint = { signal: d0.id, index: i }; }
      app().render();
    } else if (d0.type === 'region') {
      const a = Math.min(u.regionDrag.from, u.regionDrag.to), b = Math.max(u.regionDrag.from, u.regionDrag.to);
      u.regionDrag = null;
      if (b > a) {
        const r = store().apply('Add region', (d) => { const x = { id: M.nextId(d, 'a'), type: 'region', from: a, to: b, label: '', color: '#ffe08a' }; d.annotations.push(x); return x.id; });
        if (r.ok) { selectOnly({ selectedAnn: r.result }); app().setTool('paint'); }
      } else app().renderOverlay();
    } else if (d0.type === 'select') {
      app().render();
    }
  }

  function onDbl(e) {
    const h = hit(pos(e));
    if (!h || !h.sig) return;
    if (h.sig.kind === 'bus') {
      if (M.isGenerated(h.sig)) { askDetach(h.sig); return; }
      openBusEditor(h.sig.id, h.tick, e.altKey);
    }
  }

  // ---------------- inline bus editor (AC-4.3) ----------------
  function openBusEditor(id, tick, alt) {
    closeEditor(false);
    const doc = store().doc;
    const s = M.findSignal(doc, id);
    if (!s || s.kind !== 'bus') return;
    if (s.props && s.props.locked) { TP.toast.toast(T.locked + ': ' + s.name); return; }
    if (M.isGenerated(s)) { askDetach(s); return; }
    let t = tick;
    if (!alt) { const sn = TP.snap.snapTick(doc, s, tick); noteFallback(sn); t = sn.tick; }
    const lay = app().layout;
    const row = lay.rowOf(id);
    if (!row) return;
    const next = M.nextChange(s.values, t);
    const x0 = lay.tickX(t), x1 = lay.tickX(next == null ? doc.time.ticks : next);
    const cur = M.valueAt(s.values, t);
    const input = el('input', { type: 'text', class: 'bus-editor', value: cur === 'x' ? '' : cur, 'aria-label': 'Value of ' + s.name + ' at tick ' + t, placeholder: 'value, label, x, z, !re-assert' });
    input.style.left = x0 + 'px';
    input.style.top = (row.y + Math.max(0, (row.h - 22) / 2)) + 'px';
    input.style.width = Math.max(80, Math.min(260, x1 - x0)) + 'px';
    input.style.fontSize = (12 * (lay.fs || 1)) + 'px';
    wrap().appendChild(input);
    editor = { input, id, tick: t };
    selectOnly({ selection: { signals: [id], from: t, to: next == null ? doc.time.ticks : next } });
    app().renderOverlay();
    input.focus();
    input.select();
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); closeEditor(true); }
      else if (e.key === 'Escape') { e.preventDefault(); closeEditor(false); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        const ed = editor;
        closeEditor(true);
        const s2 = M.findSignal(store().doc, ed.id);
        const n = s2 && (e.shiftKey ? prevChange(s2.values, ed.tick) : M.nextChange(s2.values, ed.tick));
        if (n != null) setTimeout(() => openBusEditor(ed.id, n, true), 0);
      }
    });
    input.addEventListener('blur', () => setTimeout(() => { if (editor && editor.input === input) closeEditor(true); }, 0));
  }

  function prevChange(values, t) {
    const i = M.indexAt(values, t);
    if (i < 0) return null;
    if (values[i][0] < t) return values[i][0];
    return i > 0 ? values[i - 1][0] : null;
  }

  function closeEditor(commit) {
    if (!editor) return;
    const ed = editor;
    editor = null;
    const text = ed.input.value;
    ed.input.remove();
    if (!commit) { app().render(); return; }
    const s = M.findSignal(store().doc, ed.id);
    if (!s) return;
    const parsed = TP.values.parseBusInput(text, s.radix, s.width);
    if (parsed.overflow) TP.toast.toast('"' + TP.model.strip(parsed.value) + '" does not fit in ' + s.width + ' bits (shown in red)', { type: 'warn' });
    if (parsed.value === M.valueAt(s.values, ed.tick) && !parsed.bang) { app().render(); return; }
    store().apply('Set bus value', (d) => { M.setFrom(M.findSignal(d, ed.id), ed.tick, parsed.value, d.time.ticks); });
  }

  function init() {
    const w = wrap();
    w.addEventListener('pointerdown', onDown);
    w.addEventListener('pointermove', onMove);
    w.addEventListener('pointerup', onUp);
    w.addEventListener('pointercancel', () => { if (drag) { store().cancel(); drag = null; } });
    w.addEventListener('dblclick', onDbl);
    w.addEventListener('pointerleave', () => { if (!drag) { ui().hover = null; ui().ghost = null; app().renderOverlay(); app().updateStatus(); } });
    $('#workspace').addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = $('#workspace').getBoundingClientRect();
      app().zoomTo(ui().tickWidth * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left);
    }, { passive: false });
  }

  TP.canvasInput = { init, openBusEditor, closeEditor, hit };
})(typeof globalThis !== 'undefined' ? globalThis : this);
