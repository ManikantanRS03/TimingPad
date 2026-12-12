// §6 — toolbar: every action has a labeled button (accessibility).
(function (root) {
  const TP = root.TP;
  const { $ } = TP.dom;
  const app = () => TP.app;

  function init() {
    for (const b of document.querySelectorAll('#toolbar [data-action]')) {
      b.addEventListener('click', () => app().run(b.getAttribute('data-action')));
    }
    $('#annotate-tool').addEventListener('change', (e) => {
      const v = e.target.value;
      app().setTool(v || 'paint');
      e.target.blur();
    });
  }

  function refresh() {
    const ui = app().ui;
    for (const b of document.querySelectorAll('#toolbar [data-tool]')) b.setAttribute('aria-pressed', b.getAttribute('data-tool') === ui.tool ? 'true' : 'false');
    const h = app().store.history;
    $('#toolbar [data-action=undo]').disabled = !h.canUndo();
    $('#toolbar [data-action=redo]').disabled = !h.canRedo();
  }

  TP.toolbar = { init, refresh };
})(typeof globalThis !== 'undefined' ? globalThis : this);
