'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const plain = value => JSON.parse(JSON.stringify(value));
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const hash = value => createHash('sha256').update(value).digest('hex');

module.exports = async ({Type, host, make, picked, NOTE, TRANSFER, SYNC, BASIC,
  originalInventory, ownSettings, sender, first, signedIdentity}) => {
  const api = Type.testOriginalEnvelope;
  const PACKAGE = 'vaultrelay-package.json';
  const original = api.acceptedManifest(first,BASIC.groupId);
  const baseManifest = plain(original.m);
  const baseDoc = JSON.parse(new TextDecoder().decode(original.files.get(SYNC)));
  const originalBody = original.files.get('content/' + NOTE);
  const context = {data:{v73Identity:signedIdentity}};
  const parsed = await api.inspectInventory(original.m,original.files);
  assert.equal(parsed.identity.card.deviceId,signedIdentity.deviceId);
  assert.equal(parsed.identity.id,signedIdentity.publicId);
  assert.equal(parsed.shared.deviceId,signedIdentity.deviceId);
  assert.equal(parsed.sequence,1);
  assert.equal(parsed.previous,null);
  const rawText = new TextDecoder().decode(first);
  for (const key of ['signPrivate','wrapPrivate']) {
    assert(!rawText.includes(signedIdentity[key]),'ZIP must not contain private key material');
    assert(!rawText.includes(key),'ZIP must not include private key fields');
  }
  const identity = await api.readIdentity(signedIdentity.publicId,BASIC.groupId);
  assert.equal(identity.card.deviceId,signedIdentity.deviceId);
  assert.equal(identity.keys.wrap.algorithm.modulusLength,2048);
  await assert.rejects(api.signEnvelope({data:{v73Identity:{...signedIdentity,deviceId:'vr-aaaaaaaaaaaaaaaa'}}},plain(baseManifest)),/身份不一致/);
  await assert.rejects(api.readIdentity('VR1.invalid.invalid',BASIC.groupId));
  await assert.rejects(api.readIdentity(signedIdentity.publicId+'.extra',BASIC.groupId));
  assert.equal(await api.verifyEnvelope({nativeSenderDeviceId:BASIC.deviceId,transportDeviceId:BASIC.deviceId}),null,
    'original legacy unsigned branch remains testable but is not accepted by the signed experiment');
  await assert.rejects(api.verifyEnvelope(baseManifest),/缺少有效的设备身份/);
  await assert.rejects(api.inspectInventory({...baseManifest,syncInventory:undefined},original.files),/设备身份/);

  async function rebuild({changeManifest,changeDoc,changeBody,resign=false,extra=[],omit=[]}={}) {
    const m=plain(baseManifest),doc=plain(baseDoc);
    if(changeDoc) await changeDoc(doc);
    const docBytes=encode(doc);
    m.syncInventory.bytes=docBytes.byteLength;m.syncInventory.sha256=hash(docBytes);
    const bytes=changeBody ? changeBody(originalBody.slice()) : originalBody.slice();
    if(changeManifest) await changeManifest(m);
    if(resign){delete m.deviceSignature;await api.signEnvelope(context,m);}
    const rows=[{name:PACKAGE,data:encode(m)},{name:'content/'+NOTE,data:bytes},{name:SYNC,data:docBytes},...extra];
    return api.zipEncode(rows.filter(row=>!omit.includes(row.name)));
  }

  const unchanged = await host({value:structuredClone(ownSettings),saves:[]});
  await unchanged.plugin.importArchive(picked(first));
  const savedBefore = JSON.stringify(unchanged.store.value);
  const writesBefore = plain(unchanged.writes),savesBefore=unchanged.store.saves.length;
  for (const mutation of [
    {changeManifest:m=>{delete m.deviceSignature;}},
    {changeManifest:m=>{m.deviceSignature='AAAA';}},
    {changeManifest:m=>{const bytes=Buffer.from(m.deviceSignature,'base64');bytes[0]^=1;m.deviceSignature=bytes.toString('base64');}},
    {changeManifest:m=>{m.bundleId='br-modified-package-id';}},
    {changeManifest:m=>{m.groupId='vg-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';}},
    {changeManifest:m=>{m.transportDeviceId=BASIC.deviceId;}},
    {changeManifest:m=>{m.format='other';}},
    {changeManifest:m=>{m.schema=2;}},
    {changeManifest:m=>{m.files=[];}},
    {changeManifest:m=>{m.files[0].path='info/unexpected.md';}},
    {changeManifest:m=>{m.files[0].path='ack/old.json';}},
    {changeManifest:m=>{m.files[0].bytes++;}},
    {changeManifest:m=>{m.files[0].sha256='0'.repeat(64);}},
    {changeManifest:m=>{m.privateNotes=true;},resign:true},
    {changeManifest:m=>{m.syncInventory.path='other.json';},resign:true},
    {changeManifest:m=>{m.syncInventory.bytes++;},resign:true},
    {changeManifest:m=>{m.syncInventory.sha256='0'.repeat(64);},resign:true},
    {changeManifest:m=>{m.syncInventory.sequence=0;},resign:true},
    {changeManifest:m=>{m.syncInventory.sequence=2;},resign:true},
    {changeManifest:m=>{m.syncInventory.previous={id:m.bundleId,name:'VR-test.zip',sha256:null};},resign:true},
    {changeManifest:m=>{m.createdAt='not a date';},resign:true},
    {changeBody:bytes=>{bytes[0]^=1;return bytes;}},
    {changeDoc:doc=>{doc.deviceIdentity.name='Impersonator';}},
    {changeDoc:doc=>{doc.deviceIdentity.name='bad\nname';},resign:true},
    {changeDoc:doc=>{delete doc.deviceIdentity;},resign:true},
    {changeDoc:doc=>{doc.deviceIdentity.id='VR1.invalid.invalid';},resign:true},
    {changeDoc:doc=>{doc.deviceId=BASIC.deviceId;},resign:true},
    {changeDoc:doc=>{doc.groupId='vg-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';},resign:true},
    {changeDoc:doc=>{doc.syncPackages=[{name:'not-zip',sha256:'0'.repeat(64),status:'received'}];},resign:true},
    {changeDoc:doc=>{doc.files[0].sourceBundle={id:'bad'};},resign:true},
    {changeDoc:doc=>{doc.receipts=[{sourceBundle:{id:'bad'},state:'processed'}];},resign:true},
    {extra:[{name:'main.js',data:new TextEncoder().encode('must not write')}]},
    {extra:[{name:'manifest.json',data:encode({})}]},
    {omit:[SYNC]},
  ]) {
    await assert.rejects(unchanged.plugin.importArchive(picked(await rebuild(mutation))));
    assert.deepEqual(unchanged.writes,writesBefore,'invalid envelopes must not write notes or configuration');
    assert.equal(JSON.stringify(unchanged.store.value),savedBefore);
    assert.equal(unchanged.store.saves.length,savesBefore,'invalid signatures must not register peers');
  }
  // The real parser rejects alternate public IDs even if the original key signs the changed document.
  const otherIdentity=await api.createIdentity();
  await assert.rejects(unchanged.plugin.importArchive(picked(await rebuild({
    changeDoc:doc=>{doc.deviceIdentity.id=otherIdentity.publicId;},resign:true,
  }))),/设备签名不匹配/);

  // The original ZIP codec rejects byte corruption, ambiguous names and unsupported compression.
  const corrupt=first.slice();
  const byteOffset=30+new DataView(corrupt.buffer,corrupt.byteOffset).getUint16(26,true);
  corrupt[byteOffset]^=1;
  assert.throws(()=>api.zipDecode(corrupt),/CRC/);
  assert.throws(()=>api.zipEncode([{name:'../escape.md',data:new Uint8Array()}]),/文件名不安全/);
  assert.throws(()=>api.acceptedManifest(first,'vg-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),/GroupID/);
  await assert.rejects(unchanged.plugin.importArchive(picked(await make({
    [PACKAGE]:JSON.stringify(baseManifest),['content/'+NOTE]:originalBody,[SYNC]:JSON.stringify(baseDoc),
  },false))),/条目类型/);
  const duplicate=plain(baseManifest);
  duplicate.files=[{path:'content/A.md'},{path:'content/a.md'}];
  const duplicateRaw=api.zipEncode([{name:PACKAGE,data:encode(duplicate)},
    {name:'content/A.md',data:new Uint8Array()}, {name:'content/a.md',data:new Uint8Array()},
    {name:SYNC,data:encode(baseDoc)}]);
  assert.throws(()=>api.acceptedManifest(duplicateRaw,BASIC.groupId),/大小写冲突/);

  // A valid signed fixture can choose an allowed nested MD destination; configured directories remain protected.
  async function signedNote(path,text) {
    const noteBytes=new TextEncoder().encode(text);
    const doc={...originalInventory(path,text,{...BASIC,deviceId:signedIdentity.deviceId}),
      deviceIdentity:{id:signedIdentity.publicId,name:'Signed test sender'},sharedBasic:{...baseDoc.sharedBasic}};
    const docBytes=encode(doc),m=plain(baseManifest);
    delete m.deviceSignature;
    m.files=[{path:'content/'+path,bytes:noteBytes.byteLength,sha256:hash(noteBytes)}];
    m.syncInventory.bytes=docBytes.byteLength;m.syncInventory.sha256=hash(docBytes);
    await api.signEnvelope(context,m);
    return api.zipEncode([{name:PACKAGE,data:encode(m)},{name:'content/'+path,data:noteBytes},{name:SYNC,data:docBytes}]);
  }
  const dynamic=await host();
  dynamic.files.set('课程',{path:'课程'});
  await dynamic.plugin.importArchive(picked(await signedNote('课程/签名.md','signed body')));
  assert.equal(dynamic.files.get('课程/签名.md').value,'signed body');
  assert.equal(dynamic.store.value.sharedInfoExperiment.v71Devices[JSON.stringify([BASIC.groupId,'vr-1111111111111111'])][0].name,'Signed test sender');
  dynamic.plugin.app.vault.configDir='Settings';
  dynamic.files.set('Settings',{path:'Settings'});
  const dynamicBefore=JSON.stringify(dynamic.store.value);
  await assert.rejects(dynamic.plugin.importArchive(picked(await signedNote('Settings/note.md','blocked'))),/配置目录/);
  assert.equal(JSON.stringify(dynamic.store.value),dynamicBefore);
  assert.deepEqual(dynamic.writes,[['create','课程/签名.md']]);

  // The generated signing identity survives reload; unchanged exports reuse verified archives.
  sender.plugin.cleanup();
  const reloaded=await host(sender.store,sender.files);
  const savedKey=JSON.stringify(sender.store.value.signedIdentityExperiment);
  await reloaded.plugin.exportArchive();
  assert.deepEqual(reloaded.writes,[]);
  assert.equal(JSON.stringify(sender.store.value.signedIdentityExperiment),savedKey);
  assert.equal(sender.store.saves.length,1);
  const local=await host({value:structuredClone(ownSettings),saves:[]});
  local.files.set(NOTE,new (sender.files.get(NOTE).constructor)(NOTE,'fresh signed export'));
  local.store.failSave=true;
  await assert.rejects(local.plugin.exportArchive(),/simulated settings write failure/);
  assert.equal(local.plugin.data.signedIdentityExperiment,undefined);
  assert.equal(local.files.has(TRANSFER),false,'failed key persistence must not publish a ZIP');
  assert.deepEqual(local.writes,[]);
  local.store.failSave=false;
  const identities=await Promise.all([local.plugin.signedExperimentIdentity(),local.plugin.signedExperimentIdentity()]);
  assert.equal(identities[0].deviceId,identities[1].deviceId,'concurrent initialization shares one persisted identity');
  assert.equal(local.store.saves.length,1);
  for(const key of Object.keys(ownSettings)) assert.deepEqual(local.store.value[key],ownSettings[key]);
  await local.plugin.exportArchive();
  assert.equal(local.files.has(TRANSFER),true);
  assert.equal(local.store.saves.length,1);
  const mismatched=await host({value:{signedIdentityExperiment:{...signedIdentity,deviceId:BASIC.deviceId}},saves:[]});
  mismatched.files.set(NOTE,new (sender.files.get(NOTE).constructor)(NOTE,'unchanged'));
  await assert.rejects(mismatched.plugin.exportArchive(),/身份不一致/);
  assert.deepEqual(mismatched.writes,[]);
};
