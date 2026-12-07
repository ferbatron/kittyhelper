const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const library = fs.readFileSync(require.resolve('xlsx/dist/xlsx.full.min.js'), 'utf8');
const worker = fs.readFileSync(path.join(__dirname, 'workbook-worker.js'), 'utf8');
const html =
  '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; connect-src \'none\'"></head><body><script>' +
  library.replace(/<\/script/gi, '<\\/script') +
  '</script><script>' +
  worker +
  '</script></body></html>';
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
fs.writeFileSync(path.join(root, 'assets/workbook-worker.html'), html);
