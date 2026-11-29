// Original 8.7.5 outer ZIP, inventory-envelope and signature units. See ORIGINAL-SYNC-SOURCE.json.
const OriginalEnvelope = (() => {
const {safeRel,asBytes,sha256}=OriginalSyncReader;
// BEGIN ORIGINAL outerNames
const privateZipPath=/^private\/[a-f0-9]{32}\.zip$/;
const isPrivateZip=path=>path==='private/sealed.zip'||privateZipPath.test(path);
const VR_PACKAGE_MANIFEST='vaultrelay-package.json';
const VR_CONTENT_MANIFEST='vaultrelay-content.json';
const VR_SEALED_MANIFEST='vaultrelay-sealed.json';
const VR_LEGACY_MANIFEST='manifest.json'; // Identify obsolete archives without opening their manifest.
class VRRetiredZipError extends Error {
  constructor(){super('旧格式增量 ZIP 已停用，请重新生成增量包');}
}
// END ORIGINAL outerNames

// BEGIN ORIGINAL zipLimits
const MAX_FILES = 120;
const MAX_ITEM_BYTES = 30 * 1024 * 1024;
const MAX_BUNDLE_BYTES = 75 * 1024 * 1024;
const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', {fatal:true});

// END ORIGINAL zipLimits

// BEGIN ORIGINAL safeEntry
function safeEntry(s) {
  return safeRel(s) && (/^(content|info|ack)\/.+$/.test(s)||isPrivateZip(s));
}
// END ORIGINAL safeEntry

// BEGIN ORIGINAL zipJoinAndCRC
function joinBytes(parts) {
  let n = 0;
  for (const part of parts) n += part.length;
  const out = new Uint8Array(n);
  let i = 0;
  for (const part of parts) { out.set(part,i); i += part.length; }
  return out;
}
let crcTable;
function crc32(u8) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n=0; n<256; n++) {
      let c=n;
      for (let k=0; k<8; k++) c=(c&1)?((c>>>1)^0xedb88320):(c>>>1);
      crcTable[n]=c>>>0;
    }
  }
  let c=0xffffffff;
  for (const v of u8) c=crcTable[(c^v)&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}

// END ORIGINAL zipJoinAndCRC

// BEGIN ORIGINAL zipCodec
function zipEncode(entries) {
  if (entries.length > MAX_FILES + 1 + (entries.some(e=>e.name==='sync-inventory.json')?1:0)) throw Error('文件数超过上限');
  let localOffset=0, centralLength=0;
  const locals=[], centrals=[];
  for (const {name, data:raw} of entries) {
    if (!safeRel(name)) throw Error('ZIP 文件名不安全');
    const nameData=utf8.encode(name), data=asBytes(raw);
    if (nameData.length>65535 || data.length>MAX_ITEM_BYTES) throw Error('文件过大');
    const crc=crc32(data);
    const local=new Uint8Array(30+nameData.length), a=new DataView(local.buffer);
    a.setUint32(0,0x04034b50,true);
    a.setUint16(4,20,true); a.setUint16(6,0x0800,true);
    a.setUint16(8,0,true); a.setUint16(10,0,true); a.setUint16(12,0x21,true);
    a.setUint32(14,crc,true); a.setUint32(18,data.length,true);
    a.setUint32(22,data.length,true); a.setUint16(26,nameData.length,true);
    local.set(nameData,30);
    const central=new Uint8Array(46+nameData.length), b=new DataView(central.buffer);
    b.setUint32(0,0x02014b50,true);
    b.setUint16(4,20,true); b.setUint16(6,20,true);
    b.setUint16(8,0x0800,true); b.setUint16(10,0,true);
    b.setUint16(12,0,true); b.setUint16(14,0x21,true);
    b.setUint32(16,crc,true); b.setUint32(20,data.length,true);
    b.setUint32(24,data.length,true); b.setUint16(28,nameData.length,true);
    b.setUint32(42,localOffset,true); central.set(nameData,46);
    locals.push(local,data); centrals.push(central);
    localOffset+=local.length+data.length; centralLength+=central.length;
    if (localOffset+centralLength>MAX_BUNDLE_BYTES) throw Error('增量 ZIP 超出体积限制');
  }
  const end=new Uint8Array(22), e=new DataView(end.buffer);
  e.setUint32(0,0x06054b50,true);
  e.setUint16(8,entries.length,true); e.setUint16(10,entries.length,true);
  e.setUint32(12,centralLength,true); e.setUint32(16,localOffset,true);
  return joinBytes([...locals,...centrals,end]);
}
function zipDecode(input) {
  const data=asBytes(input);
  if (data.length < 22 || data.length > MAX_BUNDLE_BYTES) throw Error('增量 ZIP 体积异常');
  const v=new DataView(data.buffer,data.byteOffset,data.byteLength);
  let end=-1;
  for (let i=data.length-22; i>=Math.max(0,data.length-65557); i--) {
    if (v.getUint32(i,true)===0x06054b50 && i+22+v.getUint16(i+20,true)===data.length) {
      end=i; break;
    }
  }
  if (end<0) throw Error('ZIP 目录不完整');
  if (v.getUint16(end+4,true)!==0 || v.getUint16(end+6,true)!==0)
    throw Error('不支持分卷 ZIP');
  const count=v.getUint16(end+10,true), length=v.getUint32(end+12,true);
  const offset=v.getUint32(end+16,true);
  if (count>MAX_FILES+2 || offset+length!==end) throw Error('ZIP 目录长度无效');
  const files=new Map();
  let cursor=offset, total=0;
  for (let n=0; n<count; n++) {
    if (cursor+46>end || v.getUint32(cursor,true)!==0x02014b50)
      throw Error('ZIP 中央目录损坏');
    const flags=v.getUint16(cursor+8,true), method=v.getUint16(cursor+10,true);
    const crc=v.getUint32(cursor+16,true);
    const packed=v.getUint32(cursor+20,true), original=v.getUint32(cursor+24,true);
    const nameLen=v.getUint16(cursor+28,true), extra=v.getUint16(cursor+30,true);
    const comment=v.getUint16(cursor+32,true), localPos=v.getUint32(cursor+42,true);
    const next=cursor+46+nameLen+extra+comment;
    if (next>end || (flags&1) || (flags&0x0800)===0 || method!==0 || packed!==original
        || original>MAX_ITEM_BYTES)
      throw Error('ZIP 条目类型或大小不符合外层协议');
    const nameBytes=data.slice(cursor+46,cursor+46+nameLen);
    const name=utf8Decoder.decode(nameBytes);
    if (!safeRel(name) || files.has(name)) throw Error('检测到重复或不安全的 ZIP 路径');
    if (localPos+30>offset || v.getUint32(localPos,true)!==0x04034b50)
      throw Error('本地 ZIP 文件头损坏');
    const localNameLength=v.getUint16(localPos+26,true);
    const localExtraLength=v.getUint16(localPos+28,true);
    const localNameStart=localPos+30;
    if (v.getUint16(localPos+8,true)!==0 || localNameLength!==nameLen
        || localNameStart+nameLen+localExtraLength>offset)
      throw Error('ZIP 本地文件头与目录不一致');
    const localName=data.subarray(localNameStart,localNameStart+nameLen);
    if (localName.some((byte,index)=>byte!==nameBytes[index]))
      throw Error('ZIP 中央目录与本地文件名不一致');
    const start=localNameStart+nameLen+localExtraLength;
    if (start+original>offset) throw Error('ZIP 数据边界异常');
    const part=data.slice(start,start+original);
    if (crc32(part)!==crc) throw Error('ZIP CRC 校验失败：'+name);
    total+=original;
    if (total>MAX_BUNDLE_BYTES) throw Error('解包总体积超限');
    files.set(name,part);
    cursor=next;
  }
  if (cursor!==end) throw Error('ZIP 目录残留异常数据');
  return files;
}
// END ORIGINAL zipCodec

// BEGIN ORIGINAL acceptedManifest
  function acceptedManifest(bytes,groupId) {
    const files=zipDecode(bytes);
    const meta=files.get(VR_PACKAGE_MANIFEST);
    if(files.has(VR_LEGACY_MANIFEST))throw new VRRetiredZipError();
    if(!meta)throw Error('增量 ZIP 缺少包清单');
    let m;
    try { m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(meta)); }
    catch(_) { throw Error('增量包清单无效'); }
    if(m.format!=='vault-relay-transport-envelope'||m.schema!==1)
      throw Error('增量包格式不兼容');
    if(m.groupId!==groupId) throw Error('GroupID 不匹配');
    if(typeof m.bundleId!=='string'||!/^br-[A-Za-z0-9_-]{10,80}$/.test(m.bundleId))
      throw Error('包唯一标识无效');
    if(!Array.isArray(m.files)||m.files.length<1||m.files.length>MAX_FILES
      ||m.files.length+1+(m.syncInventory?1:0)!==files.size) throw Error('清单文件数量不匹配');
    const names=new Set();
    for(const entry of m.files) {
      if(typeof entry?.path==='string'&&entry.path.startsWith('ack/'))throw Error('旧版 ACK 增量包已停用，请重新生成 ZIP');
      if(!entry || !safeEntry(entry.path) || names.has(entry.path.normalize('NFC').toLowerCase()))
        throw Error('包含重复、大小写冲突或不安全的文件路径');
      names.add(entry.path.normalize('NFC').toLowerCase());
    }
    return {m,files};
  }
// END ORIGINAL acceptedManifest

const VR70Sealed = (() => {
  const tools={sha256};
  const OBS=require('obsidian');
  const identityFormat='vault-relay-device-key';
  const encoder=new TextEncoder();
// BEGIN ORIGINAL signatureAlgorithms
  const encryption={name:'RSA-OAEP',hash:'SHA-256'},signing={name:'ECDSA',namedCurve:'P-256'};
  const signature={name:'ECDSA',hash:'SHA-256'};
  const json=value=>encoder.encode(JSON.stringify(value));
// END ORIGINAL signatureAlgorithms

// BEGIN ORIGINAL base64AndSubtle
  const subtle=()=>globalThis.crypto?.subtle||(OBS.Platform.isDesktopApp?require('node:crypto').webcrypto.subtle:null);
  const to64=bytes=>{
    const data=new Uint8Array(bytes);let result='';
    for(let i=0;i<data.length;i+=16384)result+=String.fromCharCode(...data.subarray(i,i+16384));
    return btoa(result);
  };
  function from64(value,max){
    if(typeof value!=='string'||value.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('设备密钥或加密数据格式无效');
    const data=Uint8Array.from(atob(value),char=>char.charCodeAt(0));
    if(data.length>max||to64(data)!==value)throw Error('设备密钥或加密数据编码无效');
    return data;
  }
// END ORIGINAL base64AndSubtle

// BEGIN ORIGINAL publicKeys
  async function publicKeys(card){
    const [verify,wrap]=await Promise.all([
      subtle().importKey('spki',from64(card.signingKey,180),signing,false,['verify']),
      subtle().importKey('spki',from64(card.encryptionKey,520),encryption,false,['encrypt'])
    ]);
    if(wrap.algorithm.modulusLength!==2048)throw Error('设备加密密钥长度无效');
    return {verify,wrap};
  }
  const publicPrefix='VR1';
  const requiresIdentity=id=>typeof id==='string'&&/^vr-k[a-f0-9]{63}$/.test(id);
  const shortId=async publicId=>'vr-k'+(await tools.sha256(encoder.encode(publicId))).slice(0,63);
// END ORIGINAL publicKeys

// BEGIN ORIGINAL identityAndEnvelope
  async function generateKeys(){
    if(!subtle())throw Error('当前 Obsidian 不提供设备加密功能');
    const [sign,wrap]=await Promise.all([
      subtle().generateKey(signing,true,['sign','verify']),
      subtle().generateKey({...encryption,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt'])
    ]);
    const [signingKey,encryptionKey,signPrivate,wrapPrivate]=await Promise.all([
      subtle().exportKey('spki',sign.publicKey),subtle().exportKey('spki',wrap.publicKey),
      subtle().exportKey('pkcs8',sign.privateKey),subtle().exportKey('pkcs8',wrap.privateKey)
    ]);
    return {signingKey:to64(signingKey),encryptionKey:to64(encryptionKey),signPrivate:to64(signPrivate),wrapPrivate:to64(wrapPrivate)};
  }
  async function createIdentity(){
    const keys=await generateKeys();
    const publicId=[publicPrefix,keys.signingKey,keys.encryptionKey].join('.');
    return {...keys,publicId,deviceId:await shortId(publicId)};
  }
  async function readIdentity(publicId,groupId){
    if(typeof publicId!=='string'||publicId.length>940)throw Error('设备 ID 格式无效');
    const [prefix,signingKey,encryptionKey,extra]=publicId.split('.');
    if(prefix!==publicPrefix||!signingKey||!encryptionKey||extra!==undefined)throw Error('请填写完整的设备 ID');
    const card={format:identityFormat,groupId,deviceId:await shortId(publicId),signingKey,encryptionKey};
    return {card,keys:await publicKeys(card)};
  }
  const envelopeMessage=manifest=>json(['vault-relay-envelope-v1',manifest]);
  async function signEnvelope(p,manifest){
    const local=p.data.v73Identity;
    if(!local)return;
    if(local.deviceId!==manifest.nativeSenderDeviceId||local.deviceId!==manifest.transportDeviceId)
      throw Error('增量包与本机设备身份不一致');
    const key=await subtle().importKey('pkcs8',from64(local.signPrivate,320),signing,false,['sign']);
    manifest.deviceSignature=to64(await subtle().sign(signature,key,envelopeMessage(manifest)));
  }
  async function verifyEnvelope(manifest,doc){
    if(!requiresIdentity(manifest.nativeSenderDeviceId)&&!requiresIdentity(manifest.transportDeviceId)&&doc?.deviceIdentity===undefined&&manifest.deviceSignature===undefined)return null;
    const identity=doc?.deviceIdentity;
    if(!identity||typeof identity.name!=='string'||identity.name.length>40||/[\x00-\x1f\x7f]/.test(identity.name))
      throw Error('增量包缺少有效的设备身份');
    const {card,keys}=await readIdentity(identity.id,manifest.groupId);
    const {deviceSignature,...body}=manifest;
    if(typeof deviceSignature!=='string')throw Error('增量包缺少设备签名');
    if(card.deviceId!==manifest.nativeSenderDeviceId||card.deviceId!==manifest.transportDeviceId||
      !await subtle().verify(signature,keys.verify,from64(deviceSignature,64),envelopeMessage(body)))
      throw Error('增量包设备签名不匹配');
    return {card,id:identity.id,name:identity.name};
  }
// END ORIGINAL identityAndEnvelope
  return {createIdentity,readIdentity,signEnvelope,verifyEnvelope};
})();
const inspectInventory = (() => {
const tools={sha256};
const VaultComparison=OriginalSyncReader,VRSharedInfo=OriginalSharedInfo;
// BEGIN ORIGINAL inventoryEnvelopeConstants
  const member='sync-inventory.json',encoder=new TextEncoder(),digest=tools.sha256;
  const idPattern=/^br-[a-zA-Z0-9-]{8,80}$/;
  const shaPattern=/^[a-f0-9]{64}$/;
  const devicePattern=/^vr-[a-z0-9]{16,64}$/;
  const receiptStates=['verified','processed','ignored'];
// END ORIGINAL inventoryEnvelopeConstants

// BEGIN ORIGINAL inspectInventory
  const labelPattern=/^VR-[A-Za-z0-9._-]{1,180}\.zip$/;
  function validLink(link){
    return link&&idPattern.test(link.id)&&labelPattern.test(link.name)&&
      (link.sha256===null||shaPattern.test(link.sha256));
  }
  async function inspectInventory(m,files){
    if(!m.syncInventory){await VR70Sealed.verifyEnvelope(m);return null;}
    const d=m.syncInventory,raw=files.get(member);
    if(d.path!==member||!raw||raw.length!==d.bytes||raw.length>8*1024*1024||await digest(raw)!==d.sha256 ||
      !idPattern.test(m.bundleId)||!Number.isFinite(Date.parse(m.createdAt))||
      !Number.isSafeInteger(d.sequence)||d.sequence<1||
      (d.sequence===1?d.previous!==null:!validLink(d.previous)||d.previous.id===m.bundleId))
      throw Error('增量包同步清单或前序信息校验失败');
    const doc=await VaultComparison.parse(raw,m.groupId);
    if(doc.deviceId!==m.nativeSenderDeviceId)throw Error('增量包同步清单来源不匹配');
    if(doc.syncPackages!==undefined&&(!Array.isArray(doc.syncPackages)||doc.syncPackages.length>120||
      doc.syncPackages.some(x=>!x||!labelPattern.test(x.name)||!shaPattern.test(x.sha256)||
        !['received','recycled','purged','sent-recycled'].includes(x.status))))throw Error('增量包随附的接收记录无效');
    if(doc.files.some(entry=>entry.sourceBundle!==undefined&&(!entry.versionId||!validLink(entry.sourceBundle)||
      !devicePattern.test(entry.sourceBundle.senderDeviceId))))throw Error('增量包的补包位置格式无效');
    if(doc.receipts!==undefined&&(!Array.isArray(doc.receipts)||doc.receipts.length>120||
      new Set(doc.receipts.map(row=>row?.sourceBundle?.sha256)).size!==doc.receipts.length||
      doc.receipts.some(row=>!row||!validLink(row.sourceBundle)||!shaPattern.test(row.sourceBundle.sha256)||
        !devicePattern.test(row.sourceBundle.senderDeviceId)||row.sourceBundle.senderDeviceId===doc.deviceId||
        !receiptStates.includes(row.state)||!Number.isFinite(Date.parse(row.updatedAt)))))
      throw Error('增量包随附的审核回执无效');
    const identity=await VR70Sealed.verifyEnvelope(m,doc);
    return {doc,identity,shared:VRSharedInfo.parsePublic(doc,identity),sequence:d.sequence,previous:d.previous,id:m.bundleId,createdAt:m.createdAt};
  }
// END ORIGINAL inspectInventory
return inspectInventory;
})();
return {acceptedManifest,zipEncode,zipDecode,sha256,inspectInventory,...VR70Sealed};
})();
