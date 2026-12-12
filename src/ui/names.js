// §6, §7.2 — name column: select, rename, reorder by drag, color, row menu.
(function (root) {
  const TP = root.TP;
  const M = TP.model;
  const { el, $ } = TP.dom;
  let dragId = null;

  function app() { return TP.app; }

  function render() {
    const { store, ui } = app();
    const lay = app().layout;
    const box = $('#names');
    const rows = [];
    const sel = new Set(ui.selectedSignals);
    for (const r of lay.rows) {
      if (r.type === 'group') { rows.push(groupRow(r)); continue; }
      const s = r.signal;
      const activeLow = TP.registry.get(s, 'activeLow');
      const badge = s.gen ? (s.gen.type === 'clock' ? '⟳' : s.gen.type) : (s.kind === 'bus' && !M.parseNameWidth(s.name) ? s.width + 'b' : '');
      const row = el('div', {
        class: 'name-row' + (sel.has(s.id) ? ' selected' : '') + (r.group ? ' ingroup' : ''),
        style: { height: r.h + 'px' }, 'data-id': s.id, draggable: 'true', title: s.name,
      },
      el('span', { class: 'handle', title: 'Drag to reorder (Alt+↑/↓)', 'aria-hidden': 'true' }, '⋮⋮'),
      el('button', { class: 'swatch', style: { background: s.color }, title: 'Color', 'aria-label': 'Color of ' + s.name, onclick: (e) => { e.stopPropagation(); pickColor(s.id, s.color); } }),
      el('span', { class: 'nm' + (activeLow ? ' overline' : '') + (s.kind === 'spacer' ? ' spacer' : '') }, s.name || (s.kind === 'spacer' ? '(spacer)' : '')),
      badge ? el('span', { class: 'badge', title: s.gen ? 'Generated (' + s.gen.type + ')' : 'width' }, badge) : null,
      s.props && s.props.locked ? el('span', { class: 'badge', title: 'Locked' }, '🔒') : null,
      el('button', { class: 'menu', title: 'Menu', 'aria-label': 'Menu for ' + s.name, onclick: (e) => { e.stopPropagation(); menu(e, s.id); } }, '⋮'));
      // rename on the second click (click.detail === 2): the first click re-renders
      // this column, so a native dblclick could target a replaced element
      row.addEventListener('click', (e) => {
        if (e.detail >= 2 && !e.target.closest('button')) {
          const cur = document.querySelector('#names .name-row[data-id="' + s.id + '"]');
          if (cur && !cur.querySelector('input')) rename(cur, s.id);
          return;
        }
        clickRow(e, s.id);
      });
      row.addEventListener('dragstart', (e) => { dragId = s.id; e.dataTransfer.setData('text/plain', s.id); e.dataTransfer.effectAllowed = 'move'; });
      row.addEventListener('dragend', () => { dragId = null; clearDrop(); });
      row.addEventListener('dragover', (e) => {
        if (!dragId) return;
        e.preventDefault();
        e.stopPropagation();
        clearDrop();
        const after = e.offsetY > r.h / 2;
        row.classList.add(after ? 'drop-after' : 'drop-before');
      });
      row.addEventListener('drop', (e) => {
        if (!dragId) return;
        e.preventDefault();
        e.stopPropagation();
        const after = row.classList.contains('drop-after');
        clearDrop();
        const idx = store.doc.signals.findIndex((x) => x.id === s.id) + (after ? 1 : 0);
        const moved = dragId;
        dragId = null;
        if (moved !== s.id) app().moveTo(moved, idx);
      });
      rows.push(row);
    }
    box.replaceChildren(...rows);
  }

  function clearDrop() { document.querySelectorAll('.drop-before,.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after')); }

  function groupRow(r) {
    const g = r.group;
    const row = el('div', { class: 'name-row group', style: { height: r.h + 'px' }, title: 'Group ' + g.name },
      el('button', { class: 'menu', style: { visibility: 'visible' }, 'aria-label': g.collapsed ? 'Expand group' : 'Collapse group', onclick: () => app().store.apply(g.collapsed ? 'Expand group' : 'Collapse group', (d) => { const x = d.groups.find((y) => y.id === g.id); x.collapsed = !x.collapsed; }) }, g.collapsed ? '▸' : '▾'),
      el('span', { class: 'nm' }, g.name));
    row.addEventListener('dblclick', () => {
      const inp = el('input', { type: 'text', value: g.name });
      row.replaceChildren(inp);
      inp.focus(); inp.select();
      const done = (ok) => { if (ok && inp.value.trim()) app().store.apply('Rename group', (d) => { d.groups.find((y) => y.id === g.id).name = inp.value.trim(); }); else render(); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); });
      inp.addEventListener('blur', () => done(true));
    });
    return row;
  }

  function clickRow(e, id) {
    const { ui, store } = app();
    ui.selection = null; ui.selectedGap = null; ui.selectedAnn = null; ui.selectedPoint = null;
    if (e.shiftKey && ui.anchorSignal) {
      const ids = store.doc.signals.map((s) => s.id);
      const a = ids.indexOf(ui.anchorSignal), b = ids.indexOf(id);
      ui.selectedSignals = ids.slice(Math.min(a, b), Math.max(a, b) + 1);
    } else if (e.ctrlKey || e.metaKey) {
      const set = new Set(ui.selectedSignals);
      if (set.has(id)) set.delete(id); else set.add(id);
      ui.selectedSignals = [...set];
      ui.anchorSignal = id;
    } else {
      ui.selectedSignals = [id];
      ui.anchorSignal = id;
    }
    app().render();
  }

  function rename(row, id) {
    const s = M.findSignal(app().store.doc, id);
    const nm = row.querySelector('.nm');
    const inp = el('input', { type: 'text', value: s.name, 'aria-label': 'Signal name' });
    nm.replaceWith(inp);
    row.draggable = false;
    inp.focus();
    inp.select();
    let finished = false;
    const done = (ok) => {
      if (finished) return;
      finished = true;
      if (ok && inp.value !== s.name) {
        app().store.apply('Rename signal', (d) => {
          const x = M.findSignal(d, id);
          x.name = inp.value;
          const pw = M.parseNameWidth(inp.value); // AC-2.2
          if (pw && x.kind === 'bus' && pw.width >= 2) x.width = pw.width;
        });
      } else app().render();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  }

  function pickColor(id, current) {
    const inp = el('input', { type: 'color', value: current || '#2a6fdb', style: { position: 'fixed', left: '-100px' } });
    document.body.appendChild(inp);
    inp.addEventListener('change', () => {
      const ids = app().ui.selectedSignals.includes(id) ? app().ui.selectedSignals : [id];
      app().store.apply('Color', (d) => ids.forEach((x) => { M.findSignal(d, x).color = inp.value; }));
      inp.remove();
    });
    inp.addEventListener('blur', () => setTimeout(() => inp.remove(), 500));
    inp.click();
  }

  function closeMenus() { document.querySelectorAll('.popup-menu').forEach((m) => m.remove()); }

  function popup(x, y, items) {
    closeMenus();
    const m = el('div', { class: 'popup-menu', role: 'menu' });
    for (const it of items) {
      if (it === '-') { m.appendChild(el('hr')); continue; }
      m.appendChild(el('button', { role: 'menuitem', disabled: it.disabled, onclick: () => { closeMenus(); it.fn(); } }, it.label));
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom')) || 1;
    m.style.left = (Math.min(x, innerWidth - r.width - 6) / z) + 'px';
    m.style.top = (Math.min(y, innerHeight - r.height - 6) / z) + 'px';
    setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { closeMenus(); document.removeEventListener('mousedown', off); } }), 0);
    const first = m.querySelector('button');
    if (first) first.focus();
    m.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });
    return m;
  }

  function menu(e, id) {
    const { store, ui } = app();
    const s = M.findSignal(store.doc, id);
    ui.selectedSignals = [id];
    app().render();
    const groups = store.doc.groups;
    const items = [
      { label: 'Duplicate  (Ctrl+D)', fn: () => app().run('duplicate') },
      { label: 'Delete  (Del)', fn: () => app().run('deleteSelection') },
      { label: 'Detach generator', disabled: !M.isGenerated(s), fn: () => app().actions.detach(id) },
      '-',
      { label: 'Move up  (Alt+↑)', fn: () => app().run('moveUp') },
      { label: 'Move down  (Alt+↓)', fn: () => app().run('moveDown') },
      '-',
      { label: 'Move to new group…', fn: () => newGroup(id) },
    ];
    for (const g of groups) items.push({ label: '  → ' + g.name, disabled: s.group === g.id, fn: () => store.apply('Move to group', (d) => M.setGroup(d, id, g.id)) });
    if (s.group) items.push({ label: 'Remove from group', fn: () => store.apply('Remove from group', (d) => { M.setGroup(d, id, null); }) });
    items.push('-', { label: 'Properties', fn: () => { const p = $('#props'); p.classList.remove('collapsed'); const f = $('#props-body input'); if (f) f.focus(); } });
    const r = e.currentTarget.getBoundingClientRect();
    popup(r.right, r.top, items);
  }

  function newGroup(id) {
    const { store } = app();
    store.apply('New group', (d) => {
      const g = { id: M.nextId(d, 'grp'), name: 'group' + (d.groups.length + 1), collapsed: false, color: null };
      d.groups.push(g);
      M.setGroup(d, id, g.id);
    });
  }

  function init() {
    $('#names').addEventListener('click', (e) => {
      if (e.target === $('#names')) { app().ui.selectedSignals = []; app().render(); }
    });
  }

  TP.names = { init, render, popup, closeMenus };
})(typeof globalThis !== 'undefined' ? globalThis : this);
