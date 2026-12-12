#!/usr/bin/env node
// §3.1 / OQ-6 — optional single-file build: inlines all CSS and JS from
// index.html into dist/timingpad.html. No dependencies. The app does not
// need this build to run.
//   node tools/bundle.mjs [--no-vendor]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const noVendor = process.argv.includes('--no-vendor');
let html = readFileSync(join(root, 'index.html'), 'utf8');
let inlined = 0;
const skipped = [];

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
  inlined++;
  return '<style>\n' + readFileSync(join(root, href), 'utf8') + '</style>';
});

html = html.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
  const file = join(root, src);
  if ((noVendor && src.startsWith('vendor/')) || !existsSync(file)) { skipped.push(src); return ''; }
  inlined++;
  const code = readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script');
  return '<script>/* ' + src + ' */\n' + code + '\n</script>';
});

mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', 'timingpad.html');
writeFileSync(out, html);
console.log('wrote dist/timingpad.html (' + Math.round(html.length / 1024) + ' KiB, ' + inlined + ' files inlined' + (skipped.length ? ', skipped: ' + skipped.join(', ') : '') + ')');
