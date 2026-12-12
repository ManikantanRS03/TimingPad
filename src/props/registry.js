// §5.6 — data-driven per-signal property registry (R6, AC-5.1, AC-5.6).
// To add a property: add one entry to DEFS (or call registry.register()).
// The properties panel, save/load and defaults pick it up automatically.
// Optional hooks: { onEdit(ctx), onRender(ctx), onExport(ctx) } are called by
// the editor / renderer / exporters for properties that need custom logic.
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.registry = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const GROUPS = [
    { id: 'edit', label: 'Edit' },
    { id: 'display', label: 'Display' },
    { id: 'analysis', label: 'Analysis' },
  ];

  const DIGITAL = ['bit', 'bus', 'clock'];
  const ALL = ['bit', 'bus', 'clock', 'analog', 'spacer'];

  const DEFS = [
    { key: 'snap', label: 'Snap', group: 'edit', type: 'enum', options: ['grid', 'posedge', 'negedge', 'bothedges', 'none'], default: 'grid', appliesTo: ['bit', 'bus'],
      help: 'Edit-time snapping. Edge modes snap changes to edges of the reference clock (hold Alt to bypass).' },
    { key: 'snapRef', label: 'Reference clock', group: 'edit', type: 'signal', default: null, appliesTo: ['bit', 'bus'],
      help: 'Clock used for edge snapping and setup/hold. Empty = first clock.' },
    { key: 'delay', label: 'Delay tCO (ticks)', group: 'edit', type: 'number', min: 0, step: 0.1, default: 0, appliesTo: ['bit', 'bus'],
      help: 'Transitions are drawn this many ticks after their stored tick. Applied to VCD times.' },
    { key: 'locked', label: 'Locked', group: 'edit', type: 'bool', default: false, appliesTo: ALL, help: 'Prevents edits.' },

    { key: 'edgeStyle', label: 'Edge style', group: 'display', type: 'enum', options: ['sharp', 'slope'], default: (s) => (s.kind === 'bus' ? 'slope' : 'sharp'), appliesTo: DIGITAL },
    { key: 'edgeArrows', label: 'Edge arrows', group: 'display', type: 'enum', options: ['none', 'posedge', 'negedge', 'both'], default: 'none', appliesTo: ['bit', 'clock'] },
    { key: 'activeLow', label: 'Active low', group: 'display', type: 'bool', default: false, appliesTo: DIGITAL, help: 'Draws a bar over the name.' },
    { key: 'height', label: 'Row height (×)', group: 'display', type: 'number', min: 0.5, max: 8, step: 0.5, default: 1, appliesTo: ALL },
    { key: 'hidden', label: 'Hidden', group: 'display', type: 'bool', default: false, appliesTo: ALL, help: 'Hidden on screen and in exports, kept in the file.' },
    { key: 'showValues', label: 'Show values', group: 'display', type: 'bool', default: true, appliesTo: ['bus'] },
    { key: 'valueFormat', label: 'Value format', group: 'display', type: 'text', default: null, appliesTo: ['bus'], placeholder: '0x{v}  or  D{n}',
      help: '{v} = value, {n} = segment number, {d} = decimal' },

    { key: 'setupHold', label: 'Setup / hold window', group: 'analysis', type: 'object', default: null, appliesTo: ['bit', 'bus'],
      fields: [
        { key: 'setup', label: 'Setup (ticks)', type: 'number', min: 0, step: 0.1, default: 0.5 },
        { key: 'hold', label: 'Hold (ticks)', type: 'number', min: 0, step: 0.1, default: 0.25 },
        { key: 'edges', label: 'Edges', type: 'enum', options: ['posedge', 'negedge'], default: 'posedge' },
      ],
      help: 'Shades setup/hold windows around reference clock edges; transitions inside are outlined in red.' },
    { key: 'glitchMark', label: 'Mark glitches', group: 'analysis', type: 'bool', default: false, appliesTo: ['bit', 'bus'], help: 'Marks one-tick pulses.' },
  ];

  const byKey = new Map(DEFS.map((d) => [d.key, d]));

  function register(def) {
    if (!def || !def.key) throw new Error('Property needs a key');
    if (byKey.has(def.key)) throw new Error('Property "' + def.key + '" exists');
    def.group = def.group || 'display';
    def.appliesTo = def.appliesTo || ALL;
    DEFS.push(def);
    byKey.set(def.key, def);
    return def;
  }

  function def(key) { return byKey.get(key) || null; }

  function defaultOf(d, sig) { return typeof d.default === 'function' ? d.default(sig) : d.default; }

  /** Property value with default applied. */
  function get(sig, key) {
    const d = byKey.get(key);
    const v = sig && sig.props ? sig.props[key] : undefined;
    if (v !== undefined && v !== null) return v;
    return d ? defaultOf(d, sig) : v;
  }

  /** Sets a property; removes it from the JSON when equal to the default. */
  function set(sig, key, value) {
    sig.props = sig.props || {};
    const d = byKey.get(key);
    if (d && JSON.stringify(defaultOf(d, sig)) === JSON.stringify(value)) delete sig.props[key];
    else sig.props[key] = value;
  }

  /** Definitions that apply to a signal kind (for the panel). */
  function forKind(kind) { return DEFS.filter((d) => d.appliesTo.includes(kind)); }

  function all() { return DEFS.slice(); }

  return { GROUPS, register, def, get, set, forKind, all, defaultOf };
});
