// §7.9 — undo/redo with JSON snapshots (AC-9.1, AC-9.2).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.history = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createHistory(limit) {
    limit = limit || 300;
    const undoStack = []; // { snap, label }
    const redoStack = [];
    return {
      limit,
      /** Records the document state *before* a change. */
      push(doc, label) {
        undoStack.push({ snap: JSON.stringify(doc), label: label || '' });
        if (undoStack.length > limit) undoStack.shift();
        redoStack.length = 0;
      },
      /** Returns the previous document (or null) given the current one. */
      undo(current) {
        const e = undoStack.pop();
        if (!e) return null;
        redoStack.push({ snap: JSON.stringify(current), label: e.label });
        return { doc: JSON.parse(e.snap), label: e.label };
      },
      redo(current) {
        const e = redoStack.pop();
        if (!e) return null;
        undoStack.push({ snap: JSON.stringify(current), label: e.label });
        return { doc: JSON.parse(e.snap), label: e.label };
      },
      canUndo() { return undoStack.length > 0; },
      canRedo() { return redoStack.length > 0; },
      clear() { undoStack.length = 0; redoStack.length = 0; },
      size() { return undoStack.length; },
    };
  }

  return { createHistory };
});
