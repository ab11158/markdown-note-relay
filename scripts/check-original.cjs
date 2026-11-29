'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname, '..');
const origin = JSON.parse(fs.readFileSync(path.join(root, 'ORIGINAL-SYNC-SOURCE.json'), 'utf8'));
const digest = text => createHash('sha256').update(text).digest('hex');
const sourceFile = process.argv[2];
const source = sourceFile && fs.readFileSync(sourceFile, 'utf8').replace(/\r\n/g, '\n');
if (source) assert.equal(digest(source), origin.normalizedSourceSha256, 'original source must match recorded release');
for (const block of origin.blocks) {
  const extracted = fs.readFileSync(path.join(root, block.extractedFile || 'src/original-sync-reader.js'), 'utf8');
  const start = `// BEGIN ORIGINAL ${block.id}\n`;
  const end = `// END ORIGINAL ${block.id}\n`;
  assert.equal(extracted.split(start).length, 2);
  assert.equal(extracted.split(end).length, 2);
  const code = extracted.slice(extracted.indexOf(start) + start.length, extracted.indexOf(end));
  assert.equal(digest(code), block.sha256, `${block.id}: original code changed`);
  if (source) assert.equal(code, source.split('\n').slice(block.startLine - 1, block.endLine).join('\n') + '\n', `${block.id}: differs from original source`);
}
console.log(`PASS original source: ${origin.blocks.length} unchanged excerpts${source ? ' compared with Vault Relay Mix 8.7.5' : ' verified against recorded digests'}`);
