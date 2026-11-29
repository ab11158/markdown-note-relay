# Markdown Note Relay

Move the latest text of one designated note between vaults, using a ZIP containing that Markdown note. This is suitable for a handoff note that you update on one device and then read or continue editing on another.

1. In the source vault, create `Vault Relay MD 实验.md` at the root.
2. Open the command palette and run `ZIP 实验：导出笔记变更`. The command writes `Vault Relay MD 实验-传输.zip` to the vault root when the source text has changed. The ZIP contains only `Vault Relay MD 实验.md`, with its full Markdown text.
3. Copy the ZIP to the other device using your usual file transfer method. `ZIP 实验：打开百度网盘上传或下载` opens Baidu Netdisk, where you can upload or download the ZIP yourself.
4. In the receiving vault, run `ZIP 实验：选择下载的 ZIP 并直接导入` and select the downloaded ZIP. Import uses the Markdown member's relative path within the current vault. Normal exports still contain `Vault Relay MD 实验.md`. Missing notes are created; existing text is replaced when it differs. Identical text is skipped. Keep any local edits you want to preserve before importing.

The plugin handles one note and its text, up to 2 MiB, in an archive up to 4 MiB. Image files and other attachments are transferred separately. The optional Baidu Netdisk command opens the site in a browser. The plugin does not connect to a cloud API or upload notes itself. The import command reads only the ZIP that you select through the system file picker. A ZIP must contain exactly one Markdown file, without explicit directory entries. For a nested note, its parent folder must already exist in the receiving vault. The importer rejects absolute paths, traversal, hidden path components, ambiguous platform names and the current vault's configuration directory, including plugin directories. There is no review dialog; selecting a valid ZIP applies the update directly.

Version 0.1.0 used plain Markdown files. Version 0.2.0 used a ZIP and a fixed destination. Version 0.3.0 selects the destination from the ZIP member's relative path; the fixed-note export is unchanged. To exercise the new behavior, rename the one Markdown member inside an exported ZIP to `欢迎2.md` and import it. For a nested-path test, create `课程` in the receiving vault and use the member path `课程/笔记.md`. Do not add other files or explicit directory entries to the ZIP. No sync inventory, package metadata, scanner or review UI is included in this step.

Build with `node scripts/build.cjs`; test with `node tests/run.cjs`. The bundled JSZip 3.10.1 dependency is the same modified build used by Vault Relay Mix 8.7.5. Its script-element scheduler fallbacks were removed, with timer fallbacks retained. Third-party notices are in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

See [LICENSE](LICENSE) for the terms of use.
