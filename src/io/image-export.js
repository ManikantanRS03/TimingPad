// §10 — export runner: SVG (clean, inline styles), PNG/JPG via canvas,
// PDF via vendored jsPDF + svg2pdf.js (print fallback), and the text formats.
// Browser-only (uses DOM, canvas, clipboard).
(function (root) {
  const TP = root.TP || (root.TP = {});

  function svgFor(doc, opts) {
    return TP.renderer.renderExport(doc, {
      theme: opts.theme || 'light', background: opts.background, include: opts.include,
      range: opts.range || undefined, signalIds: opts.signalIds || undefined,
    });
  }

  function svgString(r) { return '<?xml version="1.0" encoding="UTF-8"?>\n' + TP.svg.toString(r.svg, true) + '\n'; }

  /** Draws SVG text into a canvas at a scale; returns a Blob (AC-10.2). */
  function rasterize(text, width, height, scale, mime, fill) {
    return new Promise((resolve, reject) => {
      const blob = new Blob([text], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = Math.round(width * scale);
          c.height = Math.round(height * scale);
          const g = c.getContext('2d');
          if (fill) { g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height); }
          g.drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          c.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas export failed'))), mime, 0.92);
        } catch (e) { reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not render the SVG to an image')); };
      img.src = url;
    });
  }

  async function toClipboard(data, mime) {
    if (!navigator.clipboard) throw new Error('Clipboard is not available in this browser context');
    if (typeof data === 'string') { await navigator.clipboard.writeText(data); return; }
    if (!root.ClipboardItem) throw new Error('Copying images is not supported here; use Download');
    await navigator.clipboard.write([new root.ClipboardItem({ [mime]: data })]);
  }

  /** Builds a vector PDF (jsPDF + svg2pdf.js). Returns the jsPDF document or null if unavailable. */
  async function buildPdf(r, opts) {
    const jsPDF = root.jspdf && root.jspdf.jsPDF;
    if (!jsPDF) return null;
    const pages = { a4: [841.89, 595.28], letter: [792, 612] };
    const page = pages[opts.pdfPage] || [r.width, r.height];
    const pdfDoc = new jsPDF({ orientation: page[0] >= page[1] ? 'landscape' : 'portrait', unit: 'pt', format: page });
    const el = TP.svg.toDOM(r.svg);
    el.style.position = 'fixed'; el.style.left = '-10000px';
    document.body.appendChild(el);
    try {
      const margin = pages[opts.pdfPage] ? 24 : 0;
      const k = Math.min((page[0] - 2 * margin) / r.width, (page[1] - 2 * margin) / r.height, pages[opts.pdfPage] ? Infinity : 1);
      const o = { x: margin, y: margin, width: r.width * k, height: r.height * k };
      if (typeof pdfDoc.svg === 'function') await pdfDoc.svg(el, o);
      else if (root.svg2pdf && root.svg2pdf.svg2pdf) await root.svg2pdf.svg2pdf(el, pdfDoc, o);
      else throw new Error('svg2pdf.js missing');
    } finally { el.remove(); }
    return pdfDoc;
  }

  async function pdf(doc, opts, r, name) {
    const built = await buildPdf(r, opts);
    if (built) { built.save(name); return { method: 'vector' }; }
    // Fallback: print view (§10.2)
    const area = document.createElement('div');
    area.id = 'print-area';
    area.innerHTML = svgString(r).replace(/^<\?xml[^>]*>\s*/, '');
    document.body.appendChild(area);
    document.body.classList.add('print-export');
    const done = () => { document.body.classList.remove('print-export'); area.remove(); root.removeEventListener('afterprint', done); };
    root.addEventListener('afterprint', done);
    TP.toast.toast('PDF library not found: choose “Save as PDF” in the print dialog.', { type: 'warn', timeout: 7000 });
    setTimeout(() => { root.print(); setTimeout(done, 1000); }, 50);
    return { method: 'print' };
  }

  /**
   * Runs an export. mode = 'download' | 'copy'. Returns { name, summary[] }.
   */
  async function run(doc, opts, mode) {
    const P = TP.project;
    const f = opts.format;
    const summary = [];
    let name;
    if (f === 'json') {
      name = P.fileName(doc);
      const text = P.serialize(doc);
      if (mode === 'copy') await toClipboard(text); else P.download(name, text, 'application/json');
      return { name, summary };
    }
    if (f === 'wavedrom') {
      const r = TP.wavedromExport.exportDoc(doc, opts.wavedrom);
      name = P.fileName(doc, '.wavedrom.json');
      if (mode === 'copy') await toClipboard(r.text); else P.download(name, r.text, 'application/json');
      return { name, summary: r.summary };
    }
    if (f === 'vcd') {
      const r = TP.vcdExport.exportDoc(doc);
      name = P.fileName(doc, '.vcd');
      if (mode === 'copy') await toClipboard(r.text); else P.download(name, r.text, 'text/plain');
      return { name, summary: ['Timescale ' + r.timescale].concat(r.summary) };
    }
    const r = svgFor(doc, opts);
    if (r.stats.violations) summary.push(r.stats.violations + ' setup/hold violation mark(s) included.');
    if (f === 'svg') {
      name = P.fileName(doc, '.svg');
      const text = svgString(r);
      if (mode === 'copy') await toClipboard(text); else P.download(name, text, 'image/svg+xml');
      return { name, summary };
    }
    if (f === 'png' || f === 'jpg') {
      const mime = f === 'png' ? 'image/png' : 'image/jpeg';
      const fill = f === 'jpg' ? '#ffffff' : null;
      if (f === 'jpg' && opts.background === 'transparent') summary.push('JPG has no transparency: white background used.');
      const blob = await rasterize(svgString(r), r.width, r.height, opts.scale || 2, mime, fill);
      name = P.fileName(doc, '.' + f);
      if (mode === 'copy') {
        if (f === 'jpg') { // clipboards accept PNG only
          await toClipboard(await rasterize(svgString(r), r.width, r.height, opts.scale || 2, 'image/png', '#ffffff'), 'image/png');
          summary.push('Copied as PNG (clipboards take PNG images).');
        } else await toClipboard(blob, mime);
      } else P.download(name, blob);
      summary.push(Math.round(r.width * (opts.scale || 2)) + ' × ' + Math.round(r.height * (opts.scale || 2)) + ' px');
      return { name, summary };
    }
    if (f === 'pdf') {
      name = P.fileName(doc, '.pdf');
      if (mode === 'copy') throw new Error('PDF cannot be copied; use Download');
      const res = await pdf(doc, opts, r, name);
      if (res.method === 'print') summary.push('Opened the print dialog (vector PDF libraries not present).');
      return { name, summary };
    }
    throw new Error('Unknown format ' + f);
  }

  TP.imageExport = { run, rasterize, svgFor, svgString, buildPdf };
})(typeof globalThis !== 'undefined' ? globalThis : this);
