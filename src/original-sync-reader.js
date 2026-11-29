// Read-only excerpts from Vault Relay Mix 8.7.5. See ORIGINAL-SYNC-SOURCE.json.
const OriginalSyncReader = (() => {
// BEGIN ORIGINAL validGroup
function validGroup(value) {
  return /^vg-[a-z0-9]{16,40}$/.test(String(value || ''));
}
// END ORIGINAL validGroup

// BEGIN ORIGINAL safeRel
function safeRel(s) {
  if (typeof s !== 'string' || !s || s.length > 500 || s.includes('\\')
      || s.startsWith('/') || /^[A-Za-z]:/.test(s) || /[\x00-\x1f:*?\"<>|]/.test(s))
    return false;
  return s.split('/').every(x => x && x !== '.' && x !== '..'
    && !/[. ]$/.test(x) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x)
    && !['__proto__','constructor','prototype'].includes(x));
}
// END ORIGINAL safeRel

// BEGIN ORIGINAL hashHelpers
function asBytes(input) {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}
function hex(bytes) {
  return Array.from(bytes, v => v.toString(16).padStart(2,'0')).join('');
}
async function sha256(input) {
  if (!globalThis.crypto || !crypto.subtle)
    throw Error('当前运行环境缺少 SHA-256 校验能力，已拒绝操作');
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', asBytes(input))));
}
// END ORIGINAL hashHelpers

const tools = {validGroup, safeRel, sha256};
return (() => {
// BEGIN ORIGINAL inventoryValidation
  'use strict';
  const FORMAT='vaultrelay.vault-inventory.v1';
  const MAX_FILES=15000, MAX_JSON=8*1024*1024, MAX_HASH_FILE=64*1024*1024;
  const MAX_EXPORT_FILES=120, MAX_EXPORT_TOTAL=90*1024*1024;
  const utf8=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  const bytes=x=>x instanceof Uint8Array?x:
    x instanceof ArrayBuffer?new Uint8Array(x):new Uint8Array(x);
  const hash=x=>tools.sha256(bytes(x));
  const excluded=p=>/^(?:\.obsidian|vaultrelay-transfer)(?:\/|$)/i.test(p);
  const allowed=p=>tools.safeRel(p)&&!excluded(p);
  function fail(m){throw Error(m);}
  function validGroup(x){return tools.validGroup(x);}
  function validDevice(x){return /^vr-[a-z0-9]{16,64}$/.test(String(x||''));}
  function checkRecord(f){
    return f && typeof f==='object'&&!Array.isArray(f)&&allowed(f.path)&&
      Number.isSafeInteger(f.size)&&f.size>=0 && f.size<=Number.MAX_SAFE_INTEGER &&
      /^[a-f0-9]{64}$/.test(f.sha256||'') &&
      (f.mtimeMs===null || Number.isSafeInteger(f.mtimeMs)&&f.mtimeMs>=0) &&
      (f.versionId===null||typeof f.versionId==='string'&&f.versionId.length<=128) &&
      [null,'upsert','delete'].includes(f.knownOp);
  }
  function validate(doc,group){
    if(!doc||typeof doc!=='object'||Array.isArray(doc)||
       doc.format!==FORMAT||doc.schema!==1||!validGroup(doc.groupId)||
       (group&&doc.groupId!==group)||!validDevice(doc.deviceId)||
       typeof doc.vaultName!=='string'||doc.vaultName.length>140||
       typeof doc.createdAt!=='string'||!Number.isFinite(Date.parse(doc.createdAt))||
       !Array.isArray(doc.files)||doc.files.length>MAX_FILES||
       !Array.isArray(doc.errors)||doc.errors.length>MAX_FILES||
       !Number.isSafeInteger(doc.fileCount)||doc.fileCount!==doc.files.length||
       !Number.isSafeInteger(doc.totalBytes)||doc.totalBytes<0||
       !/^[a-f0-9]{64}$/.test(doc.contentFingerprint||''))
      fail('知识库信息清单格式、设备身份或 GroupID 不合法');
    const seen=new Set();let total=0,prev='';
    for(const f of doc.files){
      if(!checkRecord(f))fail('知识库清单包含不安全或无效文件记录');
      const key=f.path.normalize('NFC').toLowerCase();
      if(seen.has(key)||prev && f.path.localeCompare(prev,'en')<0)
        fail('知识库清单文件路径重复、大小写冲突或顺序异常');
      seen.add(key);prev=f.path;total+=f.size;
      if(!Number.isSafeInteger(total))fail('知识库清单总大小溢出');
    }
    if(total!==doc.totalBytes)fail('知识库清单文件大小汇总不匹配');
    for(const err of doc.errors){
      if(!err||typeof err.path!=='string'||!allowed(err.path)||
         typeof err.reason!=='string'||err.reason.length>240)
        fail('知识库清单异常文件信息不合法');
    }
    return doc;
  }
  async function fingerprint(files){
    return hash(utf8.encode(JSON.stringify(files.map(f=>[f.path,f.size,f.sha256]))));
  }
// END ORIGINAL inventoryValidation

// BEGIN ORIGINAL parse
  async function parse(source,group){
    const raw=bytes(source);
    if(raw.length<64||raw.length>MAX_JSON)fail('知识库信息清单大小不合法或超过 8 MiB');
    let doc;
    try{doc=JSON.parse(decoder.decode(raw));}catch(_){fail('知识库信息清单不是合法 UTF-8 JSON');}
    validate(doc,group);
    if(await fingerprint(doc.files)!==doc.contentFingerprint)
      fail('知识库清单内容指纹不匹配：文件条目可能被更改');
    return doc;
  }
// END ORIGINAL parse
  return {parse, fingerprint, safeRel, asBytes, sha256};
})();
})();
