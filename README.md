# Markdown Note Relay

Move the latest text of one designated note between vaults, using a ZIP containing that Markdown note. This is suitable for a handoff note that you update on one device and then read or continue editing on another.

1. In the source vault, create `Vault Relay MD 实验.md` at the root.
2. Open the command palette and run `ZIP 实验：导出笔记变更`. The command writes `Vault Relay MD 实验-传输.zip` to the vault root when the source text has changed. The ZIP contains only `Vault Relay MD 实验.md`, with its full Markdown text.
3. Copy the ZIP to the other device using your usual file transfer method. `ZIP 实验：打开百度网盘上传或下载` opens Baidu Netdisk, where you can upload or download the ZIP yourself.
4. In the receiving vault, run `ZIP 实验：选择下载的 ZIP 并直接导入` and select the downloaded ZIP. Import creates `Vault Relay MD 实验.md` if it is missing. It replaces the existing note's text if it differs. Identical text is skipped. Keep any local edits you want to preserve before importing.

The plugin handles one note and its text, up to 2 MiB, in an archive up to 4 MiB. Image files and other attachments are transferred separately. The optional Baidu Netdisk command opens the site in a browser. The plugin does not connect to a cloud API or upload notes itself. The import command reads only the ZIP that you select through the system file picker. A ZIP must contain only the fixed note named above. It cannot choose a different write destination. There is no review dialog; selecting a valid ZIP applies the update directly. Version 0.2.0 imports ZIP files; version 0.1.0 used plain Markdown files.

Build with `node scripts/build.cjs`; test with `node tests/run.cjs`. The bundled JSZip 3.10.1 dependency is the same modified build used by Vault Relay Mix 8.7.5. Its script-element scheduler fallbacks were removed, with timer fallbacks retained. Third-party notices are in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

See [LICENSE](LICENSE) for the terms of use.
