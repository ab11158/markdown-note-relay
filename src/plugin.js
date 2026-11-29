const { Notice, Plugin, TFile } = require('obsidian');

const NOTE = 'Vault Relay MD 实验.md';
const TRANSFER = 'Vault Relay MD 实验-传输.zip';
const MAX_NOTE = 2 * 1024 * 1024;
const MAX_ARCHIVE = 4 * 1024 * 1024;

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

async function readNoteArchive(raw) {
  if (!raw.byteLength || raw.byteLength > MAX_ARCHIVE) throw new Error('ZIP 文件过大或为空。');
  const zip = await Zip.loadAsync(raw, { createFolders: false });
  const entries = Object.values(zip.files);
  const entry = entries[0];
  if (entries.length !== 1 || !entry || entry.dir ||
      entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name) {
    throw new Error('ZIP 必须只包含一篇 Markdown 笔记。');
  }
  assertMarkdownDestination(entry.name, {});
  // Bound actual output before decoding; the member name is checked again at write time.
  const bytes = await new Promise((resolve, reject) => {
    const stream = entry.internalStream('uint8array');
    const chunks = [];
    let size = 0;
    stream.on('data', chunk => {
      size += chunk.byteLength;
      if (size > MAX_NOTE) {
        stream.pause();
        reject(new Error('笔记正文超过 2 MiB。'));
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
  return {path: entry.name, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)};
}

module.exports = class MarkdownTransferExperiment extends Plugin {
  onload() {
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
    const zip = new Zip();
    zip.file(NOTE, bytes, { date: new Date(1980, 0, 1), createFolders: false });
    const raw = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 3 } });
    const existing = vault.getAbstractFileByPath(TRANSFER);
    if (existing && !(existing instanceof TFile)) throw new Error(`${TRANSFER} 已被文件夹占用。`);
    if (existing) {
      const old = new Uint8Array(await vault.readBinary(existing));
      if (old.length === raw.length && old.every((value, i) => value === raw[i])) {
        return '正文没有变化，沿用上次导出文件。';
      }
    }
    const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    if (existing) await vault.modifyBinary(existing, buffer);
    else await vault.createBinary(TRANSFER, buffer);
    return `已导出 ${TRANSFER}，可以上传。`;
  }

  async importArchive(file) {
    if (!/\.zip$/i.test(file.name)) throw new Error('请选择 ZIP 文件。');
    if (file.size > MAX_ARCHIVE) throw new Error('ZIP 文件超过 4 MiB。');
    const {path, text} = await readNoteArchive(await file.arrayBuffer());
    const changed = await this.writeMarkdown(path, text);
    return changed ? `已导入 ${path}。` : '正文相同，已跳过。';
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
