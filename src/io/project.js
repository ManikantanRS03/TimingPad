// §7.8 — project files: serialize, parse/check/migrate (pure), plus the
// browser side: save (File System Access API or download), open, autosave
// and drag-and-drop (AC-8.1 .. AC-8.4).
(function (root, factory) {
  root.TP = root.TP || {};
  const mod = factory(root.TP);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.TP.project = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (TP) {
  'use strict';

  function isFlat(v) {
    return Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object' || (Array.isArray(x) && x.every((y) => y === null || typeof y !== 'object')));
  }

  /** Diff-friendly JSON (G5): small arrays/objects on one line. */
  function serialize(doc) {
    function pp(v, ind) {
      if (v === null || typeof v !== 'object') return JSON.stringify(v);
      const one = JSON.stringify(v, null, 1).replace(/\n\s*/g, ' ').replace(/\[ /g, '[').replace(/ \]/g, ']').replace(/\{ /g, '{ ');
      if (isFlat(v)) return JSON.stringify(v).replace(/,(?=[[\-"\dtfn])/g, ', ');
      if (!Array.isArray(v) && one.length + ind.length < 110 && Object.values(v).every((x) => x === null || typeof x !== 'object' || isFlat(x))) return one;
      const ni = ind + '  ';
      if (Array.isArray(v)) {
        if (!v.length) return '[]';
        return '[\n' + v.map((x) => ni + pp(x, ni)).join(',\n') + '\n' + ind + ']';
      }
      const keys = Object.keys(v);
      if (!keys.length) return '{}';
      return '{\n' + keys.map((k) => ni + JSON.stringify(k) + ': ' + pp(v[k], ni)).join(',\n') + '\n' + ind + '}';
    }
    return pp(doc, '') + '\n';
  }

  function fileName(doc, ext) {
    const t = (doc.meta && doc.meta.title) || 'timingpad';
    const base = t.replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '_') || 'timingpad';
    return base + (ext || '.timingpad.json');
  }

  /**
   * Parses text as a TimingPad file or WaveDrom JSON (detected by content).
   * Returns { doc, kind, notes[] } or throws with a clear message (AC-8.2).
   */
  function parseAny(text) {
    let obj;
    try { obj = JSON.parse(text); } catch (e) {
      try { obj = TP.relaxedJson.parse(text); } catch (e2) { throw new Error('Not valid JSON: ' + e.message); }
    }
    const kind = TP.schema.detect(obj);
    if (kind === 'wavedrom') {
      const r = TP.wavedromImport.importWaveDrom(obj);
      return { doc: r.doc, kind, notes: r.summary };
    }
    if (kind !== 'timingpad') throw new Error('This is neither a TimingPad file nor WaveDrom JSON');
    const mig = TP.schema.migrate(obj);
    const v = TP.schema.validate(mig.doc);
    if (!v.ok) throw new Error('File has errors:\n' + v.errors.slice(0, 8).join('\n') + (v.errors.length > 8 ? '\n…' : ''));
    const doc = TP.model.normalize(mig.doc);
    return { doc, kind, notes: mig.notes };
  }

  // ---------------- browser side ----------------
  const AUTOSAVE_KEY = 'timingpad.autosave.v1';
  let fileHandle = null;

  function download(name, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  /** Save (AC-8.1). Uses the same file again when the FS Access API is available. */
  async function save(doc, opts) {
    const text = serialize(doc);
    const name = fileName(doc);
    if (window.showSaveFilePicker && !(opts && opts.download)) {
      try {
        if (!fileHandle || (opts && opts.saveAs)) {
          fileHandle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'TimingPad', accept: { 'application/json': ['.json'] } }] });
        }
        const w = await fileHandle.createWritable();
        await w.write(text);
        await w.close();
        return { name: fileHandle.name, method: 'fs' };
      } catch (e) {
        if (e && e.name === 'AbortError') return null;
        fileHandle = null;
      }
    }
    download(name, text, 'application/json');
    return { name, method: 'download' };
  }

  function readFile(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.readAsText(file);
    });
  }

  /** Open dialog. Resolves to { text, name } or null. */
  async function pickFile(accept) {
    if (accept) return pickWithInput(accept);
    if (window.showOpenFilePicker) {
      try {
        const [h] = await window.showOpenFilePicker({ types: [{ description: 'TimingPad / WaveDrom JSON', accept: { 'application/json': ['.json', '.js', '.json5'] } }] });
        const f = await h.getFile();
        const text = await f.text();
        if (/\.timingpad\.json$/i.test(f.name)) fileHandle = h;
        return { text, name: f.name };
      } catch (e) {
        if (e && e.name === 'AbortError') return null;
      }
    }
    return pickWithInput('.json,.js,.json5,application/json');
  }

  function pickWithInput(accept) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = accept;
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        resolve(f ? { text: await readFile(f), name: f.name } : null);
      };
      inp.click();
    });
  }

  function forgetHandle() { fileHandle = null; }

  function autosaveWrite(doc) {
    try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ at: Date.now(), doc })); return true; } catch (e) { return false; }
  }
  function autosaveRead() {
    try { const s = localStorage.getItem(AUTOSAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function autosaveClear() { try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) { /* ignore */ } }

  return { serialize, fileName, parseAny, download, save, pickFile, readFile, forgetHandle, autosaveWrite, autosaveRead, autosaveClear };
});
