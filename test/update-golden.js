// Regenerates golden VCD/SVG files. Run only after checking the output by hand:
//   node test/update-golden.js   (WaveDrom golden is hand-written from §8.2)
const fs = require('fs');
const path = require('path');
const TP = require('./load.js');
const doc = TP.model.normalize(TP.readJSON('examples/handshake.timingpad.json'));
const out = (f, s) => { fs.writeFileSync(path.join(TP.ROOT, 'test/golden', f), s); console.log('wrote', f); };
out('handshake.vcd', TP.vcdExport.exportDoc(doc, { date: '2026-11-29T10:05:00Z' }).text);
out('handshake.svg', TP.renderer.exportSvgString(doc));
