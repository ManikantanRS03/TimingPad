// Loads the pure modules into globalThis.TP in browser load order (§12.2).
const path = require('path');
const ORDER = [
  'src/core/ns.js', 'src/core/units.js', 'src/core/values.js', 'src/core/expr.js', 'src/core/model.js',
  'src/core/generators.js', 'src/core/snap.js', 'src/core/history.js', 'src/core/schema.js',
  'src/props/registry.js',
  'src/render/svg.js', 'src/render/layout.js', 'src/render/axis.js', 'src/render/wave-digital.js',
  'src/render/wave-analog.js', 'src/render/gaps.js', 'src/render/annotations.js', 'src/render/renderer.js',
  'src/io/relaxed-json.js', 'src/io/wavedrom-export.js', 'src/io/wavedrom-import.js', 'src/io/vcd-export.js', 'src/io/csv-import.js',
  'src/io/project.js',
];
const ROOT = path.join(__dirname, '..');
for (const f of ORDER) require(path.join(ROOT, f));
module.exports = globalThis.TP;
module.exports.ROOT = ROOT;
module.exports.ORDER = ORDER;
module.exports.readJSON = (rel) => JSON.parse(require('fs').readFileSync(path.join(ROOT, rel), 'utf8'));
