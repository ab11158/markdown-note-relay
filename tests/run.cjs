'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
execFileSync(process.execPath, ['scripts/build.cjs'], { cwd: root });
assert.equal(fs.readFileSync(path.join(root, 'main.js'), 'utf8'), main, 'build must reproduce committed main.js');

const NOTE = 'Vault Relay MD 实验.md';
const TRANSFER = 'Vault Relay MD 实验-传输.zip';
const limit = 2 * 1024 * 1024;

async function verify(label, desktop) {
  const notices = [];
  const pickers = [];
  let opened;
  class TFile { constructor(path, value) { Object.assign(this, {path, value}); } }
  class Plugin {
    constructor() { this.commands = new Map(); }
    addCommand(cmd) { this.commands.set(cmd.id, cmd.callback); }
    register(fn) { this.cleanup = fn; }
    registerDomEvent(target, event, fn) { target[event] = fn; }
  }
  const sandbox = {
    module: {exports: {}}, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer,
    setTimeout, clearTimeout, console,
    require(id) { assert.equal(id, 'obsidian'); return {Plugin, TFile, Notice: class { constructor(t) { notices.push(t); } }}; },
    document: {
      createElement(tag) {
        assert.equal(tag, 'input', 'no script injection');
        const input = {click() { this.clicked = true; }, remove() { this.removed = true; }};
        pickers.push(input);
        return input;
      },
      body: {appendChild() {}},
    },
    window: {open(url) { opened = url; }},
  };
  if (desktop) Object.assign(sandbox, {Buffer, setImmediate});
  vm.runInNewContext(main + '\nmodule.exports.testZip = Zip;', sandbox, {filename: 'main.js'});
  const Type = sandbox.module.exports;
  const Zip = Type.testZip;
  function host() {
    const plugin = new Type();
    const files = new Map();
    const writes = [];
    const put = (p, value, op) => { writes.push([op, p]); files.set(p, new TFile(p, value)); };
    plugin.app = {vault: {
      getAbstractFileByPath: p => files.get(p),
      read: async f => { assert.equal(typeof f.value, 'string'); return f.value; },
      readBinary: async f => { assert(f.value instanceof Uint8Array); return f.value.slice().buffer; },
      create: async (p, text) => put(p, text, 'create'),
      modify: async (f, text) => { writes.push(['modify', f.path]); f.value = text; },
      createBinary: async (p, raw) => put(p, new Uint8Array(raw).slice(), 'createBinary'),
      modifyBinary: async (f, raw) => { writes.push(['modifyBinary', f.path]); f.value = new Uint8Array(raw).slice(); },
    }};
    plugin.onload();
    return {plugin, files, writes, picker: pickers.at(-1)};
  }
  const sender = host(), receiver = host();
  sender.files.set(NOTE, new TFile(NOTE, '第一版，由 A 创建\n'));
  await sender.plugin.exportArchive();
  const first = sender.files.get(TRANSFER).value.slice();
  assert.deepEqual(Object.keys((await Zip.loadAsync(first)).files), [NOTE]);
  await sender.plugin.exportArchive();
  assert.deepEqual(sender.writes, [['createBinary', TRANSFER]], 'unchanged export must not rewrite');
  const picked = (bytes, name = 'download.zip') => ({name, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)});
  await receiver.plugin.importArchive(picked(first));
  assert.equal(receiver.files.get(NOTE).value, '第一版，由 A 创建\n');
  sender.files.get(NOTE).value = '\uFEFF第二版，保留 BOM 与换行\r\n\r\n';
  await sender.plugin.exportArchive();
  const second = sender.files.get(TRANSFER).value.slice();
  await receiver.plugin.importArchive(picked(second, '重命名下载 (1).zip'));
  assert.equal(receiver.files.get(NOTE).value, sender.files.get(NOTE).value);
  await receiver.plugin.importArchive(picked(second));
  assert.deepEqual(receiver.writes, [['create', NOTE], ['modify', NOTE]], 'same content must skip, changed content must overwrite same note');
  assert.deepEqual(sender.writes, [['createBinary', TRANSFER], ['modifyBinary', TRANSFER]]);

  async function make(entries) {
    const archive = new Zip();
    for (const [name, contents] of Object.entries(entries)) archive.file(name, contents, {createFolders: false});
    return archive.generateAsync({type:'uint8array', compression:'DEFLATE'});
  }
  const before = receiver.files.get(NOTE).value;
  for (const unsafe of [
    {[NOTE]: 'unexpected extra', 'main.js': 'script'},
    {[NOTE]: 'unexpected extra', 'manifest.json': '{}'},
    {'.obsidian/plugins/markdown-note-relay/main.js': 'script'},
    {[`../${NOTE}`]: 'traversal'},
    {'notes/Other.md': 'not the fixed note'},
    {[NOTE]: new Uint8Array([0xff, 0xff])},
    {[NOTE]: 'a'.repeat(limit + 1)},
  ]) await assert.rejects(receiver.plugin.importArchive(picked(await make(unsafe))));
  await assert.rejects(receiver.plugin.importArchive(picked(first, 'notes.md')));
  await assert.rejects(receiver.plugin.importArchive({name:'huge.zip', size:4 * 1024 * 1024 + 1, arrayBuffer() { throw Error('must not read'); }}), /4 MiB/);
  await assert.rejects(receiver.plugin.importArchive(picked(new Uint8Array([1,2,3]))));
  assert.equal(receiver.files.get(NOTE).value, before, 'failed imports must preserve current note');
  assert.equal(receiver.writes.length, 2);
  sender.files.get(NOTE).value = '';
  await sender.plugin.exportArchive();
  await receiver.plugin.importArchive(picked(sender.files.get(TRANSFER).value));
  assert.equal(receiver.files.get(NOTE).value, '', 'empty notes must round trip');
  sender.files.get(NOTE).value = 'x'.repeat(limit + 1);
  await assert.rejects(sender.plugin.exportArchive(), /2 MiB/);
  receiver.plugin.commands.get('open-baidu-drive')();
  assert.equal(opened, 'https://pan.baidu.com/disk/main');
  receiver.plugin.commands.get('import-markdown-change')();
  assert(receiver.picker.clicked);
  assert.equal(receiver.picker.accept, '.zip');
  receiver.picker.files = [picked(first)];
  receiver.picker.change();
  while (receiver.plugin.busy) await new Promise(resolve => setTimeout(resolve, 1));
  assert.equal(receiver.files.get(NOTE).value, '第一版，由 A 创建\n');
  receiver.plugin.cleanup();
  assert(receiver.picker.removed);
  console.log(`PASS ${label}: ZIP export/import, create/update/same skip, fixed target, unsafe archives, size limits and picker`);
}

(async () => {
  await verify('desktop environment', true);
  await verify('mobile environment without Node globals', false);
  console.log('PASS reproducible main.js build');
})().catch(error => { console.error(error); process.exitCode = 1; });
