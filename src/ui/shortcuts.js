// §7.10 — keyboard shortcuts. Off while a text field has focus.
(function (root) {
  const TP = root.TP;
  const app = () => TP.app;

  function typing(e) {
    const t = e.target;
    if (!t || !t.tagName) return false;
    const tag = t.tagName.toLowerCase();
    if (tag === 'textarea' || tag === 'select' || t.isContentEditable) return true;
    if (tag === 'input') return !['checkbox', 'radio', 'button', 'color'].includes((t.type || '').toLowerCase());
    return false;
  }

  function onKey(e) {
    app().altKey = e.altKey;
    if (typing(e) || document.querySelector('dialog[open]')) return;
    const k = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    const run = (name, arg) => { e.preventDefault(); app().run(name, arg); };
    if (ctrl) {
      const lk = k.toLowerCase();
      if (lk === 'z' && e.shiftKey) return run('redo');
      if (lk === 'z') return run('undo');
      if (lk === 'y') return run('redo');
      if (lk === 'c') return run('copy');
      if (lk === 'x') return run('cut');
      if (lk === 'v') return run('paste');
      if (lk === 'd') return run('duplicate');
      if (lk === 's') return run(e.shiftKey ? 'saveAs' : 'save');
      if (lk === 'o') return run('open');
      if (lk === 'e') return run('export');
      if (lk === 'i' && e.shiftKey) return run('deleteTicks');
      if (lk === 'i') return run('insertTicks');
      if (k === '=' || k === '+') return run('zoomIn');
      if (k === '-') return run('zoomOut');
      return;
    }
    // physical keys: Alt+= types "≠" on macOS
    if (e.altKey && (e.code === 'Equal' || e.code === 'NumpadAdd' || k === '=' || k === '+')) return run('textBigger');
    if (e.altKey && (e.code === 'Minus' || e.code === 'NumpadSubtract' || k === '-' || k === '_')) return run('textSmaller');
    if (e.altKey && k === 'ArrowUp') return run('moveUp');
    if (e.altKey && k === 'ArrowDown') return run('moveDown');
    if (e.shiftKey && k === 'ArrowRight') return run('shift', 1);
    if (e.shiftKey && k === 'ArrowLeft') return run('shift', -1);
    if (e.altKey) return;
    switch (k) {
      case '0': case '1': return run('setValue', k);
      case 'x': case 'X': return run('setValue', 'x');
      case 'z': case 'Z': return run('setValue', 'z');
      case 'h': return run('setValue', 'h');
      case 'l': return run('setValue', 'l');
      case 'u': return run('setValue', 'u');
      case 'd': return run('setValue', 'd');
      case 'Enter': return run('editBus');
      case 'p': case 'P': return run('toolPaint');
      case 's': case 'S': return run('toolSelect');
      case 'm': case 'M': return run('toolMeasure');
      case 'g': case 'G': return run('gapAtHover');
      case 'c': case 'C': return run('addClock');
      case 'n': case 'N': return run('addSignal');
      case 'i': case 'I': return run('invert');
      case 'Delete': case 'Backspace': return run('deleteSelection');
      case '+': case '=': return run('zoomIn');
      case '-': case '_': return run('zoomOut');
      case '?': return run('help');
      case 'Escape': return run('escape');
      default:
    }
  }

  function init() {
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', (e) => { app().altKey = e.altKey; });
  }

  TP.shortcuts = { init, onKey };
})(typeof globalThis !== 'undefined' ? globalThis : this);
