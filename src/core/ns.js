// §12.2 — creates the global TP namespace and a module helper.
// Every pure module uses the same UMD-style wrapper so it runs both as a
// classic <script> (file://) and under Node's require() for tests.
(function (root) {
  root.TP = root.TP || {};
  root.TP.VERSION = '1.0.0';
  /** define(name, factory): registers TP[name] = factory(TP). */
  root.TP.define = function (name, factory) {
    root.TP[name] = factory(root.TP);
    return root.TP[name];
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
