// §14 [LATER] i18n prep: user-visible UI strings kept in one place.
(function (root) {
  root.TP = root.TP || {};
  root.TP.T = {
    appName: 'TimingPad',
    restored: 'Restored unsaved work',
    discard: 'Discard',
    saved: 'Saved',
    detachAsk: 'Detach clock to edit by hand?',
    detachYes: 'Detach',
    cancel: 'Cancel',
    locked: 'Signal is locked',
    snapFallback: 'Reference clock has no edges here — snapping to grid',
    noSelection: 'Select a tick range first (Select tool, S)',
    gapHint: 'Click a tick boundary to add a gap (Esc to cancel)',
    markerHint: 'Click to place a marker',
    textHint: 'Click on a signal to place text',
    regionHint: 'Drag to mark a region',
    arrowHint: 'Click the start point on a signal, then the end point',
    measureHint: 'Click two edges to measure Δt',
    paintHint: 'Click/drag to paint bits · double-click a bus to type · drag edges to move',
    selectHint: 'Drag to select ticks × signals · Ctrl+C/X/V · Del · I invert · Shift+←/→ shift',
    cutNotice: (n) => 'Range shortened: ' + n + ' tick(s) cut off (Ctrl+Z to undo)',
    somethingWrong: (m) => 'Something went wrong: ' + m,
    stepChoiceTitle: 'Change time step',
    stepChoiceMsg: 'How should existing waveforms follow the new step?',
    keepTicks: 'Keep ticks (stretch time)',
    keepPhysical: 'Keep physical times (resample)',
    gridFitClocks: (n) => n + ' clock(s) do not fit the time grid (rounded). Use the clock properties to fix the step.',
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
