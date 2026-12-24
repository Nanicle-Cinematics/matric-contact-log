const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the page and the offline worker are on the same version', () => {
  const version = /const VERSION = '(\d+)'/.exec(read('sw.js'))[1];
  const used = [...read('index.html').matchAll(/(app\.css|core\.js|app\.js)\?v=(\d+)"/g)];
  assert.deepEqual(used.map(m => m[1]), ['app.css', 'core.js', 'app.js']);
  used.forEach(m => assert.equal(m[2], version));
});

test('every file saved for offline use exists', () => {
  const files = /const FILES = \[(.*?)\]/s.exec(read('sw.js'))[1].match(/'([^']+)'/g).map(f => f.slice(1, -1));
  files.filter(f => f !== './').forEach(f => assert.ok(fs.existsSync(path.join(__dirname, '..', f)), f));
});
