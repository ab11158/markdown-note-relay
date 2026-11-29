'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const hash = value => createHash('sha256').update(value).digest('hex');
const plain = value => JSON.parse(JSON.stringify(value));

module.exports = async ({Type,host,picked,NOTE,SYNC,BASIC,originalInventory,ownSettings,first,signedIdentity}) => {
  const outer = Type.testOriginalEnvelope, content = Type.testOriginalContent, Zip = Type.testZip;
  const original = outer.acceptedManifest(first,BASIC.groupId);
  const manifest = plain(original.m);
  const innerRaw = original.files.get('content/notes.zip');
  const inner = await content.read(innerRaw,BASIC.groupId);
  assert.equal(inner.manifest.originDeviceId,signedIdentity.deviceId);
  assert.deepEqual(Object.keys(inner.zip.files),['vaultrelay-content.json','files/0001.bin']);
  const firstText = new TextDecoder().decode(first);
  for(const name of ['signPrivate','wrapPrivate']) {
    assert(!firstText.includes(name));assert(!firstText.includes(signedIdentity[name]));
  }

  async function packet({path=NOTE,text='new original-writer body',changeInner,changeDoc,extra={},omit=[],payload,changeOuter,rawInner}={}) {
    const bytes = new TextEncoder().encode(text), sha = hash(bytes);
    const doc = {...originalInventory(path,text,{...BASIC,deviceId:signedIdentity.deviceId}),
      deviceIdentity:{id:signedIdentity.publicId,name:'Original content sender'}};
    if(changeDoc) changeDoc(doc);
    const meta = {...plain(inner.manifest),packId:sha,entries:[{
      ...plain(inner.manifest.entries[0]),path,versionId:sha+':0001',size:bytes.byteLength,sha256:sha,
    }]};
    if(changeInner) changeInner(meta);
    const zip = new Zip(),options={date:new Date(1980,0,1),createFolders:false};
    for(const [name,value] of Object.entries({'vaultrelay-content.json':JSON.stringify(meta),'files/0001.bin':payload||bytes,...extra})) {
      if(!omit.includes(name)) zip.file(name,value,options);
    }
    const packed = rawInner || await zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
    const docBytes=encode(doc),m=plain(manifest);
    delete m.deviceSignature;
    m.files=[{path:'content/notes.zip',bytes:packed.byteLength,sha256:hash(packed)}];
    m.syncInventory.bytes=docBytes.byteLength;m.syncInventory.sha256=hash(docBytes);
    if(changeOuter) changeOuter(m);
    await outer.signEnvelope({data:{v73Identity:signedIdentity}},m);
    return outer.zipEncode([{name:'vaultrelay-package.json',data:encode(m)},
      {name:'content/notes.zip',data:packed},{name:SYNC,data:docBytes}]);
  }

  // Preserve evidence of the unchanged original reader's empty-entry defect.
  const emptyOuter=outer.acceptedManifest(await packet({text:''}),BASIC.groupId);
  await assert.rejects(content.read(emptyOuter.files.get('content/notes.zip'),BASIC.groupId),/ZIP 文件大小与 manifest 不一致/);

  // Actual import calls the unchanged reader and writer, including replacements.
  const calls={read:0,create:0,modify:0},saved={};
  for(const method of Object.keys(calls)){
    saved[method]=content[method];
    content[method]=async(...args)=>{calls[method]++;return saved[method](...args);};
  }
  try{
    const receiver=await host({value:structuredClone(ownSettings),saves:[]});
    await receiver.plugin.importArchive(picked(first));
    await receiver.plugin.importArchive(picked(await packet()));
    const writes=plain(receiver.writes);
    await receiver.plugin.importArchive(picked(await packet()));
    assert.equal(receiver.files.get(NOTE).value,'new original-writer body');
    assert.equal(calls.create,1);assert.equal(calls.modify,1);assert.equal(calls.read,3);
    assert.deepEqual(receiver.writes,writes,'identical inner content must skip the original writer');
    for(const key of Object.keys(ownSettings)) assert.deepEqual(receiver.store.value[key],ownSettings[key]);
    const before=JSON.stringify(receiver.store.value),saves=receiver.store.saves.length;
    for(const mutation of [
      {changeInner:m=>{m.format='other';}},
      {changeInner:m=>{m.vaultGroupId='vg-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';}},
      {changeInner:m=>{m.originDeviceId=BASIC.deviceId;}},
      {changeInner:m=>{m.originSeq=0;}},
      {changeInner:m=>{m.packId='bad';}},
      {changeInner:m=>{m.entries[0].versionId='bad';}},
      {changeInner:m=>{m.entries[0].parentVersionId=m.entries[0].versionId;}},
      {changeInner:m=>{m.entries[0].payload='main.js';}},
      {changeInner:m=>{m.entries[0].size++;}},
      {changeInner:m=>{m.entries[0].sha256='0'.repeat(64);}},
      {changeInner:m=>{m.entries[0].path='../escape.md';}},
      {changeInner:m=>{m.entries[0].path='.obsidian/plugins/x/main.js';}},
      {changeInner:m=>{m.entries.push({...m.entries[0]});}},
      {changeInner:m=>{Object.assign(m.entries[0],{op:'delete',size:0,sha256:null,payload:null});},omit:['files/0001.bin']},
      {payload:new TextEncoder().encode('wrong bytes')},
      {omit:['files/0001.bin']},
      {omit:['vaultrelay-content.json']},
      {omit:['vaultrelay-content.json'],extra:{'manifest.json':'{}'}},
      {extra:{'main.js':'must not write'}},
      {extra:{'manifest.json':'{}'}},
      {path:'main.js'},
      {path:'.obsidian/plugins/markdown-note-relay/main.md'},
      {path:'constructor/note.md'},
      {changeDoc:d=>{d.deviceId=BASIC.deviceId;}},
      {changeDoc:d=>{d.files[0].path='wrong.md';}},
      {changeOuter:m=>{m.files[0].sha256='0'.repeat(64);}},
      {text:'x'.repeat(2*1024*1024+1)},
      {extra:{'extra-one.md':'x','extra-two.md':'y'}},
    ]){
      await assert.rejects(receiver.plugin.importArchive(picked(await packet(mutation))));
      assert.deepEqual(receiver.writes,writes,'invalid inner packs must not write');
      assert.equal(JSON.stringify(receiver.store.value),before);
      assert.equal(receiver.store.saves.length,saves);
    }
  }finally{for(const method of Object.keys(calls))content[method]=saved[method];}

  const nested=await host();
  await assert.rejects(nested.plugin.importArchive(picked(await packet({path:'课程/笔记.md'}))),/Parent folder/);
  assert.deepEqual(nested.writes,[],'existing experiment parent-folder requirement must remain');
  nested.files.set('课程',{path:'课程',children:[]});
  await nested.plugin.importArchive(picked(await packet({path:'课程/笔记.md',text:'\uFEFF字节与\r\n换行'})));
  assert.equal(nested.files.get('课程/笔记.md').value,'\uFEFF字节与\r\n换行');
  const beforeProtected=JSON.stringify(nested.store.value),beforeWrites=plain(nested.writes);
  nested.plugin.app.vault.configDir='设置';nested.files.set('设置',{path:'设置',children:[]});
  await assert.rejects(nested.plugin.importArchive(picked(await packet({path:'设置/笔记.md'}))),/配置目录/);
  assert.equal(JSON.stringify(nested.store.value),beforeProtected);assert.deepEqual(nested.writes,beforeWrites);

  const invalidUtf8=new Uint8Array([255,254]),invalidSha=hash(invalidUtf8);
  const invalidReader=await host();
  await assert.rejects(invalidReader.plugin.importArchive(picked(await packet({payload:invalidUtf8,
    changeInner:m=>{m.entries[0].size=2;m.entries[0].sha256=invalidSha;},
    changeDoc:d=>{d.files[0].size=2;d.files[0].sha256=invalidSha;d.totalBytes=2;
      d.contentFingerprint=hash(JSON.stringify(d.files.map(f=>[f.path,f.size,f.sha256])));},
  }))));
  assert.deepEqual(invalidReader.writes,[]);assert.equal(invalidReader.store.value,null);

  // Configuration may change during an awaited existence check; the original writer rechecks it.
  const moved=await host();moved.files.set('Later',{path:'Later',children:[]});
  const movedVault=moved.plugin.app.vault,exists=movedVault.adapter.exists;
  movedVault.adapter.exists=async p=>{if(p==='Later/note.md')movedVault.configDir='Later';return exists(p);};
  await assert.rejects(moved.plugin.importArchive(picked(await packet({path:'Later/note.md'}))),/配置目录/);
  assert.deepEqual(moved.writes,[]);assert.equal(moved.store.value,null);

  const concurrent=await host(),cv=concurrent.plugin.app.vault;
  cv.adapter.exists=async p=>{if(p===NOTE){concurrent.files.set(NOTE,{path:NOTE,value:'appeared'});return true;}return false;};
  await assert.rejects(concurrent.plugin.importArchive(picked(first)),/目标刚刚出现/);
  assert.deepEqual(concurrent.writes,[]);assert.equal(concurrent.store.value,null);

  const failed=await host();
  failed.plugin.app.vault.create=async()=>{throw Error('simulated vault write failure');};
  await assert.rejects(failed.plugin.importArchive(picked(first)),/simulated vault write failure/);
  assert.equal(failed.store.value,null);assert.deepEqual(failed.writes,[]);

  const unindexed=await host(),uv=unindexed.plugin.app.vault,put=uv.create;
  uv.create=async(p,t)=>{await put(p,t);unindexed.files.delete(p);};
  await assert.rejects(unindexed.plugin.importArchive(picked(first)),/文件列表尚未更新/);
  assert.equal(unindexed.store.value,null,'failed indexing must not save successful sync metadata');

  const corrupt=await host(),corruptVault=corrupt.plugin.app.vault,create=corruptVault.create;
  corruptVault.create=async(p,t)=>create(p,t+'unexpected');
  await assert.rejects(corrupt.plugin.importArchive(picked(first)),/写入后 SHA-256/);
  assert.equal(corrupt.store.value,null);

  // Exercise the exact writer's binary fallbacks and its own configuration guard as isolated units.
  const fallback=await host(),fv=fallback.plugin.app.vault;
  fv.create=undefined;fv.modify=undefined;
  const written=await content.create(fv,'fallback.md',new TextEncoder().encode('binary fallback'));
  await content.modify(fv,written,new TextEncoder().encode('changed fallback'));
  assert.deepEqual(fallback.writes,[['createBinary','fallback.md'],['modifyBinary','fallback.md']]);
  fv.configDir='Config';
  await assert.rejects(content.create(fv,'Config/main.js',new Uint8Array()),/配置目录/);
  await assert.rejects(content.modify(fv,{path:'.obsidian/plugins/x/main.js'},new Uint8Array()),/配置目录/);
};
