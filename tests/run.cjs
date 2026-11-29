'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { createHash, webcrypto } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
execFileSync(process.execPath, ['scripts/build.cjs'], { cwd: root });
assert.equal(fs.readFileSync(path.join(root, 'main.js'), 'utf8'), main, 'build must reproduce committed main.js');

const NOTE = 'Vault Relay MD 实验.md';
const TRANSFER = 'Vault Relay MD 实验-传输.zip';
const SYNC = 'sync-inventory.json';
const limit = 2 * 1024 * 1024;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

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
    module: {exports: {}}, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, crypto: webcrypto,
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
      configDir: '.obsidian',
      getAbstractFileByPath: p => files.get(p),
      read: async f => { assert.equal(typeof f.value, 'string'); return f.value; },
      readBinary: async f => { assert(f.value instanceof Uint8Array); return f.value.slice().buffer; },
      create: async (p, text) => {
        const parent = p.slice(0, p.lastIndexOf('/'));
        if (p.includes('/') && !files.has(parent)) throw Error('Parent folder does not exist');
        put(p, text, 'create');
      },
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
  const firstZip = await Zip.loadAsync(first);
  assert.deepEqual(Object.keys(firstZip.files), [NOTE, SYNC]);
  const firstInventory = JSON.parse(await firstZip.file(SYNC).async('string'));
  assert.deepEqual(firstInventory, {format:'markdown-note-relay-sync', version:1, files:[{path:NOTE, sha256:digest('第一版，由 A 创建\n')}]});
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

  async function make(entries, includeSync = true) {
    const archive = new Zip();
    for (const [name, contents] of Object.entries(entries)) archive.file(name, contents, {createFolders: false});
    const notes = Object.entries(entries).filter(([name]) => /\.md$/i.test(name));
    if (includeSync && notes.length === 1 && !Object.hasOwn(entries, SYNC)) {
      const [name, contents] = notes[0];
      archive.file(SYNC, JSON.stringify({format:'markdown-note-relay-sync', version:1, files:[{path:name, sha256:digest(contents)}]}), {createFolders:false});
    }
    return archive.generateAsync({type:'uint8array', compression:'DEFLATE'});
  }
  const before = receiver.files.get(NOTE).value;
  for (const unsafe of [
    {[NOTE]: 'unexpected extra', 'main.js': 'script'},
    {[NOTE]: 'unexpected extra', 'manifest.json': '{}'},
    {'.obsidian/plugins/markdown-note-relay/main.js': 'script'},
    {[`../${NOTE}`]: 'traversal'},
    {'Other.txt': 'not Markdown'},
    {'../escape.md': 'traversal'},
    {'/absolute.md': 'absolute'},
    {'C:/absolute.md': 'drive'},
    {'notes\\escape.md': 'backslash'},
    {'notes//escape.md': 'empty component'},
    {'notes/./escape.md': 'dot component'},
    {'notes/../escape.md': 'traversal'},
    {'notes/NUL.md': 'Windows reserved'},
    {'notes /escape.md': 'Windows alias'},
    {'notes/escape.md:stream.md': 'Windows stream'},
    {'.obsidian/plugins/markdown-note-relay/README.md': 'plugin directory'},
    {[NOTE]: new Uint8Array([0xff, 0xff])},
    {[NOTE]: 'a'.repeat(limit + 1)},
  ]) await assert.rejects(receiver.plugin.importArchive(picked(await make(unsafe))));
  await assert.rejects(receiver.plugin.importArchive(picked(first, 'notes.md')));
  await assert.rejects(receiver.plugin.importArchive({name:'huge.zip', size:4 * 1024 * 1024 + 1, arrayBuffer() { throw Error('must not read'); }}), /4 MiB/);
  await assert.rejects(receiver.plugin.importArchive(picked(new Uint8Array([1,2,3]))));
  assert.equal(receiver.files.get(NOTE).value, before, 'failed imports must preserve current note');
  assert.equal(receiver.writes.length, 2);

  const validInventory = {format:'markdown-note-relay-sync', version:1, files:[{path:NOTE, sha256:digest('test')} ]};
  const invalidInventories = [
    '{broken JSON',
    JSON.stringify(null),
    JSON.stringify({...validInventory, format:'other'}),
    JSON.stringify({...validInventory, version:2}),
    JSON.stringify({...validInventory, files:[]}),
    JSON.stringify({...validInventory, files:[...validInventory.files, ...validInventory.files]}),
    JSON.stringify({...validInventory, files:[{path:'other.md', sha256:digest('test')}]}),
    JSON.stringify({...validInventory, files:[{path:'.obsidian/plugins/x/note.md', sha256:digest('test')}]}),
    JSON.stringify({...validInventory, files:[{path:NOTE, sha256:'not a hash'}]}),
    JSON.stringify({...validInventory, files:[{path:NOTE, sha256:'0'.repeat(64)}]}),
    new Uint8Array([0xff, 0xff]),
    ' '.repeat(16 * 1024 + 1),
  ];
  for (const inventory of invalidInventories) {
    await assert.rejects(receiver.plugin.importArchive(picked(await make({[NOTE]:'test', [SYNC]:inventory}))));
    assert.equal(receiver.files.get(NOTE).value, before, 'invalid inventories must preserve existing text');
    assert.equal(receiver.writes.length, 2, 'invalid inventories must not write notes or settings');
  }
  assert(!receiver.files.has(SYNC), 'received sync inventory must remain in memory');
  await assert.rejects(receiver.plugin.importArchive(picked(await make({[SYNC]:JSON.stringify(validInventory)}))));

  // 0.3.0's only new behavior: the ZIP member path chooses the note destination.
  const dynamic = host();
  await dynamic.plugin.importArchive(picked(await make({'欢迎2.md': 'new path'})));
  await dynamic.plugin.importArchive(picked(await make({'欢迎2.md': 'updated path'})));
  await dynamic.plugin.importArchive(picked(await make({'欢迎2.md': 'updated path'})));
  assert.equal(dynamic.files.get('欢迎2.md').value, 'updated path');
  assert.deepEqual(dynamic.writes, [['create', '欢迎2.md'], ['modify', '欢迎2.md']]);
  assert(!dynamic.files.has(NOTE), 'archive path must actually select destination');
  dynamic.files.set('课程', {path: '课程'});
  await dynamic.plugin.importArchive(picked(await make({'课程/笔记.md': 'nested path'})));
  assert.equal(dynamic.files.get('课程/笔记.md').value, 'nested path');
  await assert.rejects(dynamic.plugin.importArchive(picked(await make({'不存在/笔记.md': 'missing parent'}))), /Parent folder/);
  dynamic.files.set('同名文件夹.md', {path: '同名文件夹.md'});
  await assert.rejects(dynamic.plugin.importArchive(picked(await make({'同名文件夹.md': 'blocked'}))), /文件夹/);
  const writeCount = dynamic.writes.length;
  dynamic.plugin.app.vault.configDir = 'Settings';
  dynamic.files.set('Settings', {path: 'Settings'});
  for (const target of ['Settings/README.md', 'settings/plugins/x/note.md', '.OBSIDIAN/README.md']) {
    await assert.rejects(dynamic.plugin.importArchive(picked(await make({[target]: 'blocked'}))));
  }
  // Re-read the current configured directory on every write, including existing files.
  dynamic.plugin.app.vault.configDir = '欢迎2.md';
  await assert.rejects(dynamic.plugin.writeMarkdown('欢迎2.md', 'must preserve'), /配置目录/);
  assert.equal(dynamic.files.get('欢迎2.md').value, 'updated path');
  assert.equal(dynamic.writes.length, writeCount, 'all rejected destinations must leave files unchanged');
  const previousFormat = host();
  await previousFormat.plugin.importArchive(picked(await make({'原有单笔记.md':'0.3.0 regression'}, false)));
  assert.equal(previousFormat.files.get('原有单笔记.md').value, '0.3.0 regression');
  assert.deepEqual(previousFormat.writes, [['create', '原有单笔记.md']]);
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
  console.log(`PASS ${label}: sync inventory export/read/checksum, malformed inventory rejection, previous ZIP behavior, dynamic paths, config protection, size limits and picker`);
}

(async () => {
  await verify('desktop environment', true);
  await verify('mobile environment without Node globals', false);
  console.log('PASS reproducible main.js build');
})().catch(error => { console.error(error); process.exitCode = 1; });
