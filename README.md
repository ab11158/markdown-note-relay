# Markdown Note Relay

Move the latest text of one designated note between vaults, using an ordinary Markdown file. This is suitable for a handoff note that you update on one device and then read or continue editing on another.

1. In the source vault, create `Vault Relay MD 实验.md` at the root.
2. Open the command palette and run `纯 MD 实验：导出笔记变更`. The command writes `Vault Relay MD 实验-传输.md` to the vault root when the source text has changed. The export contains the full Markdown text.
3. Copy the export to the other device using your usual file transfer method. `纯 MD 实验：打开百度网盘上传或下载` opens Baidu Netdisk, where you can upload or download the Markdown file yourself.
4. In the receiving vault, run `纯 MD 实验：选择下载的 MD 并直接导入` and select the Markdown file. Import creates `Vault Relay MD 实验.md` if it is missing. It replaces the existing note's text if it differs. Identical text is skipped. Keep any local edits you want to preserve before importing.

The plugin handles one note and its text. Image files and other attachments are transferred separately. The optional Baidu Netdisk command opens the site in a browser. The plugin does not connect to a cloud API or upload notes itself. The import command reads only the Markdown file that you select through the system file picker.

See [LICENSE](LICENSE) for the terms of use.