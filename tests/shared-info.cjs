'use strict';

const assert = require('node:assert/strict');
const plain = value => JSON.parse(JSON.stringify(value));

module.exports = async ({Type, host, make, picked, originalInventory, BASIC, ownSettings,
  SHARED_FIXTURE, SHARED_BASIC, SHARED_STATE, RECEIVER_ID}) => {
  const api = Type.testOriginalShared;
  const identity = {id:'markdown-note-relay-fixed-public-id', name:'固定测试发送设备',
    card:{groupId:BASIC.groupId,deviceId:BASIC.deviceId}};
  const scope = JSON.stringify([BASIC.groupId,RECEIVER_ID]);
  const doc = {...originalInventory('公共资料.md','shared info content'),
    sharedInfoExperiment:SHARED_FIXTURE, sharedBasic:structuredClone(SHARED_BASIC)};
  const zipped = value => make({'公共资料.md':'shared info content', 'sync-inventory.json':JSON.stringify(value)});
  assert.deepEqual(plain(api.parsePublic(doc,identity)), SHARED_BASIC);
  assert.equal(api.parsePublic(doc,null),null, 'the original identity-result gate remains');
  assert.equal(api.parsePublic({...doc,sharedBasic:{...SHARED_BASIC,deviceId:'vr-aaaaaaaaaaaaaaaa'}},identity),null);
  assert.equal(api.parsePublic({...doc,sharedBasic:{...SHARED_BASIC,groupId:'vg-aaaaaaaaaaaaaaaa'}},identity),null);
  assert.equal(api.parsePublic({...doc,sharedBasic:null},identity),null);
  const sanitized = plain(api.parsePublic({...doc,sharedBasic:{...SHARED_BASIC,
    deviceShortName:'invalid name', groupShortName:88, groupName:'bad\nname',
    downloadPath:'/../bad', uploadDirectory:{space:'main',path:'/../bad'},managed:'yes'}},identity));
  assert.deepEqual(sanitized,{groupId:BASIC.groupId,deviceId:BASIC.deviceId,
    deviceShortName:'',groupName:'',groupShortName:'',managed:false});
  for (const downloadPath of ['https://evil.example/test','/_pcs_.workspace/../bad','/_pcs_.workspace/%2e%2e/bad','/short/path',
    '/_pcs_.workspace/back\\slash','/_pcs_.workspace/'+ 'a'.repeat(900)]) {
    assert.equal(api.parsePublic({...doc,sharedBasic:{...SHARED_BASIC,downloadPath}},identity).downloadPath,undefined);
  }
  for (const uploadDirectory of [{space:'unknown',path:'/x'}, {space:'main',path:'/_pcs_.workspace/x'},
    {space:'main',path:'https://pan.baidu.com/disk/main#/index?path=%2Fx'}, {space:'main',path:'/bad%2fpath'}]) {
    assert.equal(api.parsePublic({...doc,sharedBasic:{...SHARED_BASIC,uploadDirectory}},identity).uploadDirectory,undefined);
  }
  const syncUpload = {space:'synchronization',path:'/_pcs_.workspace/Test'};
  assert.deepEqual(plain(api.parsePublic({...doc,sharedBasic:{...SHARED_BASIC,uploadDirectory:syncUpload}},identity).uploadDirectory),syncUpload);

  const store = {value:structuredClone(ownSettings),saves:[]};
  const h = await host(store);
  await h.plugin.importArchive(picked(await zipped(doc)));
  assert.deepEqual(store.value.sharedInfoExperiment,SHARED_STATE);
  for (const key of Object.keys(ownSettings)) assert.deepEqual(store.value[key],ownSettings[key],`preserve actual local ${key}`);
  assert.deepEqual(h.writes,[['create','公共资料.md']], 'registration never writes received files to a settings/plugin path');
  assert(!Object.hasOwn(store.value.sharedInfoExperiment.v71Devices[scope][0],'trusted'), 'discovery must not grant trust');
  assert.equal(store.saves.length,2, 'existing sync record and new shared experiment have separate saves');
  await h.plugin.importArchive(picked(await zipped(doc)));
  assert.equal(store.saves.length,2);
  h.plugin.cleanup();
  const reloaded = await host(store,h.files);
  await reloaded.plugin.importArchive(picked(await zipped(doc)));
  assert.equal(store.saves.length,2);
  assert.deepEqual(reloaded.writes,[]);
  const changed = {...doc,sharedBasic:{...SHARED_BASIC,groupName:'更新后的实验群组', groupShortName:'New2',
    deviceShortName:'Mob2',downloadPath:'/_pcs_.workspace/Updated',uploadDirectory:{space:'main',path:'/MustNotOverride'}}};
  await reloaded.plugin.importArchive(picked(await zipped(changed)));
  assert.equal(store.saves.length,3,'shared-only changes must save even when lastImportedSync and note are identical');
  assert.equal(store.value.sharedInfoExperiment.groupName,'更新后的实验群组');
  assert.equal(store.value.sharedInfoExperiment.groupShortName,'New2');
  assert.equal(store.value.sharedInfoExperiment.downloadDirectoryTarget.path,'/_pcs_.workspace/Updated');
  assert.equal(store.value.sharedInfoExperiment.cloudDirectoryTarget.path,SHARED_BASIC.uploadDirectory.path,'upload setting fills blanks only');
  assert.equal(store.value.lastImportedSync.deviceShortName,BASIC.deviceShortName,'top-level existing test metadata retains its meaning');
  assert.deepEqual(reloaded.writes,[]);

  const beforeRejected = JSON.stringify(store.value);
  for (const invalid of [
    {...doc,sharedInfoExperiment:'unsupported'}, {...doc,groupId:'vg-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},
    {...doc,deviceId:'vr-aaaaaaaaaaaaaaaa'},
    {format:'markdown-note-relay-sync',version:1,...BASIC,files:[{path:'公共资料.md',sha256:doc.files[0].sha256}],sharedInfoExperiment:SHARED_FIXTURE,sharedBasic:SHARED_BASIC},
  ]) {
    await assert.rejects(reloaded.plugin.importArchive(picked(await zipped(invalid))),/固定测试身份/);
    assert.equal(JSON.stringify(store.value),beforeRejected);
    assert.deepEqual(reloaded.writes,[]);
  }
  for (const sharedBasic of [null,{...SHARED_BASIC,deviceId:'vr-aaaaaaaaaaaaaaaa'}, {...SHARED_BASIC,groupId:'vg-aaaaaaaaaaaaaaaa'}]) {
    const ignored = await host();
    await ignored.plugin.importArchive(picked(await zipped({...doc,sharedBasic})));
    assert.equal(ignored.store.value.sharedInfoExperiment,undefined,'original parser ignores mismatched public records');
    assert.equal(ignored.files.get('公共资料.md').value,'shared info content');
  }
  const oldShared = await host();
  const oldDoc = {...doc}; delete oldDoc.sharedInfoExperiment;
  await oldShared.plugin.importArchive(picked(await zipped(oldDoc)));
  assert.equal(oldShared.store.value.sharedInfoExperiment,undefined,'without the explicit fixture marker, existing imports keep ignoring sharedBasic');
  const badBody = {...doc,files:[{...doc.files[0],sha256:'0'.repeat(64)}]};
  const fingerprint = await Type.testOriginalReader.fingerprint(badBody.files);
  badBody.contentFingerprint = fingerprint;
  await assert.rejects(reloaded.plugin.importArchive(picked(await zipped(badBody))),/校验值不匹配/);
  assert.equal(JSON.stringify(store.value),beforeRejected,'body rejection must precede all shared-state persistence');

  const savedBeforeFailure = JSON.stringify(store.value);
  const existingSave = reloaded.plugin.saveData;
  reloaded.plugin.saveData = async () => {throw Error('existing shared-state save failed');};
  await assert.rejects(reloaded.plugin.importArchive(picked(await zipped(doc))),/公共资料实验记录未保存/);
  assert.equal(JSON.stringify(store.value),savedBeforeFailure);
  assert.equal(JSON.stringify(reloaded.plugin.data),savedBeforeFailure,'failed shared updates preserve previous in-memory state');
  reloaded.plugin.saveData = existingSave;
  await reloaded.plugin.importArchive(picked(await zipped(doc)));
  assert.equal(store.value.sharedInfoExperiment.groupName,SHARED_BASIC.groupName);
  assert.deepEqual(reloaded.writes,[],'retrying shared-state updates must not rewrite unchanged notes');

  // A failure after note/sync persistence keeps that outcome and supports a retry.
  const failed = await host();
  const realSave = failed.plugin.saveData;
  failed.plugin.saveData = async value => {
    if (value.sharedInfoExperiment) throw Error('simulated shared-state save failure');
    return realSave(value);
  };
  await assert.rejects(failed.plugin.importArchive(picked(await zipped(doc))),/笔记已处理，但公共资料实验记录未保存/);
  assert.equal(failed.files.get('公共资料.md').value,'shared info content');
  assert(failed.store.value.lastImportedSync);
  assert.equal(failed.store.value.sharedInfoExperiment,undefined);
  assert.equal(failed.plugin.data.sharedInfoExperiment,undefined);
  failed.plugin.saveData = realSave;
  await failed.plugin.importArchive(picked(await zipped(doc)));
  assert.deepEqual(failed.writes,[['create','公共资料.md']]);
  assert.deepEqual(failed.store.value.sharedInfoExperiment,SHARED_STATE);

  function context(data={groupId:BASIC.groupId}) {
    const saves=[];
    return {data:structuredClone(data),engine:{state:{deviceId:RECEIVER_ID}},saves,
      async persistTransport(){saves.push(plain(this.data));}};
  }
  const p = context();
  await api.discover(p,identity,'');
  assert.deepEqual(plain(p.data.v71Devices[scope]),SHARED_STATE.v71Devices[scope]);
  assert.equal(p.saves.length,1);
  await api.discover(p,identity,identity.name);
  assert.equal(p.saves.length,1,'unchanged discovered device skips persistence without a save callback');
  const renamed = {...identity,name:'新的固定测试名'};
  await api.discover(p,renamed,identity.name);
  assert.equal(p.data.v71Devices[scope][0].name,renamed.name);
  const manual=p.data.v71Devices[scope][0]; manual.name='本机手工名称';manual.nameSource='manual';
  await api.discover(p,identity,renamed.name);
  assert.equal(p.data.v71Devices[scope][0].name,'本机手工名称');
  const skipped=context();
  await api.discover(skipped,{...identity,card:{...identity.card,deviceId:RECEIVER_ID}},'');
  await api.discover(skipped,{...identity,card:{...identity.card,groupId:'vg-other'}},'');
  assert.equal(skipped.data.v71Devices,undefined,'own identity and other groups are not registered');
  const queue=context();
  await Promise.all([api.discover(queue,identity,''),api.discover(queue,{...identity,id:'second-fixture',card:{...identity.card,deviceId:'vr-aaaaaaaaaaaaaaaa'}},'')]);
  assert.equal(queue.data.v71Devices[scope].length,2,'original per-context queue preserves concurrent discoveries');
  const race=context();
  const pending=api.discover(race,identity,'');race.data.groupId='vg-changed';
  await assert.rejects(pending,/群组或设备已变化/);
  assert.equal(race.data.v71Devices,undefined);
  const rollbackContext=context();
  await assert.rejects(api.discover(rollbackContext,identity,'',async()=>{throw Error('save failed');}),/save failed/);
  assert.equal(rollbackContext.data.v71Devices[scope],undefined,'original registry rollback removes unsuccessful row');
  await api.discover(rollbackContext,identity,'');
  assert.equal(rollbackContext.data.v71Devices[scope].length,1,'original queue recovers after a rejected save');
  const updating=context();
  const originalData=plain(updating.data);
  const undo=api.updateGroup(updating,api.parsePublic(doc,identity));
  assert.equal(updating.data.groupName,SHARED_BASIC.groupName);
  assert.equal(updating.data.cloudDirectoryTarget.fromPackage,true);
  undo();assert.deepEqual(plain(updating.data),originalData,'original group rollback restores added/deleted fields');
  const protectedContext=context({groupId:BASIC.groupId,vr713GroupOwner:'vr-aaaaaaaaaaaaaaaa',groupName:'保留本机群组名',
    groupShortName:'Loc1',downloadDirectoryTarget:{groupId:BASIC.groupId,space:'synchronization',path:'/_pcs_.workspace/Local'},
    cloudDirectoryTarget:{groupId:BASIC.groupId,space:'main',path:'/Local'}});
  const protectedBefore=plain(protectedContext.data);
  api.updateGroup(protectedContext,api.parsePublic(doc,identity));
  assert.deepEqual(plain(protectedContext.data),protectedBefore,'other owner and configured upload directory remain local');
};
