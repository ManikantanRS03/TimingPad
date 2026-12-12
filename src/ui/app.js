// §12.3 — startup, store (document + UI state), render loop and actions.
// All document changes go through store.apply(); the UI never mutates doc.
(function (root) {
  const TP = root.TP;
  const M = TP.model;
  const T = TP.T;
  const { el, $ } = TP.dom;
  const toast = (m, o) => TP.toast.toast(m, o);

  const ui = {
    tool: 'paint', tickWidth: 24,
    selection: null,          // { signals: [ids], from, to } tick range (to exclusive)
    selectedSignals: [],      // names column selection
    selectedGap: null, selectedAnn: null, selectedPoint: null, // {signal, index}
    hover: null, ghost: null, clipboard: null, measure: [], arrowFrom: null, regionDrag: null,
    anchorSignal: null,
  };
  const history = TP.history.createHistory(300);
  let pending = false;
  let autosaveTimer = null;
  let lastViolations = 0;

  function checkLimits(doc) {
    if (doc.signals.length > M.LIMITS.signals) throw new Error('Too many signals (limit ' + M.LIMITS.signals + ')');
    if (doc.time.ticks > M.LIMITS.ticks) throw new Error('Too many ticks (limit ' + M.LIMITS.ticks + ')');
  }

  const store = {
    doc: null,
    ui,
    history,
    _base: null,
    /** Runs fn on a copy of the document; commits on success (§11). */
    apply(label, fn) {
      if (this._base) this.commit('');
      const copy = M.clone(this.doc);
      let result;
      try {
        result = fn(copy);
        M.normalize(copy);
        checkLimits(copy);
      } catch (e) {
        toast(e.message || String(e), { type: 'error' });
        return { ok: false, error: e };
      }
      if (result === false) return { ok: false };
      history.push(this.doc, label);
      copy.meta.modified = M.nowIso();
      this.doc = copy;
      changed(true);
      return { ok: true, result };
    },
    /** Transient edits during a drag: one undo step per drag (AC-4.8). */
    begin() { this._base = this.doc; },
    preview(fn) {
      if (!this._base) this.begin();
      const copy = M.clone(this._base);
      try { fn(copy); M.normalize(copy); } catch (e) { return false; }
      this.doc = copy;
      changed(false);
      return true;
    },
    commit(label) {
      const base = this._base;
      this._base = null;
      if (!base) return;
      if (JSON.stringify(base) === JSON.stringify(this.doc)) { this.doc = base; changed(false); return; }
      history.push(base, label);
      this.doc.meta.modified = M.nowIso();
      changed(true);
    },
    cancel() { if (this._base) { this.doc = this._base; this._base = null; changed(false); } },
    undo() {
      this.cancel();
      const r = history.undo(this.doc);
      if (!r) { toast('Nothing to undo'); return; }
      this.doc = r.doc;
      changed(true);
      if (r.label) setHint('Undo: ' + r.label);
    },
    redo() {
      const r = history.redo(this.doc);
      if (!r) { toast('Nothing to redo'); return; }
      this.doc = r.doc;
      changed(true);
      if (r.label) setHint('Redo: ' + r.label);
    },
    /** Replaces the whole document (open/new/import). Undoable when label given. */
    load(doc, label) {
      M.normalize(doc);
      if (label && this.doc) history.push(this.doc, label);
      this.doc = doc;
      ui.tickWidth = (doc.view && doc.view.tickWidth) || 24;
      clearSelection();
      changed(true);
    },
    /** View settings (theme, zoom): not part of undo (AC-9.1). */
    setView(patch) {
      Object.assign(this.doc.view, patch);
      changed(true);
    },
  };

  function changed(docChanged) {
    if (docChanged) scheduleAutosave();
    if (pending) return;
    pending = true;
    const go = () => { if (pending) { pending = false; render(); } };
    if (root.requestAnimationFrame) root.requestAnimationFrame(go);
    setTimeout(go, 50); // rAF does not run in hidden/background frames
  }

  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => { TP.project.autosaveWrite(store.doc); }, 1500);
  }

  function clearSelection() {
    ui.selection = null; ui.selectedSignals = []; ui.selectedGap = null; ui.selectedAnn = null; ui.selectedPoint = null; ui.measure = []; ui.arrowFrom = null;
  }

  function validateSelection() {
    const doc = store.doc;
    const ids = new Set(doc.signals.map((s) => s.id));
    ui.selectedSignals = ui.selectedSignals.filter((id) => ids.has(id));
    if (ui.selection) {
      ui.selection.signals = ui.selection.signals.filter((id) => ids.has(id));
      ui.selection.to = Math.min(ui.selection.to, doc.time.ticks);
      if (!ui.selection.signals.length || ui.selection.from >= ui.selection.to) ui.selection = null;
    }
    if (ui.selectedGap && !doc.gaps.some((g) => g.id === ui.selectedGap)) ui.selectedGap = null;
    if (ui.selectedAnn && !doc.annotations.some((a) => a.id === ui.selectedAnn)) ui.selectedAnn = null;
    if (ui.selectedPoint) {
      const s = M.findSignal(doc, ui.selectedPoint.signal);
      if (!s || s.kind !== 'analog' || ui.selectedPoint.index >= s.values.length) ui.selectedPoint = null;
    }
  }

  // ---------------- rendering ----------------
  function viewRange() {
    const doc = store.doc;
    const big = doc.signals.length * doc.time.ticks > 200000;
    if (!big) return null;
    const ws = $('#workspace');
    const namew = $('#names').offsetWidth;
    return { x0: ws.scrollLeft - namew, x1: ws.scrollLeft + ws.clientWidth };
  }

  function render() {
    const doc = store.doc;
    if (!doc) return;
    validateSelection();
    $('#app').setAttribute('data-theme', doc.view.theme === 'dark' ? 'dark' : 'light');
    let r;
    try {
      r = TP.renderer.renderScreen(doc, { tickWidth: ui.tickWidth, viewRange: viewRange() });
    } catch (e) {
      console.error(e);
      toast(T.somethingWrong(e.message), { type: 'error' });
      return;
    }
    app.layout = r.layout;
    app.stats = r.stats;
    $('#ruler-wrap').replaceChildren(TP.svg.toDOM(r.ruler));
    $('#canvas-host').replaceChildren(TP.svg.toDOM(r.body));
    $('#ruler-wrap').style.display = r.layout.rulerHeight ? '' : 'none';
    $('#corner').style.height = r.layout.rulerHeight + 'px';
    $('#corner').textContent = r.layout.rulerHeight ? doc.time.unit : '';
    const ov = $('#overlay');
    ov.setAttribute('width', Math.max(1, r.layout.width));
    ov.setAttribute('height', Math.max(1, r.layout.height));
    $('#empty-hint').hidden = doc.signals.length > 0;
    $('#zoom-label').textContent = Math.round((ui.tickWidth / 24) * 100) + '%';
    // diagram text size: name column follows the SVG text scale
    const fs = r.layout.fs || 1;
    $('#text-label').textContent = Math.round(fs * 100) + '%';
    $('#names').style.fontSize = (13 * fs) + 'px';
    const namew = Math.max(170, Math.ceil(TP.renderer.nameWidthFor(doc, r.layout) + 48 * Math.max(1, fs)));
    $('#app').style.setProperty('--namew', namew + 'px');
    TP.names.render();
    TP.properties.refresh();
    TP.timebar.refresh();
    TP.toolbar.refresh();
    renderOverlay();
    updateStatus();
    document.title = (doc.meta.title || 'Untitled') + ' — TimingPad';
    if (r.stats.violations !== lastViolations) lastViolations = r.stats.violations;
  }

  /** Cheap layer for hover, selection, ghost markers (not exported). */
  function renderOverlay() {
    const lay = app.layout;
    if (!lay) return;
    const { h, toDOM } = TP.svg;
    const nodes = [];
    const H = lay.height;
    const hov = ui.hover;
    if (hov && hov.row && hov.row.type === 'signal' && hov.tick != null && ui.tool !== 'select') {
      const x0 = lay.tickX(hov.tick), x1 = lay.tickX(hov.tick + 1);
      nodes.push(h('rect', { x: x0, y: hov.row.y, width: x1 - x0, height: hov.row.h, fill: 'var(--hover)' }));
    }
    if (ui.selection) {
      const rows = ui.selection.signals.map((id) => lay.rowOf(id)).filter(Boolean);
      if (rows.length) {
        const y0 = Math.min(...rows.map((r) => r.y)), y1 = Math.max(...rows.map((r) => r.y + r.h));
        const x0 = lay.tickX(ui.selection.from), x1 = lay.tickX(ui.selection.to);
        nodes.push(h('rect', { class: 'tp-sel', x: x0, y: y0, width: Math.max(2, x1 - x0), height: y1 - y0, fill: 'var(--sel)', stroke: 'var(--sel-border)', 'stroke-width': 1 }));
      }
    }
    for (const id of ui.selectedSignals) {
      const r = lay.rowOf(id);
      if (r) nodes.push(h('rect', { x: 0, y: r.y, width: lay.width, height: r.h, fill: 'var(--sel)' }));
    }
    if (ui.selectedGap) {
      const g = lay.gapRegions.find((x) => x.gap.id === ui.selectedGap);
      if (g) nodes.push(h('rect', { x: g.x, y: 0, width: g.w, height: H, fill: 'none', stroke: 'var(--sel-border)', 'stroke-width': 2 }));
    }
    if (ui.selectedPoint) {
      const row = lay.rowOf(ui.selectedPoint.signal);
      if (row) {
        const s = row.signal;
        const all = M.valuesOf(s, store.doc);
        const pt = all[ui.selectedPoint.index];
        if (pt) {
          const b = TP.waveAnalog.band(s, row);
          nodes.push(h('circle', { cx: lay.tickX(pt[0]), cy: b.y(Math.max(b.min, Math.min(b.max, pt[1]))), r: 5, fill: 'none', stroke: 'var(--sel-border)', 'stroke-width': 2 }));
        }
      }
    }
    if (ui.selectedAnn) {
      const a = store.doc.annotations.find((x) => x.id === ui.selectedAnn);
      if (a && (a.type === 'marker')) nodes.push(h('line', { x1: lay.tickX(a.tick), y1: 0, x2: lay.tickX(a.tick), y2: H, stroke: 'var(--sel-border)', 'stroke-width': 3, 'stroke-opacity': 0.5 }));
      if (a && a.type === 'region') nodes.push(h('rect', { x: lay.tickX(a.from), y: 0, width: lay.tickX(a.to) - lay.tickX(a.from), height: H, fill: 'none', stroke: 'var(--sel-border)', 'stroke-width': 2 }));
      if (a && (a.type === 'text' || a.type === 'node')) { const r = lay.rowOf(a.signal); if (r) nodes.push(h('rect', { x: lay.tickX(a.tick) - 3, y: r.y + 1, width: 40, height: r.h - 2, fill: 'none', stroke: 'var(--sel-border)', 'stroke-dasharray': '3 2' })); }
      if (a && a.type === 'arrow') {
        for (const nm of [a.from, a.to]) {
          const n = store.doc.annotations.find((x) => x.type === 'node' && x.name === nm);
          const p = n && TP.annotationsRender.nodePos(store.doc, lay, n);
          if (p) nodes.push(h('circle', { cx: p.x, cy: p.y, r: 6, fill: 'none', stroke: 'var(--sel-border)', 'stroke-width': 2 }));
        }
      }
    }
    if (ui.ghost) {
      nodes.push(h('line', { x1: ui.ghost.x, y1: ui.ghost.y0, x2: ui.ghost.x, y2: ui.ghost.y1, stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-dasharray': '3 2' }));
    }
    for (const m of ui.measure) {
      const x = lay.tickX(m);
      nodes.push(h('line', { x1: x, y1: 0, x2: x, y2: H, stroke: '#e17055', 'stroke-width': 1.5 }));
    }
    if (ui.measure.length === 2) {
      const xa = lay.tickX(ui.measure[0]), xb = lay.tickX(ui.measure[1]);
      nodes.push(h('line', { x1: xa, y1: 8, x2: xb, y2: 8, stroke: '#e17055', 'stroke-width': 1.5 }));
    }
    if (ui.regionDrag) {
      const a = Math.min(ui.regionDrag.from, ui.regionDrag.to), b = Math.max(ui.regionDrag.from, ui.regionDrag.to);
      nodes.push(h('rect', { x: lay.tickX(a), y: 0, width: lay.tickX(b) - lay.tickX(a), height: H, fill: '#ffe08a', 'fill-opacity': 0.4 }));
    }
    if (ui.arrowFrom) {
      const row = lay.rowOf(ui.arrowFrom.signal);
      if (row) nodes.push(h('circle', { cx: lay.tickX(ui.arrowFrom.tick), cy: row.y + row.h / 2, r: 5, fill: 'var(--accent)' }));
    }
    $('#overlay').replaceChildren(...nodes.map((n) => toDOM(n)));
  }

  function fmtT(t) { return TP.units.fmtNum(t) + ' ' + store.doc.time.unit; }

  function updateStatus() {
    const doc = store.doc;
    const hov = ui.hover;
    let cur = 't = –';
    if (hov && hov.tick != null) {
      cur = 't = ' + fmtT(M.timeOfTick(doc, hov.tick)) + ' (tick ' + hov.tick + ')';
      const s = hov.row && hov.row.type === 'signal' ? hov.row.signal : null;
      if (s && M.isDigital(s)) {
        const v = M.valueAt(M.valuesOf(s, doc), hov.tick);
        cur += ' · ' + s.name + ' = ' + v;
        const d = +TP.registry.get(s, 'delay') || 0;
        if (d && !M.isGenerated(s)) cur += ' (drawn at ' + fmtT(M.timeOfTick(doc, hov.tick) + d * doc.time.step) + ')';
      }
    }
    $('#st-cursor').textContent = cur;
    const sel = ui.selection;
    $('#st-sel').textContent = sel ? 'selection: ' + (sel.to - sel.from) + ' ticks = ' + fmtT(TP.units.clean((sel.to - sel.from) * doc.time.step)) + ' × ' + sel.signals.length + ' signal(s)' : '';
    if (ui.measure.length === 2) {
      const dt = Math.abs(M.timeOfTick(doc, ui.measure[1]) - M.timeOfTick(doc, ui.measure[0]));
      $('#st-measure').textContent = 'Δt = ' + fmtT(TP.units.clean(dt)) + ' (' + Math.abs(ui.measure[1] - ui.measure[0]) + ' ticks)';
    } else $('#st-measure').textContent = ui.measure.length === 1 ? 'Δt: click the second edge' : '';
    const v = app.stats ? app.stats.violations : 0;
    $('#st-violations').textContent = v ? '⚠ ' + v + ' setup/hold violation(s)' : '';
    if (!hintOverride) $('#st-hint').textContent = toolHint();
  }

  let hintOverride = null;
  function setHint(text) {
    hintOverride = text;
    $('#st-hint').textContent = text;
    clearTimeout(setHint.t);
    setHint.t = setTimeout(() => { hintOverride = null; updateStatus(); }, 3000);
  }

  function toolHint() {
    return { paint: T.paintHint, select: T.selectHint, gap: T.gapHint, marker: T.markerHint, text: T.textHint, region: T.regionHint, arrow: T.arrowHint, measure: T.measureHint }[ui.tool] || '';
  }

  function setTool(tool) {
    ui.tool = tool;
    ui.arrowFrom = null;
    if (tool !== 'measure') ui.measure = [];
    const cw = $('#canvas-wrap');
    cw.classList.toggle('tool-select', tool === 'select');
    $('#annotate-tool').value = ['arrow', 'marker', 'text', 'region'].includes(tool) ? tool : '';
    TP.toolbar.refresh();
    updateStatus();
    renderOverlay();
  }

  // ---------------- documents ----------------
  function starterDoc() {
    const doc = M.createDocument({ title: 'Untitled' });
    doc.signals.push(M.createSignal(doc, { kind: 'clock', name: 'clk', color: '#222222',
      gen: { type: 'clock', period: 10, periodUnit: 'ns', duty: 0.5, initial: '0', phase: 0, startTick: 0, stopTick: null, idle: '0' } }));
    doc.signals.push(M.createSignal(doc, { kind: 'bit', name: 'valid' }));
    doc.signals.push(M.createSignal(doc, { kind: 'bus', name: 'data[7:0]', width: 8 }));
    return M.normalize(doc);
  }

  function openText(text, name) {
    let r;
    try { r = TP.project.parseAny(text); } catch (e) { toast((name ? name + ': ' : '') + e.message, { type: 'error', timeout: 8000 }); return false; }
    store.load(r.doc, r.kind === 'wavedrom' ? 'Import WaveDrom' : 'Open');
    if (r.kind === 'wavedrom') {
      TP.project.forgetHandle();
      toast('Imported WaveDrom' + (r.notes.length ? ':\n• ' + r.notes.join('\n• ') : ''), { timeout: 7000 });
    } else {
      toast('Opened ' + (name || r.doc.meta.title) + (r.notes.length ? '\n' + r.notes.join('\n') : ''));
    }
    zoomFitIfNeeded();
    return true;
  }

  function zoomFitIfNeeded() {
    setTimeout(() => {
      const ws = $('#workspace');
      if (!app.layout || !ws) return;
      if (app.layout.width > ws.clientWidth * 2.5 || app.layout.width < ws.clientWidth * 0.3) actions.zoomFit();
    }, 0);
  }

  function zoomTo(tw, anchorX) {
    const ws = $('#workspace');
    const old = ui.tickWidth;
    tw = Math.max(4, Math.min(200, Math.round(tw * 10) / 10));
    if (tw === old) return;
    const namew = $('#names').offsetWidth;
    const ax = anchorX == null ? ws.clientWidth / 2 : anchorX;
    const tickAt = (ws.scrollLeft + ax - namew) / old;
    ui.tickWidth = tw;
    store.doc.view.tickWidth = tw;
    render();
    ws.scrollLeft = Math.max(0, tickAt * tw - ax + namew);
  }

  /** Target signals for range edits: the selection, or the hovered row/tick. */
  function rangeTargets() {
    if (ui.selection) return { ids: ui.selection.signals, from: ui.selection.from, to: ui.selection.to };
    const h = ui.hover;
    if (h && h.row && h.row.type === 'signal' && h.tick != null) return { ids: [h.row.signal.id], from: h.tick, to: h.tick + 1, hover: true };
    return null;
  }

  // ---------------- actions ----------------
  const actions = {
    async new() {
      if (store.doc.signals.length) {
        const ok = await TP.toast.confirm('Start a new document? The current one can be restored with Undo.', 'New document');
        if (!ok) return;
      }
      TP.project.forgetHandle();
      const d = M.createDocument();
      store.load(d, 'New document');
    },
    async open() {
      const f = await TP.project.pickFile();
      if (f) openText(f.text, f.name);
    },
    async save(opts) {
      try {
        const r = await TP.project.save(store.doc, opts);
        if (r) { toast(T.saved + ': ' + r.name); TP.project.autosaveWrite(store.doc); }
      } catch (e) { toast(e.message, { type: 'error' }); }
    },
    saveAs() { return actions.save({ saveAs: true }); },
    addSignal() { TP.dialogs.addSignal(); },
    addClock() { TP.dialogs.addClock(); },
    toolGap() { setTool(ui.tool === 'gap' ? 'paint' : 'gap'); },
    toolPaint() { setTool('paint'); },
    toolSelect() { setTool('select'); },
    toolMeasure() { setTool(ui.tool === 'measure' ? 'paint' : 'measure'); },
    undo() { store.undo(); },
    redo() { store.redo(); },
    zoomIn() { zoomTo(ui.tickWidth * 1.25); },
    zoomOut() { zoomTo(ui.tickWidth / 1.25); },
    zoomFit() {
      const ws = $('#workspace');
      const doc = store.doc;
      const avail = ws.clientWidth - $('#names').offsetWidth - 24 - doc.gaps.length * (doc.view.gapWidth || 16);
      zoomTo(avail / doc.time.ticks);
    },
    import() { TP.dialogs.importDialog(); },
    export() { TP.dialogs.exportDialog(); },
    theme() { store.setView({ theme: store.doc.view.theme === 'dark' ? 'light' : 'dark' }); },
    textBigger() { setTextScale(stepIn(TEXT_STEPS, store.doc.view.fontScale || 1, 1)); },
    textSmaller() { setTextScale(stepIn(TEXT_STEPS, store.doc.view.fontScale || 1, -1)); },
    uiBigger() { setUiScale(stepIn(UI_STEPS, uiScale(), 1)); },
    uiSmaller() { setUiScale(stepIn(UI_STEPS, uiScale(), -1)); },
    help() { TP.dialogs.help(); },
    duplicate() {
      const ids = ui.selectedSignals.length ? ui.selectedSignals : (ui.hover && ui.hover.row && ui.hover.row.signal ? [ui.hover.row.signal.id] : []);
      if (!ids.length) return;
      const r = store.apply('Duplicate signal', (d) => ids.map((id) => M.duplicateSignal(d, id).id));
      if (r.ok) ui.selectedSignals = r.result;
    },
    moveUp() { moveSel(-1); },
    moveDown() { moveSel(1); },
    deleteSelection() {
      if (ui.selectedPoint) {
        const p = ui.selectedPoint;
        store.apply('Delete point', (d) => { const s = M.findSignal(d, p.signal); if (M.isGenerated(s)) throw new Error('Detach the generator to edit points'); s.values.splice(p.index, 1); });
        ui.selectedPoint = null;
        return;
      }
      if (ui.selectedAnn) { const id = ui.selectedAnn; store.apply('Delete annotation', (d) => deleteAnnotation(d, id)); ui.selectedAnn = null; return; }
      if (ui.selectedGap) { const id = ui.selectedGap; store.apply('Delete gap', (d) => { d.gaps = d.gaps.filter((g) => g.id !== id); }); ui.selectedGap = null; return; }
      if (ui.selection) {
        const s = ui.selection;
        store.apply('Delete values', (d) => {
          for (const id of s.signals) {
            const sig = M.findSignal(d, id);
            if (!editable(sig, true)) continue;
            if (sig.kind === 'analog') sig.values = sig.values.filter((p) => p[0] < s.from || p[0] >= s.to);
            else M.clearRange(sig, s.from, s.to, d.time.ticks);
          }
        });
        return;
      }
      if (ui.selectedSignals.length) {
        const ids = ui.selectedSignals.slice();
        store.apply('Delete signal' + (ids.length > 1 ? 's' : ''), (d) => M.deleteSignals(d, ids));
        ui.selectedSignals = [];
        toast('Deleted ' + ids.length + ' signal(s)', { actions: [{ label: 'Undo', fn: () => store.undo() }] });
      }
    },
    copy() {
      const s = ui.selection;
      if (!s) { toast(T.noSelection); return; }
      ui.clipboard = M.copyRect(store.doc, s.signals, s.from, s.to);
      setHint('Copied ' + (s.to - s.from) + ' ticks × ' + s.signals.length + ' signal(s)');
    },
    cut() {
      if (!ui.selection) { toast(T.noSelection); return; }
      actions.copy();
      const s = ui.selection;
      store.apply('Cut', (d) => { for (const id of s.signals) { const sig = M.findSignal(d, id); if (editable(sig, true) && sig.kind !== 'analog') M.clearRange(sig, s.from, s.to, d.time.ticks); } });
    },
    paste() {
      const clip = ui.clipboard;
      if (!clip) { toast('Clipboard is empty'); return; }
      const h = ui.hover;
      let at, firstId;
      if (h && h.row && h.row.type === 'signal' && h.tick != null) { at = h.tick; firstId = h.row.signal.id; }
      else if (ui.selection) { at = ui.selection.from; firstId = ui.selection.signals[0]; }
      else { toast('Hover where to paste'); return; }
      const lay = app.layout;
      const rows = lay.rows.filter((r) => r.type === 'signal');
      const k = rows.findIndex((r) => r.signal.id === firstId);
      const ids = rows.slice(k, k + clip.rows.length).map((r) => r.signal.id);
      const r = store.apply('Paste', (d) => M.pasteRect(d, ids, at, clip));
      if (r.ok) ui.selection = { signals: ids, from: at, to: Math.min(store.doc.time.ticks, at + clip.width) };
    },
    invert() {
      const t = rangeTargets();
      if (!t) return;
      store.apply('Invert', (d) => { for (const id of t.ids) { const s = M.findSignal(d, id); if (editable(s, true)) M.invertRange(s, t.from, t.to, d.time.ticks); } });
    },
    shift(dir) {
      const s = ui.selection;
      if (!s) { toast(T.noSelection); return; }
      const r = store.apply('Shift range', (d) => {
        let moved = false;
        for (const id of s.signals) { const sig = M.findSignal(d, id); if (editable(sig, true) && M.isDigital(sig)) moved = M.shiftRange(sig, s.from, s.to, dir, d.time.ticks) || moved; }
        return moved;
      });
      if (r.ok) { s.from += dir; s.to += dir; }
    },
    insertTicks() {
      const t = rangeTargets();
      const at = t ? t.from : store.doc.time.ticks;
      const n = t && !t.hover ? t.to - t.from : 1;
      store.apply('Insert ticks', (d) => M.insertTicks(d, at, n));
      setHint('Inserted ' + n + ' tick(s) at ' + at);
    },
    deleteTicks() {
      const t = rangeTargets();
      if (!t) { toast(T.noSelection); return; }
      store.apply('Delete ticks', (d) => M.deleteTicks(d, t.from, t.to - t.from));
      ui.selection = null;
    },
    gapAtHover() {
      const h = ui.hover;
      if (!h || h.boundary == null) { setTool('gap'); return; }
      addGapAt(h.boundary);
    },
    setValue(v) {
      const t = rangeTargets();
      if (!t) return;
      store.apply('Set ' + v, (d) => {
        let n = 0;
        for (const id of t.ids) {
          const s = M.findSignal(d, id);
          if (!editable(s, t.hover)) continue;
          if (s.kind === 'bus') { if (v === 'x' || v === 'z') { M.setRange(s, t.from, t.to, v, d.time.ticks); n++; } continue; }
          if (!M.isDigital(s)) continue;
          let from = t.from, to = t.to;
          if (t.hover && !app.altKey) { const r = TP.snap.snapRange(d, s, t.from, t.to - 1); from = r.from; to = r.to; }
          M.setRange(s, from, to, v, d.time.ticks);
          n++;
        }
        return n > 0;
      });
    },
    editBus() {
      const h = ui.hover;
      let id, tick;
      if (ui.selection && ui.selection.signals.length === 1) { id = ui.selection.signals[0]; tick = ui.selection.from; }
      else if (h && h.row && h.row.signal) { id = h.row.signal.id; tick = h.tick; }
      const s = id && M.findSignal(store.doc, id);
      if (s && s.kind === 'bus') TP.canvasInput.openBusEditor(id, tick);
    },
    escape() {
      if (store._base) { store.cancel(); return; }
      if (ui.tool !== 'paint' && ui.tool !== 'select') { setTool('paint'); return; }
      clearSelection();
      render();
    },
    detach(id) {
      store.apply('Detach generator', (d) => M.detach(d, id));
    },
  };

  // ---- text and interface size ----
  const TEXT_STEPS = [0.75, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5];
  const UI_STEPS = [0.9, 1, 1.1, 1.25, 1.4, 1.5];
  const UI_KEY = 'timingpad.uiScale';
  function stepIn(steps, cur, dir) {
    if (dir > 0) return steps.find((x) => x > cur + 1e-9) || steps[steps.length - 1];
    return steps.slice().reverse().find((x) => x < cur - 1e-9) || steps[0];
  }
  /** Diagram text size: saved in the document (view.fontScale), used by exports too. */
  function setTextScale(v) {
    store.setView({ fontScale: v });
    setHint('Diagram text ' + Math.round(v * 100) + '%');
  }
  function uiScale() {
    let v = 1;
    try { v = parseFloat(localStorage.getItem(UI_KEY)) || 1; } catch (e) { /* ignore */ }
    return Math.max(0.75, Math.min(2, v));
  }
  /** Interface size: a local preference (not in the file), applied with CSS zoom on the chrome. */
  function setUiScale(v) {
    try { localStorage.setItem(UI_KEY, String(v)); } catch (e) { /* ignore */ }
    document.documentElement.style.setProperty('--ui-zoom', String(v));
    setHint('Interface size ' + Math.round(v * 100) + '%');
    changed(false);
  }

  function deleteAnnotation(d, id) {
    const a = d.annotations.find((x) => x.id === id);
    d.annotations = d.annotations.filter((x) => x.id !== id);
    if (a && a.type === 'node') d.annotations = d.annotations.filter((x) => x.type !== 'arrow' || (x.from !== a.name && x.to !== a.name));
    if (a && a.type === 'arrow') {
      // drop nodes no longer used by any arrow
      const used = new Set(d.annotations.filter((x) => x.type === 'arrow').flatMap((x) => [x.from, x.to]));
      d.annotations = d.annotations.filter((x) => x.type !== 'node' || used.has(x.name) || !x.auto);
    }
  }

  function moveSel(dir) {
    const ids = ui.selectedSignals.length ? ui.selectedSignals.slice() : [];
    if (!ids.length) return;
    store.apply('Move signal', (d) => {
      const order = dir < 0 ? ids : ids.slice().reverse();
      let ok = false;
      for (const id of order) ok = M.moveSignal(d, id, dir) || ok;
      return ok;
    });
  }

  /** Locked / generated checks with user feedback. */
  function editable(sig, quiet) {
    if (!sig) return false;
    if (sig.props && sig.props.locked) { if (!quiet) toast(T.locked + ': ' + sig.name); return false; }
    if (M.isGenerated(sig)) return false;
    if (sig.kind === 'spacer') return false;
    return true;
  }

  function addGapAt(tick) {
    const r = store.apply('Add gap', (d) => M.addGap(d, tick));
    if (r.ok) { ui.selectedGap = r.result.id; ui.selectedSignals = []; ui.selection = null; }
    return r.ok;
  }

  function moveTo(id, idx) { store.apply('Reorder', (d) => M.moveSignalTo(d, id, idx)); }

  async function run(name, arg) {
    const f = actions[name];
    if (!f) return;
    try { await f(arg); } catch (e) { console.error(e); toast(T.somethingWrong(e.message), { type: 'error' }); }
  }

  // ---------------- startup ----------------
  function init() {
    root.addEventListener('error', (e) => { console.error(e.error || e.message); toast(T.somethingWrong(e.message), { type: 'error' }); });
    root.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast(T.somethingWrong((e.reason && e.reason.message) || String(e.reason)), { type: 'error' }); });
    const saved = TP.project.autosaveRead();
    let restored = false;
    if (saved && saved.doc && !/[?&]fresh\b/.test(location.search)) {
      try {
        const v = TP.schema.validate(saved.doc);
        if (v.ok) { store.doc = M.normalize(saved.doc); restored = true; }
      } catch (e) { /* ignore broken autosave */ }
    }
    if (!store.doc) store.doc = starterDoc();
    ui.tickWidth = store.doc.view.tickWidth || 24;
    document.documentElement.style.setProperty('--ui-zoom', String(uiScale()));
    TP.names.init(); TP.properties.init(); TP.canvasInput.init(); TP.timebar.init(); TP.toolbar.init(); TP.shortcuts.init();
    // drag & drop (AC-8.4)
    root.addEventListener('dragover', (e) => { e.preventDefault(); });
    root.addEventListener('drop', async (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      e.preventDefault();
      const text = await TP.project.readFile(f);
      // CSV / text tables go to the analog CSV import (§8.5); JSON opens directly
      if (/\.(csv|tsv|txt|dat|prn)$/i.test(f.name) || !/^\s*[[{(]|^\s*\/[/*]/.test(text)) TP.dialogs.importDialog({ csv: text, name: f.name });
      else openText(text, f.name);
    });
    $('#workspace').addEventListener('scroll', () => { if (viewRange()) changed(false); }, { passive: true });
    root.addEventListener('beforeunload', () => TP.project.autosaveWrite(store.doc));
    render();
    if (restored) {
      toast(T.restored, { actions: [{ label: T.discard, fn: () => { TP.project.autosaveClear(); store.load(starterDoc(), 'Discard restored work'); } }] });
    }
    const misfit = TP.generators.misfitClocks(store.doc);
    if (misfit.length) toast(T.gridFitClocks(misfit.length), { type: 'warn' });
  }

  const app = {
    store, ui, actions, run, render, renderOverlay, updateStatus, setTool, setHint, editable, addGapAt, moveTo,
    openText, clearSelection, zoomTo, starterDoc, layout: null, stats: null, altKey: false, deleteAnnotation,
    setTextScale, setUiScale, uiScale, TEXT_STEPS, UI_STEPS,
  };
  TP.app = app;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
