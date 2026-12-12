// §11 — DOM helper, toasts (auto-hide after 4 s) and promise-based dialogs.
// Never uses alert()/confirm().
(function (root) {
  const TP = root.TP;

  /** el('div', {class:'x', onclick: fn}, child, ...) */
  function el(tag, attrs) {
    const e = document.createElement(tag);
    for (const k of Object.keys(attrs || {})) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (let i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach((x) => add(e, x)); return; }
    e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  const $ = (sel, root2) => (root2 || document).querySelector(sel);

  function toast(msg, opts) {
    opts = opts || {};
    const box = $('#toasts');
    const t = el('div', { class: 'toast ' + (opts.type || 'info'), role: 'status' }, el('span', { class: 'msg' }, msg));
    for (const a of opts.actions || []) {
      t.appendChild(el('button', { class: 'link', onclick: () => { a.fn(); t.remove(); } }, a.label));
    }
    t.appendChild(el('button', { class: 'x', title: 'Close', 'aria-label': 'Close', onclick: () => t.remove() }, '×'));
    box.appendChild(t);
    const ms = opts.timeout == null ? (opts.actions && opts.actions.length ? 10000 : 4000) : opts.timeout;
    if (ms) setTimeout(() => t.remove(), ms);
    while (box.children.length > 5) box.firstChild.remove();
    return t;
  }

  /** Shows a modal <dialog>. Resolves to the clicked option's value (null on Esc). */
  function choose(title, message, options) {
    return new Promise((resolve) => {
      const dlg = el('dialog', { class: 'small' });
      const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
      dlg.appendChild(el('h3', {}, title));
      if (message) dlg.appendChild(el('p', { class: 'pre' }, message));
      const row = el('div', { class: 'buttons' });
      options.forEach((o, i) => row.appendChild(el('button', { class: i === 0 ? 'primary' : '', onclick: () => done(o.value) }, o.label)));
      dlg.appendChild(row);
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
      document.body.appendChild(dlg);
      dlg.showModal();
      row.firstChild && row.firstChild.focus();
    });
  }

  function confirmBox(message, okLabel, cancelLabel) {
    return choose(TP.T.appName, message, [{ label: okLabel || 'OK', value: true }, { label: cancelLabel || TP.T.cancel, value: false }]).then((v) => v === true);
  }

  TP.dom = { el, $, add };
  TP.toast = { toast, choose, confirm: confirmBox };
})(typeof globalThis !== 'undefined' ? globalThis : this);
