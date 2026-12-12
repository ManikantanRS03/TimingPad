// §5.6, §7.5 — edge finding and snap logic (pure).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.snap = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  /** Ticks of the matching edges of a bit signal's values. */
  function findEdges(values, kind) { return TP.generators.edgeTicks(values, kind); }

  /** Nearest edge to tick; ties go to the earlier edge (§16 #10). null if none. */
  function nearest(tick, edges) {
    if (!edges.length) return null;
    let lo = 0, hi = edges.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (edges[m] < tick) lo = m + 1; else hi = m; }
    const a = edges[lo];
    const b = lo > 0 ? edges[lo - 1] : null;
    if (b != null && tick - b <= Math.abs(a - tick)) return b;
    return a;
  }

  /** First edge strictly after tick, or null. */
  function nextEdge(tick, edges) {
    for (const e of edges) if (e > tick) return e;
    return null;
  }

  /** The reference clock for a signal: props.snapRef or the first clock (§5.6). */
  function refSignal(doc, sig) {
    const id = sig.props && sig.props.snapRef;
    let ref = id ? TP.model.findSignal(doc, id) : null;
    if (!ref) ref = doc.signals.find((s) => s.id !== sig.id && s.kind === 'clock') || null;
    return ref && ref.id !== sig.id ? ref : null;
  }

  function edgesFor(doc, sig, mode) {
    const ref = refSignal(doc, sig);
    if (!ref) return [];
    return findEdges(TP.model.valuesOf(ref, doc), mode);
  }

  /**
   * Snaps an edit tick for a signal (AC-5.2, AC-5.3).
   * Returns { tick, edges, mode, fallback } — fallback=true when edge mode
   * was requested but no edges exist (grid snapping is used).
   */
  function snapTick(doc, sig, tick, opts) {
    const mode = (sig.props && sig.props.snap) || 'grid';
    const t = Math.max(0, Math.min(doc.time.ticks - 1, Math.round(tick)));
    if ((opts && opts.disable) || mode === 'grid' || mode === 'none') return { tick: t, edges: null, mode, fallback: false };
    const edges = edgesFor(doc, sig, mode);
    if (!edges.length) return { tick: t, edges: null, mode, fallback: true };
    return { tick: nearest(tick, edges), edges, mode, fallback: false };
  }

  /**
   * Converts a painted tick range [a, b] (inclusive) into a snapped
   * half-open range [from, to) for the signal's snap mode.
   */
  function snapRange(doc, sig, a, b, opts) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const s = snapTick(doc, sig, lo, opts);
    if (!s.edges) return { from: lo, to: hi + 1, fallback: s.fallback };
    const from = s.tick;
    let to = nearest(hi + 1, s.edges);
    if (to == null || to <= from) to = nextEdge(from, s.edges);
    if (to == null) to = doc.time.ticks;
    return { from, to, fallback: false };
  }

  return { findEdges, nearest, nextEdge, refSignal, edgesFor, snapTick, snapRange };
});
