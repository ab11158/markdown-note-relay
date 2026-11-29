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
execFileSync(process.execPath, ['scripts/check-original.cjs'], {cwd:root, stdio:'inherit'});

const NOTE = 'Vault Relay MD 实验.md';
const TRANSFER = 'Vault Relay MD 实验-传输.zip';
const SYNC = 'sync-inventory.json';
const BASIC = {
  groupId:'vg-0123456789abcdef0123456789abcdef',
  deviceId:'vr-0123456789abcdef',
  deviceShortName:'Win1',
  groupShortName:'Grp1',
};
const limit = 2 * 1024 * 1024;
const SHARED_FIXTURE = 'markdown-note-relay-fixed-identity-v1';
const SHARED_BASIC = {...BASIC, groupName:'公共资料实验群组',
  downloadPath:'/_pcs_.workspace/MarkdownNoteRelay/Test',
  uploadDirectory:{space:'main', path:'/MarkdownNoteRelay/Transfer'}, managed:true};
const RECEIVER_ID = 'vr-1111111111111111';
const SHARED_STATE = {
  groupId:BASIC.groupId, deviceId:RECEIVER_ID,
  v71Devices:{[JSON.stringify([BASIC.groupId,RECEIVER_ID])]:[
    {id:BASIC.deviceId, publicId:'markdown-note-relay-fixed-public-id', name:'固定测试发送设备', nameSource:'automatic'},
  ]},
  vr713GroupOwner:BASIC.deviceId,
  downloadDirectoryTarget:{groupId:BASIC.groupId,space:'synchronization',path:SHARED_BASIC.downloadPath},
  groupName:SHARED_BASIC.groupName, groupShortName:BASIC.groupShortName,
  cloudDirectoryTarget:{groupId:BASIC.groupId,...SHARED_BASIC.uploadDirectory,fromPackage:true},
};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function originalInventory(notePath, text, basic = BASIC) {
  const files = [{path:notePath, size:Buffer.byteLength(text), sha256:digest(text), mtimeMs:null, versionId:null, knownOp:null}];
  return {
    format:'vaultrelay.vault-inventory.v1', schema:1, ...basic,
    createdAt:'1980-01-01T00:00:00.000Z', vaultName:'Markdown Note Relay experiment',
    fileCount:1, totalBytes:Buffer.byteLength(text),
    contentFingerprint:digest(JSON.stringify(files.map(f => [f.path, f.size, f.sha256]))), files, errors:[],
  };
}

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
    module: {exports: {}}, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, crypto: webcrypto, URL, URLSearchParams,
    setTimeout, clearTimeout, console, btoa, atob,
    require(id) { assert.equal(id, 'obsidian'); return {Plugin, TFile, Platform:{isDesktopApp:desktop}, Notice: class { constructor(t) { notices.push(t); } }}; },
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
  vm.runInNewContext(main + '\nmodule.exports.testZip = Zip; module.exports.testOriginalReader = OriginalSyncReader; module.exports.testOriginalShared = OriginalSharedInfo; module.exports.testOriginalEnvelope = OriginalEnvelope; module.exports.testOriginalContent = OriginalContent;', sandbox, {filename: 'main.js'});
  const Type = sandbox.module.exports;
  const Zip = Type.testZip;
  async function host(store = {value:null, saves:[]}, files = new Map()) {
    const plugin = new Type();
    const writes = [];
    plugin.loadData = async () => {
      store.loads = (store.loads || 0) + 1;
      return structuredClone(store.value);
    };
    plugin.saveData = async data => {
      if (store.failSave) throw Error('simulated settings write failure');
      const saved = JSON.parse(JSON.stringify(data));
      store.saves.push(saved);
      store.value = saved;
    };
    const put = (p, value, op) => { writes.push([op, p]); files.set(p, new TFile(p, value)); };
    plugin.app = {vault: {
      configDir: '.obsidian',
      getAbstractFileByPath: p => files.get(p),
      read: async f => { assert.equal(typeof f.value, 'string'); return f.value; },
      readBinary: async f => (typeof f.value === 'string' ? new TextEncoder().encode(f.value) : f.value.slice()).buffer,
      create: async (p, text) => {
        const parent = p.slice(0, p.lastIndexOf('/'));
        if (p.includes('/') && !files.has(parent)) throw Error('Parent folder does not exist');
        put(p, text, 'create');
      },
      modify: async (f, text) => { writes.push(['modify', f.path]); f.value = text; },
      createBinary: async (p, raw) => put(p, new Uint8Array(raw).slice(), 'createBinary'),
      modifyBinary: async (f, raw) => { writes.push(['modifyBinary', f.path]); f.value = new Uint8Array(raw).slice(); },
      adapter: {
        exists: async p => files.has(p),
        stat: async p => files.has(p) ? {type:files.get(p).children ? 'folder' : 'file'} : null,
      },
      createFolder: async p => { writes.push(['mkdir',p]);files.set(p,{path:p,children:[]}); },
    }};
    await plugin.onload();
    return {plugin, files, writes, store, picker: pickers.at(-1)};
  }
  const sender = await host(), receiver = await host();
  sender.files.set(NOTE, new TFile(NOTE, '第一版，由 A 创建\n'));
  await sender.plugin.exportArchive();
  const first = sender.files.get(TRANSFER).value.slice();
  const firstZip = await Zip.loadAsync(first);
  assert.deepEqual(Object.keys(firstZip.files), ['vaultrelay-package.json', 'content/notes.zip', SYNC]);
  const firstInner = await Type.testOriginalContent.read(await firstZip.file('content/notes.zip').async('uint8array'), BASIC.groupId);
  assert.equal(firstInner.manifest.entries[0].path, NOTE);
  assert.equal(await firstInner.zip.file('files/0001.bin').async('string'), '第一版，由 A 创建\n');
  const signedIdentity = sender.store.value.signedIdentityExperiment;
  assert.match(signedIdentity.deviceId, /^vr-k[a-f0-9]{63}$/);
  const signedBasic = {...BASIC, deviceId:signedIdentity.deviceId};
  const firstInventory = JSON.parse(await firstZip.file(SYNC).async('string'));
  assert.deepEqual(firstInventory, {...originalInventory(NOTE, '第一版，由 A 创建\n', signedBasic),
    deviceIdentity:{id:signedIdentity.publicId,name:'固定测试发送设备'},sharedBasic:{...SHARED_BASIC,deviceId:signedIdentity.deviceId}});
  const signedSharedState = structuredClone(SHARED_STATE);
  signedSharedState.vr713GroupOwner = signedIdentity.deviceId;
  signedSharedState.v71Devices[JSON.stringify([BASIC.groupId,RECEIVER_ID])][0].id = signedIdentity.deviceId;
  signedSharedState.v71Devices[JSON.stringify([BASIC.groupId,RECEIVER_ID])][0].publicId = signedIdentity.publicId;
  await sender.plugin.exportArchive();
  assert.deepEqual(sender.writes, [['createBinary', TRANSFER]], 'unchanged export must not rewrite');
  const picked = (bytes, name = 'download.zip') => ({name, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)});
  await receiver.plugin.importArchive(picked(first));
  assert.equal(receiver.files.get(NOTE).value, '第一版，由 A 创建\n');
  assert.deepEqual(receiver.store.value, {lastImportedSync:{path:NOTE, sha256:digest('第一版，由 A 创建\n'), ...signedBasic}, sharedInfoExperiment:signedSharedState});
  sender.files.get(NOTE).value = '\uFEFF第二版，保留 BOM 与换行\r\n\r\n';
  await sender.plugin.exportArchive();
  const second = sender.files.get(TRANSFER).value.slice();
  await receiver.plugin.importArchive(picked(second, '重命名下载 (1).zip'));
  assert.equal(receiver.files.get(NOTE).value, sender.files.get(NOTE).value);
  await receiver.plugin.importArchive(picked(second));
  assert.deepEqual(receiver.writes, [['create', NOTE], ['modify', NOTE]], 'same content must skip, changed content must overwrite same note');
  assert.deepEqual(sender.writes, [['createBinary', TRANSFER], ['modifyBinary', TRANSFER]]);
  assert.equal(receiver.store.saves.length, 3, 'shared experiment saves once, then unchanged records must skip saving');
  assert.equal(receiver.store.value.lastImportedSync.sha256, digest(sender.files.get(NOTE).value));
  assert.equal(sender.store.saves.length, 1, 'export saves only its isolated signing identity once');
  const beforeSettings = JSON.stringify(receiver.store.value);

  async function make(entries, includeSync = true) {
    const archive = new Zip();
    for (const [name, contents] of Object.entries(entries)) archive.file(name, contents, {createFolders: false});
    const notes = Object.entries(entries).filter(([name]) => /\.md$/i.test(name));
    if (includeSync && notes.length === 1 && !Object.hasOwn(entries, SYNC)) {
      const [name, contents] = notes[0];
      archive.file(SYNC, JSON.stringify({format:'markdown-note-relay-sync', version:1, ...BASIC, files:[{path:name, sha256:digest(contents)}]}), {createFolders:false});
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
  assert.equal(JSON.stringify(receiver.store.value), beforeSettings);
  assert.equal(receiver.store.saves.length, 3);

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
    assert.equal(JSON.stringify(receiver.store.value), beforeSettings, 'invalid inventories must preserve saved settings');
    assert.equal(receiver.store.saves.length, 3);
  }
  assert(!receiver.files.has(SYNC), 'received sync inventory must remain in memory');
  await assert.rejects(receiver.plugin.importArchive(picked(await make({[SYNC]:JSON.stringify(validInventory)}))));

  // 0.3.0's only new behavior: the ZIP member path chooses the note destination.
  const dynamic = await host();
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
  const savedBeforeRejectedPaths = JSON.stringify(dynamic.store.value);
  const saveCountBeforeRejectedPaths = dynamic.store.saves.length;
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
  assert.equal(JSON.stringify(dynamic.store.value), savedBeforeRejectedPaths);
  assert.equal(dynamic.store.saves.length, saveCountBeforeRejectedPaths);
  const previousFormat = await host();
  await previousFormat.plugin.importArchive(picked(await make({'原有单笔记.md':'0.3.0 regression'}, false)));
  assert.equal(previousFormat.files.get('原有单笔记.md').value, '0.3.0 regression');
  assert.deepEqual(previousFormat.writes, [['create', '原有单笔记.md']]);
  assert.equal(previousFormat.store.saves.length, 0, 'a ZIP without sync must keep its previous behavior');

  // 0.5.0: validated ZIP fields persist through the plugin settings API only.
  const persistedStore = {value:{theme:'keep local', other:{enabled:true}}, saves:[]};
  const settingsHost = await host(persistedStore);
  const record = {path:'资料.md', sha256:digest('saved content')};
  const settingsZip = await make({'资料.md':'saved content', [SYNC]:JSON.stringify({
    format:'markdown-note-relay-sync', version:1,
    files:[{...record, settingsPath:'.obsidian/plugins/other/data.json', arbitrary:'ignore'}],
    settings:{theme:'must not replace', arbitrary:'ignore'},
  })});
  await settingsHost.plugin.importArchive(picked(settingsZip));
  assert.deepEqual(persistedStore.value, {theme:'keep local', other:{enabled:true}, lastImportedSync:record});
  assert.deepEqual(settingsHost.writes, [['create', '资料.md']], 'no settings paths are written through vault APIs');
  settingsHost.plugin.cleanup();
  const reloaded = await host(persistedStore, settingsHost.files);
  assert.equal(persistedStore.loads, 2, 'plugin reload must read persisted data');
  assert.equal(reloaded.plugin.data.lastImportedSync.path, record.path);
  assert.equal(reloaded.plugin.data.lastImportedSync.sha256, record.sha256);
  await reloaded.plugin.importArchive(picked(settingsZip));
  assert.equal(persistedStore.saves.length, 1, 'same record after reload must skip another save');
  assert.deepEqual(reloaded.writes, [], 'identical note after reload must not be rewritten');

  const failureStore = {value:{keep:'unchanged'}, saves:[], failSave:true};
  const failure = await host(failureStore);
  await assert.rejects(failure.plugin.importArchive(picked(settingsZip)), /笔记已处理，但同步测试记录未保存/);
  assert.equal(failure.files.get('资料.md').value, 'saved content', 'a settings failure must not undo a processed note');
  assert.deepEqual(failureStore.value, {keep:'unchanged'});
  assert.equal(failure.plugin.data.lastImportedSync, undefined, 'failed save must not publish an in-memory record');
  failureStore.failSave = false;
  await failure.plugin.importArchive(picked(settingsZip));
  assert.deepEqual(failure.writes, [['create', '资料.md']], 'retry must not rewrite identical text');
  assert.deepEqual(failureStore.value, {keep:'unchanged', lastImportedSync:record});
  assert.equal(failureStore.saves.length, 1);

  // 0.6.0: IDs and short names are validated, saved and restored as inert metadata.
  const ownSettings = {
    groupId:'vg-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', deviceId:'vr-bbbbbbbbbbbbbbbb',
    deviceShortName:'Red1', groupShortName:'Loc1', keep:{enabled:true},
  };
  const identityStore = {value:structuredClone(ownSettings), saves:[]};
  const identityHost = await host(identityStore);
  const identityRecord = {path:'身份资料.md', sha256:digest('identity content')};
  const identityInventory = {...BASIC, format:'markdown-note-relay-sync', version:1, files:[identityRecord]};
  const identityZip = inventory => make({'身份资料.md':'identity content', [SYNC]:JSON.stringify(inventory)});
  await identityHost.plugin.importArchive(picked(await identityZip(identityInventory)));
  assert.deepEqual(identityStore.value, {...ownSettings, lastImportedSync:{...identityRecord, ...BASIC}});
  let currentInventory = identityInventory;
  let currentBasic = {...BASIC};
  const metadataChanges = [
    {deviceShortName:'Mob2'}, {groupShortName:'New2'},
    {deviceId:'vr-cccccccccccccccc'}, {groupId:'vg-dddddddddddddddddddddddddddddddd'},
  ];
  for (const change of metadataChanges) {
    currentBasic = {...currentBasic, ...change};
    currentInventory = {...currentInventory, ...change};
    await identityHost.plugin.importArchive(picked(await identityZip(currentInventory)));
    assert.deepEqual(identityStore.value, {...ownSettings, lastImportedSync:{...identityRecord, ...currentBasic}});
  }
  assert.equal(identityStore.saves.length, 5, 'metadata-only changes must persist');
  assert.deepEqual(identityHost.writes, [['create', '身份资料.md']], 'metadata-only changes must not rewrite the note');
  await identityHost.plugin.importArchive(picked(await identityZip(currentInventory)));
  assert.equal(identityStore.saves.length, 5, 'identical metadata must skip repeated save');
  identityHost.plugin.cleanup();
  const identityReloaded = await host(identityStore, identityHost.files);
  assert.deepEqual(JSON.parse(JSON.stringify(identityReloaded.plugin.data)), identityStore.value);
  await identityReloaded.plugin.importArchive(picked(await identityZip(currentInventory)));
  assert.equal(identityStore.saves.length, 5);
  assert.deepEqual(identityReloaded.writes, []);

  // 0.7.0 executes the actual 8.7.5 reader, including its ID/schema/fingerprint checks.
  const originalReader = Type.testOriginalReader;
  const encode = doc => new TextEncoder().encode(JSON.stringify(doc));
  const originalDoc = originalInventory('原版清单.md', 'original reader content');
  assert.deepEqual(JSON.parse(JSON.stringify(await originalReader.parse(encode(originalDoc), BASIC.groupId))), originalDoc);
  await assert.rejects(originalReader.parse(encode(originalDoc), 'vg-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), /GroupID/);
  await assert.rejects(originalReader.parse(new Uint8Array([0xff, 0xff])), /大小/);
  await assert.rejects(originalReader.parse(new Uint8Array(65).fill(0xff)), /UTF-8 JSON/);
  await assert.rejects(originalReader.parse(new Uint8Array(8 * 1024 * 1024 + 1)), /8 MiB/);

  const originalStore = {value:structuredClone(ownSettings), saves:[]};
  const originalHost = await host(originalStore);
  const originalZip = doc => make({'原版清单.md':'original reader content', [SYNC]:JSON.stringify(doc)});
  await originalHost.plugin.importArchive(picked(await originalZip(originalDoc)));
  const originalRecord = {path:'原版清单.md', sha256:digest('original reader content')};
  assert.deepEqual(originalStore.value, {...ownSettings, lastImportedSync:{...originalRecord, ...BASIC}});
  const changedOriginal = {...originalDoc, groupId:'vg-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', deviceId:'vr-ffffffffffffffff'};
  await originalHost.plugin.importArchive(picked(await originalZip(changedOriginal)));
  assert.equal(originalStore.saves.length, 2);
  assert.deepEqual(originalHost.writes, [['create','原版清单.md']], 'original reader metadata-only update must not rewrite note');
  originalHost.plugin.cleanup();
  const originalReloaded = await host(originalStore, originalHost.files);
  await originalReloaded.plugin.importArchive(picked(await originalZip(changedOriginal)));
  assert.deepEqual(originalReloaded.writes, []);
  assert.equal(originalStore.saves.length, 2);
  assert.deepEqual(originalStore.value, {...ownSettings, lastImportedSync:{...originalRecord, ...BASIC, groupId:changedOriginal.groupId, deviceId:changedOriginal.deviceId}});
  const beforeOriginalRejects = JSON.stringify(originalStore.value);
  const badOriginals = [
    {...originalDoc, groupId:'../other'}, {...originalDoc, groupId:null},
    {...originalDoc, deviceId:'vr-short'}, {...originalDoc, deviceId:123},
    {...originalDoc, schema:2}, {...originalDoc, createdAt:'not a date'},
    {...originalDoc, vaultName:88}, {...originalDoc, vaultName:'x'.repeat(141)},
    {...originalDoc, fileCount:2}, {...originalDoc, totalBytes:0},
    {...originalDoc, contentFingerprint:'0'.repeat(64)},
    {...originalDoc, errors:[{path:'../x',reason:'bad'}]},
    {...originalDoc, files:[{...originalDoc.files[0],path:'.obsidian/plugins/x/main.js'}]},
    {...originalDoc, files:[{...originalDoc.files[0],path:'VaultRelay-Transfer/inbox/note.md'}]},
    {...originalDoc, files:[{...originalDoc.files[0],path:'constructor/note.md'}]},
    {...originalDoc, files:[{...originalDoc.files[0],mtimeMs:-1}]},
    {...originalDoc, files:[{...originalDoc.files[0],versionId:99}]},
    {...originalDoc, files:[{...originalDoc.files[0],knownOp:'execute'}]},
    {...originalDoc, files:[{...originalDoc.files[0],sha256:digest('other body')}]},
    {...originalDoc, deviceShortName:'bad name'},
  ];
  const mismatchedPath = originalInventory('另一个路径.md','original reader content');
  const mismatchedBody = originalInventory('原版清单.md','other content');
  const mismatchedSize = structuredClone(originalDoc);
  mismatchedSize.files[0].size++;
  mismatchedSize.totalBytes++;
  mismatchedSize.contentFingerprint = digest(JSON.stringify(mismatchedSize.files.map(f => [f.path,f.size,f.sha256])));
  badOriginals.push(mismatchedPath, mismatchedBody, mismatchedSize);
  for (const invalid of badOriginals) {
    await assert.rejects(originalReloaded.plugin.importArchive(picked(await originalZip(invalid))));
    assert.equal(originalReloaded.files.get('原版清单.md').value, 'original reader content');
    assert.deepEqual(originalReloaded.writes, []);
    assert.equal(JSON.stringify(originalStore.value), beforeOriginalRejects);
    assert.equal(originalStore.saves.length, 2);
  }
  const recordsDoc = paths => {
    const files = paths.map(notePath => ({...originalDoc.files[0], path:notePath}));
    return {...originalDoc, files, fileCount:files.length, totalBytes:files.reduce((n,f)=>n+f.size,0),
      contentFingerprint:digest(JSON.stringify(files.map(f=>[f.path,f.size,f.sha256])))};
  };
  for (const paths of [['a.md','A.md'],['z.md','a.md'],['é.md','e\u0301.md']]) {
    await assert.rejects(originalReader.parse(encode(recordsDoc(paths))), /路径重复、大小写冲突或顺序异常/);
  }
  const ignoredFields = {...changedOriginal, settingsPath:'.obsidian/plugins/x/data.json',
    settings:{groupId:'must not bind'}, deviceIdentity:{trusted:true}, sharedBasic:{managed:true}};
  await originalReloaded.plugin.importArchive(picked(await originalZip(ignoredFields)));
  assert.equal(JSON.stringify(originalStore.value), beforeOriginalRejects, 'extra original-schema fields must not grant trust or replace settings');
  assert.equal(originalStore.saves.length, 2);

  const savedIdentity = JSON.stringify(identityStore.value);
  const invalidBasics = [
    {groupId:'../other'}, {groupId:123}, {groupId:'vg-short'},
    {deviceId:'.obsidian/plugins/x'}, {deviceId:null}, {deviceId:'vr-short'},
    {deviceShortName:'Win1\n'}, {deviceShortName:''}, {deviceShortName:[]},
    {groupShortName:'../../x'}, {groupShortName:88},
  ];
  for (const field of Object.keys(BASIC)) {
    const partial = {...BASIC}; delete partial[field];
    invalidBasics.push(partial);
  }
  for (const bad of invalidBasics) {
    const isPartial = Object.keys(bad).length === 3;
    const invalid = {
      format:'markdown-note-relay-sync', version:1,
      ...(isPartial ? bad : {...BASIC, ...bad}),
      files:[{path:'身份资料.md', sha256:digest('must not be written')}],
    };
    await assert.rejects(identityReloaded.plugin.importArchive(picked(await make({
      '身份资料.md':'must not be written', [SYNC]:JSON.stringify(invalid),
    }))), /测试设备、群组 ID 或简称格式无效/);
    assert.equal(identityReloaded.files.get('身份资料.md').value, 'identity content');
    assert.equal(JSON.stringify(identityStore.value), savedIdentity);
    assert.equal(identityStore.saves.length, 5);
  }
  assert.deepEqual(identityReloaded.writes, []);
  await require('./shared-info.cjs')({Type, host, make, picked, originalInventory, BASIC, ownSettings,
    SHARED_FIXTURE, SHARED_BASIC, SHARED_STATE, RECEIVER_ID});
  // Keep the 0.9.0 direct-MD signed archive as an independent regression fixture.
  const firstDirectManifest = JSON.parse(await firstZip.file('vaultrelay-package.json').async('string'));
  delete firstDirectManifest.deviceSignature;
  const firstDirectBody = new TextEncoder().encode('第一版，由 A 创建\n');
  firstDirectManifest.files = [{path:'content/'+NOTE,bytes:firstDirectBody.byteLength,sha256:digest(firstDirectBody)}];
  await Type.testOriginalEnvelope.signEnvelope({data:{v73Identity:signedIdentity}},firstDirectManifest);
  const firstDirect = Type.testOriginalEnvelope.zipEncode([
    {name:'vaultrelay-package.json',data:encode(firstDirectManifest)},
    {name:'content/'+NOTE,data:firstDirectBody},
    {name:SYNC,data:await firstZip.file(SYNC).async('uint8array')},
  ]);
  await require('./signed-envelope.cjs')({Type, host, make, picked, NOTE, TRANSFER, SYNC, BASIC,
    originalInventory, ownSettings, sender, first:firstDirect, signedIdentity});
  await require('./content-import.cjs')({Type, host, picked, NOTE, TRANSFER, SYNC, BASIC,
    originalInventory, ownSettings, first, signedIdentity});
  sender.files.get(NOTE).value = '';
  await sender.plugin.exportArchive();
  const emptySigned = Type.testOriginalEnvelope.acceptedManifest(sender.files.get(TRANSFER).value,BASIC.groupId);
  assert.equal(emptySigned.m.files[0].path,'content/'+NOTE,'empty notes retain the approved 0.9.0 route');
  assert.equal(emptySigned.files.get('content/'+NOTE).byteLength,0);
  const beforeEmptyRepeat=sender.writes.length;
  await sender.plugin.exportArchive();
  assert.equal(sender.writes.length,beforeEmptyRepeat,'identical empty exports must still skip rewriting');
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
  console.log(`PASS ${label}: original nested content ZIP parser and actual vault writer, signed-envelope and all earlier regressions`);
}

(async () => {
  await verify('desktop environment', true);
  await verify('mobile environment without Node globals', false);
  console.log('PASS reproducible main.js build');
})().catch(error => { console.error(error); process.exitCode = 1; });
