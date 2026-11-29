const { Notice, Plugin, TFile } = require('obsidian');

const NOTE = 'Vault Relay MD 实验.md';
const TRANSFER = 'Vault Relay MD 实验-传输.md';

module.exports = class MarkdownTransferExperiment extends Plugin {
  onload() {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.md';
    picker.hidden = true;
    document.body.appendChild(picker);
    this.register(() => picker.remove());
    this.registerDomEvent(picker, 'change', () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (file) void this.run(() => this.importMarkdown(file));
    });

    this.addCommand({
      id: 'export-markdown-change',
      name: '纯 MD 实验：导出笔记变更',
      callback: () => void this.run(() => this.exportMarkdown()),
    });
    this.addCommand({
      id: 'open-baidu-drive',
      name: '纯 MD 实验：打开百度网盘上传或下载',
      callback: () => window.open('https://pan.baidu.com/disk/main', '_blank', 'noopener,noreferrer'),
    });
    this.addCommand({
      id: 'import-markdown-change',
      name: '纯 MD 实验：选择下载的 MD 并直接导入',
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
      new Notice(`纯 MD 实验失败：${error.message}`);
    } finally {
      this.busy = false;
    }
  }

  async exportMarkdown() {
    const vault = this.app.vault;
    const note = vault.getAbstractFileByPath(NOTE);
    if (!(note instanceof TFile)) throw new Error(`请在知识库根目录创建 ${NOTE}`);
    const changed = await this.writeMarkdown(TRANSFER, await vault.read(note));
    return changed ? `已导出 ${TRANSFER}，可以上传。` : '正文没有变化，沿用上次导出文件。';
  }

  async importMarkdown(file) {
    if (!/\.md$/i.test(file.name)) throw new Error('请选择 Markdown 文件。');
    const changed = await this.writeMarkdown(NOTE, await file.text());
    return changed ? `已导入 ${NOTE}。` : '正文相同，已跳过。';
  }

  async writeMarkdown(path, text) {
    // Both callers use fixed Markdown paths. A picked file cannot choose the target.
    const vault = this.app.vault;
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