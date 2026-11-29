// Original shared-info excerpts from Vault Relay Mix 8.7.5; see ORIGINAL-SYNC-SOURCE.json.
const OriginalSharedInfo = (() => {
const VR527UI = (() => {
// BEGIN ORIGINAL normalizeCloudPath
  function normalizeCloudPath(value){
    const raw=String(value||'').trim().replace(/\\/g,'/');
    if(!raw)return '';
    if(!raw.startsWith('/')||raw.length>1000||/[\x00-\x1f\x7f]/.test(raw)||
       raw.split('/').some(x=>x==='.'||x==='..'))throw Error('请填写以 / 开头的网盘目录，不填写网址或 Windows 盘符');
    return '/'+raw.split('/').filter(Boolean).join('/');
  }
// END ORIGINAL normalizeCloudPath

// BEGIN ORIGINAL directoryTarget
  function directoryTarget(value,space='synchronization'){
    const input=String(value||'');
    if(/[\x00-\x1f\x7f\\]/.test(input))throw Error('百度网盘同步空间共享目录包含无效字符');
    const raw=input.trim();
    if(!['synchronization','main'].includes(space))throw Error('请选择同步空间或普通网盘');
    let path=raw;
    if(!raw.startsWith('/')){
      let url;
      try{url=new URL(raw);}catch(_){throw Error('请填写以 / 开头的目录，或官方 HTTPS 目录网址');}
      if(!/^https:\/\/pan\.baidu\.com\/disk\/(main|synchronization)#\/index\?/.test(raw) ||
         url.protocol!=='https:' || url.host!=='pan.baidu.com' || url.username || url.password ||
         !['/disk/main','/disk/synchronization'].includes(url.pathname) || url.search || !url.hash.startsWith('#/index?'))
        throw Error('只接受百度网盘官方 HTTPS 目录网址，不接受分享链接');
      const params=new URLSearchParams(url.hash.slice(8));
      if(params.getAll('path').length!==1)throw Error('目录网址必须包含唯一目录路径');
      path=params.get('path');space=url.pathname==='/disk/synchronization'?'synchronization':'main';
      // A main-route upload URL may address an explicit workspace path.
      if(path==='/_pcs_.workspace'||path.startsWith('/_pcs_.workspace/'))space='synchronization';
    }
    if(!path || /[\x00-\x1f\x7f\\]/.test(path) || /%[0-9a-f]{2}/i.test(path))
      throw Error('目录为空或含有不安全的编码');
    path=normalizeCloudPath(path);
    if(space==='synchronization' && path!=='/_pcs_.workspace' && !path.startsWith('/_pcs_.workspace/'))
      path='/_pcs_.workspace'+(path==='/'?'':path);
    if(space==='main' && (path==='/_pcs_.workspace'||path.startsWith('/_pcs_.workspace/')))
      throw Error('该完整路径属于同步空间，请选择同步空间');
    return {space,path};
  }
  function syncSpaceTarget(value){return directoryTarget(value,'synchronization');}
// END ORIGINAL directoryTarget
return {directoryTarget, syncSpaceTarget};
})();
const VR70Privacy = (() => {
// BEGIN ORIGINAL privacyKey
  const key=p=>JSON.stringify([p.data.groupId,p.engine?.state?.deviceId]);
// END ORIGINAL privacyKey
return {key};
})();
// BEGIN ORIGINAL sharedScope
  const scope=p=>VR70Privacy.key(p),clone=x=>JSON.parse(JSON.stringify(x));
// END ORIGINAL sharedScope

// BEGIN ORIGINAL sharedQueues
  const deviceJobs=new WeakMap(),basicInfoViews=new WeakMap();
// END ORIGINAL sharedQueues

// BEGIN ORIGINAL changeDevices
  function changeDevices(p,change,save){
    const key=scope(p);
    const job=(deviceJobs.get(p)||Promise.resolve()).catch(()=>{}).then(async()=>{
      if(key!==scope(p))throw Error('群组或设备已变化，请重新打开');
      const records=p.data.v71Devices||={};
      const previous=records[key],rows=clone(previous||[]);
      if(change(rows)===false){await save?.();return false;}
      records[key]=rows;
      try{await (save?save():p.persistTransport());}catch(error){if(previous)records[key]=previous;else delete records[key];throw error;}
      return true;
    });
    deviceJobs.set(p,job);return job;
  }
// END ORIGINAL changeDevices

// BEGIN ORIGINAL discover
  async function discover(p,identity,previousName,save){
    const id=identity.card.deviceId;
    if(id===p.engine.state.deviceId||identity.card.groupId!==p.data.groupId){await save?.();return false;}
    return changeDevices(p,rows=>{
      const row=rows.find(item=>item.id===id);
      if(!row){
        rows.push({id,publicId:identity.id,name:identity.name,nameSource:'automatic'});
        return;
      }
      const nameSource=row.nameSource||(!row.name||row.name===previousName?'automatic':'manual');
      const name=nameSource==='automatic'?identity.name:row.name;
      if(row.nameSource===nameSource&&row.name===name)return false;
      Object.assign(row,{nameSource,name});
    },save);
  }
// END ORIGINAL discover

// BEGIN ORIGINAL downloadDirectories
  function downloadDirectory(data){return data.downloadDirectoryTarget;}
  function legacyDownloadDirectory(data){
    const target=data.cloudDirectoryTarget;
    // A received upload directory is only for uploading, even in synchronization space.
    return target?.fromPackage?null:target;
  }
// END ORIGINAL downloadDirectories

// BEGIN ORIGINAL parsePublic
  function parsePublic(doc,identity){
    const r=doc.sharedBasic;
    if(!identity||!r||r.groupId!==doc.groupId||r.deviceId!==doc.deviceId)return null;
    const short=v=>typeof v==='string'&&/^[A-Z][a-z]{1,2}[0-9]$/.test(v)?v:'';
    const name=typeof r.groupName==='string'&&r.groupName.length<=80&&!/[\x00-\x1f\x7f]/.test(r.groupName)?r.groupName:'';
    let path;
    if(typeof r.downloadPath==='string'&&r.downloadPath.length<=900)try{
      const value=VR527UI.syncSpaceTarget(r.downloadPath);
      if(value.path===r.downloadPath&&value.space==='synchronization')path=value.path;
    }catch(_){}
    let uploadDirectory;
    const upload=r.uploadDirectory;
    if(typeof upload?.path==='string'&&['main','synchronization'].includes(upload.space))try{
      const value=VR527UI.directoryTarget(upload.path,upload.space);
      if(value.path===upload.path&&value.space===upload.space)uploadDirectory=value;
    }catch(_){}
    return {groupId:r.groupId,deviceId:r.deviceId,deviceShortName:short(r.deviceShortName),groupName:name,
      groupShortName:short(r.groupShortName),downloadPath:path,uploadDirectory,managed:r.managed===true};
  }
// END ORIGINAL parsePublic

// BEGIN ORIGINAL updateGroup
  function updateGroup(p,record){
    const d=p.data;
    if(!record||record.groupId!==d.groupId||record.deviceId===p.engine?.state?.deviceId)return ()=>{};
    const owner=d.vr713GroupOwner;
    const savedUpload=d.cloudDirectoryTarget;
    const fillUpload=record.uploadDirectory&&!(savedUpload?.groupId===d.groupId&&savedUpload.path);
    // A configured legacy destination remains local until its owner supplies a matching directory.
    const savedDownload=(downloadDirectory(d)||legacyDownloadDirectory(d))?.path;
    const updateGroupDetails=owner?owner===record.deviceId:record.downloadPath&&(!savedDownload||savedDownload===record.downloadPath);
    const fields=updateGroupDetails?['vr713GroupOwner','downloadDirectoryTarget','groupName','groupShortName']:[];
    if(fillUpload)fields.push('cloudDirectoryTarget');
    const before=fields.map(k=>[k,Object.hasOwn(d,k),d[k]]);
    if(updateGroupDetails){
      d.vr713GroupOwner=record.deviceId;
      if(record.downloadPath)d.downloadDirectoryTarget={groupId:d.groupId,space:'synchronization',path:record.downloadPath};
      if(record.groupName)d.groupName=record.groupName;
      if(record.groupShortName)d.groupShortName=record.groupShortName;
    }
    if(fillUpload)d.cloudDirectoryTarget={groupId:d.groupId,...record.uploadDirectory,fromPackage:true};
    return ()=>{for(const [k,had,value] of before)if(had)d[k]=value;else delete d[k];};
  }
// END ORIGINAL updateGroup
return {parsePublic, discover, updateGroup};
})();
