const { Notice, Plugin, TFile } = require('obsidian');

const NOTE = 'Vault Relay MD 实验.md';
const TRANSFER = 'Vault Relay MD 实验-传输.zip';
const MAX_NOTE = 2 * 1024 * 1024;
const MAX_ARCHIVE = 4 * 1024 * 1024;
const SYNC = 'sync-inventory.json';
const PACKAGE = 'vaultrelay-package.json';
const CONTENT = 'content/notes.zip';
const MAX_SYNC = 16 * 1024;
const BASIC_FIELDS = ['groupId', 'deviceId', 'deviceShortName', 'groupShortName'];
const TEST_BASIC = {
  groupId: 'vg-0123456789abcdef0123456789abcdef',
  deviceId: 'vr-0123456789abcdef',
  deviceShortName: 'Win1',
  groupShortName: 'Grp1',
};
const SHARED_FIXTURE = 'markdown-note-relay-fixed-identity-v1';
const TEST_RECEIVER = 'vr-1111111111111111';
// Explicit synthetic input at the original registration unit's boundary.
// No signature verification, authentication or trust is implied by this fixture.
const TEST_SHARED_IDENTITY = {
  id: 'markdown-note-relay-fixed-public-id', name: '固定测试发送设备',
  card: {groupId: TEST_BASIC.groupId, deviceId: TEST_BASIC.deviceId},
};
const TEST_SHARED_BASIC = {
  ...TEST_BASIC, groupName: '公共资料实验群组',
  downloadPath: '/_pcs_.workspace/MarkdownNoteRelay/Test',
  uploadDirectory: {space: 'main', path: '/MarkdownNoteRelay/Transfer'}, managed: true,
};

function readSharedExperiment(inventory) {
  if (inventory.sharedInfoExperiment === undefined) return null;
  if (inventory.format !== 'vaultrelay.vault-inventory.v1' ||
      inventory.sharedInfoExperiment !== SHARED_FIXTURE ||
      inventory.groupId !== TEST_BASIC.groupId || inventory.deviceId !== TEST_BASIC.deviceId) {
    throw new Error('公共资料实验只接受明确标注的固定测试身份。');
  }
  return OriginalSharedInfo.parsePublic(inventory, TEST_SHARED_IDENTITY);
}

function readBasicInfo(inventory) {
  if (!BASIC_FIELDS.some(field => Object.hasOwn(inventory, field))) return {};
  if (typeof inventory.groupId !== 'string' || !/^vg-[a-z0-9]{16,40}$/.test(inventory.groupId) ||
      typeof inventory.deviceId !== 'string' || !/^vr-[a-z0-9]{16,64}$/.test(inventory.deviceId) ||
      typeof inventory.deviceShortName !== 'string' || !/^[A-Z][a-z]{1,2}[0-9]$/.test(inventory.deviceShortName) ||
      typeof inventory.groupShortName !== 'string' || !/^[A-Z][a-z]{1,2}[0-9]$/.test(inventory.groupShortName)) {
    throw new Error('同步清单中的测试设备、群组 ID 或简称格式无效。');
  }
  return Object.fromEntries(BASIC_FIELDS.map(field => [field, inventory[field]]));
}

async function sha256(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

function assertMarkdownDestination(path, vault) {
  if (typeof path !== 'string' || !/\.md$/i.test(path) ||
      /[<>:"\\|?*\u0000-\u001f\u007f]/.test(path)) {
    throw new Error('导入位置必须是知识库内的 Markdown 相对路径。');
  }
  const parts = path.split('/');
  if (parts.some(part => !part || part.startsWith('.') || /[. ]$/.test(part) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error('导入路径包含不允许的目录或文件名。');
  }
  const lower = path.toLowerCase();
  for (const config of ['.obsidian', vault.configDir || '.obsidian']) {
    const prefix = config.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    if (lower === prefix || lower.startsWith(prefix + '/')) {
      throw new Error('不能写入 Obsidian 配置目录或插件目录。');
    }
  }
}

async function readBounded(entry, limit, label) {
  return new Promise((resolve, reject) => {
    const stream = entry.internalStream('uint8array');
    const chunks = [];
    let size = 0;
    stream.on('data', chunk => {
      size += chunk.byteLength;
      if (size > limit) {
        stream.pause();
        reject(new Error(`${label}超过大小上限。`));
      } else chunks.push(chunk);
    });
    stream.on('error', reject);
    stream.on('end', () => {
      const result = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
      resolve(result);
    });
    stream.resume();
  });
}

async function readNoteArchive(raw) {
  if (!raw.byteLength || raw.byteLength > MAX_ARCHIVE) throw new Error('ZIP 文件过大或为空。');
  const zip = await Zip.loadAsync(raw, { createFolders: false });
  if (zip.file(PACKAGE)) return readSignedArchive(raw);
  const entries = Object.values(zip.files);
  const sync = zip.file(SYNC);
  const notes = entries.filter(entry => entry.name !== SYNC);
  const entry = notes[0];
  if (notes.length !== 1 || entries.length !== (sync ? 2 : 1) ||
      entries.some(item => item.dir || item.unsafeOriginalName && item.unsafeOriginalName !== item.name)) {
    throw new Error('ZIP 必须包含一篇 Markdown 笔记，可附带 sync-inventory.json。');
  }
  assertMarkdownDestination(entry.name, {});
  let destination = entry.name;
  let record;
  let basic = {};
  let expectedSize;
  let sharedRecord = null;
  if (sync) {
    const rawInventory = await readBounded(sync, MAX_SYNC, '同步清单');
    let inventory = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(rawInventory));
    if (inventory?.format === 'vaultrelay.vault-inventory.v1') {
      // Execute the unchanged production parser; no identity or trust is granted.
      inventory = await OriginalSyncReader.parse(rawInventory);
      expectedSize = inventory.files[0]?.size;
    } else if (inventory?.format !== 'markdown-note-relay-sync' || inventory.version !== 1) {
      throw new Error('同步清单格式或笔记路径不匹配。');
    }
    record = inventory?.files?.[0];
    if (!Array.isArray(inventory.files) || inventory.files.length !== 1 ||
        record?.path !== entry.name || typeof record.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(record.sha256)) {
      throw new Error('同步清单格式或笔记路径不匹配。');
    }
    basic = readBasicInfo(inventory);
    sharedRecord = readSharedExperiment(inventory);
    destination = record.path;
  }
  const bytes = await readBounded(entry, MAX_NOTE, '笔记正文');
  if (expectedSize !== undefined && bytes.byteLength !== expectedSize) throw new Error('同步清单与笔记正文大小不匹配。');
  if (record && await sha256(bytes) !== record.sha256) throw new Error('同步清单与笔记正文校验值不匹配。');
  return {
    path: destination,
    text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
    syncRecord: record ? {path: record.path, sha256: record.sha256, ...basic} : null,
    sharedRecord,
  };
}

async function readSignedArchive(raw) {
  const {m, files} = OriginalEnvelope.acceptedManifest(raw, TEST_BASIC.groupId);
  if (files.get(PACKAGE).byteLength > MAX_SYNC || !m.syncInventory ||
      files.get(SYNC)?.byteLength > MAX_SYNC || m.files.length !== 1 || m.privateNotes) {
    throw new Error('签名外层实验只接受一篇 Markdown 与同步清单。');
  }
  const item = m.files[0];
  if (!item.path.startsWith('content/')) throw new Error('签名外层实验正文必须位于 content/。');
  let path = item.path.slice('content/'.length);
  let bytes = files.get(item.path);
  if (!bytes || bytes.byteLength > (item.path === CONTENT ? MAX_ARCHIVE : MAX_NOTE) || item.bytes !== bytes.byteLength ||
      typeof item.sha256 !== 'string' || await sha256(bytes) !== item.sha256) {
    throw new Error('签名外层实验正文大小或校验值不匹配。');
  }
  const inventory = await OriginalEnvelope.inspectInventory(m, files);
  if (!inventory?.identity) throw new Error('签名外层实验必须提供可验证的设备签名。');
  const originalContent = item.path === CONTENT;
  if (originalContent) {
    const preflight = await Zip.loadAsync(bytes, {createFolders: false});
    const entries = Object.values(preflight.files);
    if (entries.length > 3) throw new Error('正文 ZIP 实验只接受一篇笔记及正文清单。');
    for (const entry of entries) {
      if (entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name) throw new Error('正文 ZIP 路径不安全。');
      if (!entry.dir) await readBounded(entry, entry.name === 'vaultrelay-content.json' ? MAX_SYNC : MAX_NOTE, '正文 ZIP 条目');
    }
    const pack = await OriginalContent.read(bytes, m.groupId);
    const inner = pack.manifest, entry = inner.entries[0];
    if (inner.originDeviceId !== m.nativeSenderDeviceId || inner.entries.length !== 1 || entry.op !== 'upsert') {
      throw new Error('正文 ZIP 实验只接受同一发送设备的一篇普通笔记。');
    }
    path = entry.path;
    bytes = await pack.zip.file(entry.payload).async('uint8array');
    if (bytes.byteLength > MAX_NOTE) throw new Error('笔记正文超过 2 MiB。');
  }
  assertMarkdownDestination(path, {});
  const doc = inventory.doc, record = doc.files[0];
  if (doc.files.length !== 1 || record.path !== path || record.size !== bytes.byteLength || record.sha256 !== await sha256(bytes)) {
    throw new Error('签名同步清单与 Markdown 正文不匹配。');
  }
  const basic = readBasicInfo(doc);
  return {path, text: new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes),
    syncRecord: {path, sha256: record.sha256, ...basic},
    sharedRecord: inventory.shared, sharedIdentity: inventory.identity,
    originalContent, contentBytes: originalContent ? bytes : null};
}

async function contentArchive(bytes, local) {
  const packId = await sha256(bytes);
  const manifest = {
    format: 'vaultrelay.content.v2', vaultGroupId: TEST_BASIC.groupId,
    originDeviceId: local.deviceId, originName: TEST_SHARED_IDENTITY.name, originSeq: 1,
    packId, createdAtUtc: '1980-01-01T00:00:00.000Z',
    entries: [{path: NOTE, versionId: packId + ':0001', parentVersionId: null,
      eventAtUtc: '1980-01-01T00:00:00.000Z', baseSha256: null,
      op: 'upsert', size: bytes.byteLength, sha256: packId, payload: 'files/0001.bin'}],
  };
  const zip = new Zip(), options = {date: new Date(1980, 0, 1), createFolders: false};
  zip.file('vaultrelay-content.json', JSON.stringify(manifest), options);
  zip.file('files/0001.bin', bytes, options);
  return zip.generateAsync({type: 'uint8array', compression: 'DEFLATE', compressionOptions: {level: 3}});
}

module.exports = class MarkdownTransferExperiment extends Plugin {
  async onload() {
    const stored = await this.loadData();
    this.data = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.zip';
    picker.hidden = true;
    document.body.appendChild(picker);
    this.register(() => picker.remove());
    this.registerDomEvent(picker, 'change', () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (file) void this.run(() => this.importArchive(file));
    });

    this.addCommand({
      id: 'export-markdown-change',
      name: 'ZIP 实验：导出笔记变更',
      callback: () => void this.run(() => this.exportArchive()),
    });
    this.addCommand({
      id: 'open-baidu-drive',
      name: 'ZIP 实验：打开百度网盘上传或下载',
      callback: () => window.open('https://pan.baidu.com/disk/main', '_blank', 'noopener,noreferrer'),
    });
    this.addCommand({
      id: 'import-markdown-change',
      name: 'ZIP 实验：选择下载的 ZIP 并直接导入',
      callback: () => picker.click(),
    });
  }

  async run(action) {
    if (this.busy) {
      new Notice('上一次操作还在进行。');
      return;
    }
    this.busy = true;
    try {
      new Notice(await action());
    } catch (error) {
      new Notice(`ZIP 实验失败：${error.message}`);
    } finally {
      this.busy = false;
    }
  }

  async exportArchive() {
    const vault = this.app.vault;
    const note = vault.getAbstractFileByPath(NOTE);
    if (!(note instanceof TFile)) throw new Error(`请在知识库根目录创建 ${NOTE}`);
    const text = await vault.read(note);
    const bytes = new TextEncoder().encode(text);
    if (bytes.byteLength > MAX_NOTE) throw new Error('笔记正文超过 2 MiB。');
    const local = await this.signedExperimentIdentity();
    const basic = {...TEST_BASIC, deviceId: local.deviceId};
    const records = [{path: NOTE, size: bytes.byteLength, sha256: await sha256(bytes), mtimeMs: null, versionId: null, knownOp: null}];
    const inventory = {
      format: 'vaultrelay.vault-inventory.v1', schema: 1, ...basic,
      createdAt: '1980-01-01T00:00:00.000Z', vaultName: 'Markdown Note Relay experiment',
      fileCount: 1, totalBytes: bytes.byteLength,
      contentFingerprint: await OriginalSyncReader.fingerprint(records), files: records, errors: [],
      deviceIdentity: {id: local.publicId, name: TEST_SHARED_IDENTITY.name},
      sharedBasic: {...TEST_SHARED_BASIC, deviceId: local.deviceId},
    };
    const inventoryBytes = new TextEncoder().encode(JSON.stringify(inventory));
    // Preserve the already-tested empty-note path; the unchanged original reader rejects empty ZIP payloads.
    const contentPath = bytes.byteLength ? CONTENT : 'content/' + NOTE;
    const packedContent = bytes.byteLength ? await contentArchive(bytes, local) : bytes;
    const manifest = {
      format: 'vault-relay-transport-envelope', schema: 1, groupId: TEST_BASIC.groupId,
      bundleId: 'br-markdown-note-relay-experiment', createdAt: '1980-01-01T00:00:00.000Z',
      nativeSenderDeviceId: local.deviceId, transportDeviceId: local.deviceId,
      files: [{path: contentPath, bytes: packedContent.byteLength, sha256: await sha256(packedContent)}],
      syncInventory: {path: SYNC, bytes: inventoryBytes.byteLength, sha256: await sha256(inventoryBytes), sequence: 1, previous: null},
    };
    const existing = vault.getAbstractFileByPath(TRANSFER);
    if (existing && !(existing instanceof TFile)) throw new Error(`${TRANSFER} 已被文件夹占用。`);
    if (existing) {
      const old = new Uint8Array(await vault.readBinary(existing));
      try {
        const {m, files} = OriginalEnvelope.acceptedManifest(old, TEST_BASIC.groupId);
        const {deviceSignature, ...body} = m;
        if (JSON.stringify(body) === JSON.stringify(manifest) &&
            files.get(SYNC)?.every((value, i) => value === inventoryBytes[i]) &&
            files.get(SYNC)?.byteLength === inventoryBytes.byteLength &&
            files.get(contentPath)?.byteLength === packedContent.byteLength &&
            files.get(contentPath)?.every((value, i) => value === packedContent[i])) {
          await readSignedArchive(old);
          return '正文没有变化，沿用上次导出文件。';
        }
      } catch (_) { /* A previous experiment archive is replaced by a new valid export. */ }
    }
    await OriginalEnvelope.signEnvelope({data: {v73Identity: local}}, manifest);
    const raw = OriginalEnvelope.zipEncode([
      {name: PACKAGE, data: new TextEncoder().encode(JSON.stringify(manifest))},
      {name: contentPath, data: packedContent}, {name: SYNC, data: inventoryBytes},
    ]);
    if (raw.byteLength > MAX_ARCHIVE) throw new Error('ZIP 文件超过 4 MiB。');
    const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    if (existing) await vault.modifyBinary(existing, buffer);
    else await vault.createBinary(TRANSFER, buffer);
    return `已导出 ${TRANSFER}，可以上传。`;
  }

  async signedExperimentIdentity() {
    if (this.data.signedIdentityExperiment) {
      const saved = this.data.signedIdentityExperiment;
      const parsed = await OriginalEnvelope.readIdentity(saved.publicId, TEST_BASIC.groupId);
      if (parsed.card.deviceId !== saved.deviceId) throw new Error('签名实验设备身份不一致。');
      return saved;
    }
    if (!this._signedIdentityTask) {
      this._signedIdentityTask = (async () => {
        const local = await OriginalEnvelope.createIdentity();
        const next = {...this.data, signedIdentityExperiment: local};
        await this.saveData(next);
        this.data = next;
        return local;
      })();
    }
    try { return await this._signedIdentityTask; }
    finally { this._signedIdentityTask = null; }
  }

  async importArchive(file) {
    if (!/\.zip$/i.test(file.name)) throw new Error('请选择 ZIP 文件。');
    if (file.size > MAX_ARCHIVE) throw new Error('ZIP 文件超过 4 MiB。');
    const {path, text, syncRecord, sharedRecord, sharedIdentity, originalContent, contentBytes} = await readNoteArchive(await file.arrayBuffer());
    const changed = originalContent ? await this.writeOriginalMarkdown(path, contentBytes) : await this.writeMarkdown(path, text);
    if (syncRecord && ['path', 'sha256', ...BASIC_FIELDS].some(field =>
        this.data.lastImportedSync?.[field] !== syncRecord[field])) {
      const next = {...this.data, lastImportedSync: syncRecord};
      try {
        await this.saveData(next);
        this.data = next;
      } catch (error) {
        throw new Error(`笔记已处理，但同步测试记录未保存：${error.message}`);
      }
    }
    if (sharedRecord) await this.recordSharedInfo(sharedRecord, sharedIdentity);
    return changed ? `已导入 ${path}。` : '正文相同，已跳过。';
  }

  async recordSharedInfo(record, identity = TEST_SHARED_IDENTITY) {
    const previous = this.data.sharedInfoExperiment;
    const data = previous ? JSON.parse(JSON.stringify(previous)) : {groupId: TEST_BASIC.groupId, deviceId: TEST_RECEIVER};
    if (data.groupId !== TEST_BASIC.groupId || data.deviceId !== TEST_RECEIVER) {
      throw new Error('笔记已处理，但公共资料实验记录的固定接收身份不匹配。');
    }
    const context = {data, engine: {state: {deviceId: TEST_RECEIVER}}};
    const save = async () => {
      const rollback = OriginalSharedInfo.updateGroup(context, record);
      try {
        if (JSON.stringify(data) === JSON.stringify(this.data.sharedInfoExperiment)) return;
        const next = {...this.data, sharedInfoExperiment: data};
        await this.saveData(next);
        this.data = next;
      } catch (error) {
        rollback();
        throw error;
      }
    };
    try {
      await OriginalSharedInfo.discover(context, identity, identity.name, save);
    } catch (error) {
      throw new Error(`笔记已处理，但公共资料实验记录未保存：${error.message}`);
    }
  }

  async writeOriginalMarkdown(path, bytes) {
    const vault = this.app.vault;
    assertMarkdownDestination(path, vault);
    const parent = path.split('/').slice(0, -1).join('/');
    if (parent && !vault.getAbstractFileByPath(parent)) throw new Error('Parent folder does not exist');
    const existing = vault.getAbstractFileByPath(path);
    if (existing && !(existing instanceof TFile)) throw new Error(`${path} 已被文件夹占用。`);
    if (existing && await sha256(new Uint8Array(await vault.readBinary(existing))) === await sha256(bytes)) return false;
    const written = existing ? await OriginalContent.modify(vault, existing, bytes) : await OriginalContent.create(vault, path, bytes);
    if (await sha256(new Uint8Array(await vault.readBinary(written))) !== await sha256(bytes)) {
      throw new Error('正文已处理，但写入后 SHA-256 校验失败。');
    }
    return true;
  }

  async writeMarkdown(path, text) {
    const vault = this.app.vault;
    assertMarkdownDestination(path, vault);
    const existing = vault.getAbstractFileByPath(path);
    if (!existing) {
      await vault.create(path, text);
      return true;
    }
    if (!(existing instanceof TFile)) throw new Error(`${path} 已被文件夹占用。`);
    if (await vault.read(existing) === text) return false;
    await vault.modify(existing, text);
    return true;
  }
};
