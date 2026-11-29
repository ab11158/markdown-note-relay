# Markdown Note Relay

Current experiment: **0.10.0 — original inner content-ZIP reader and actual Obsidian note writer**. The user reported no red Error in the formal release scans through 0.9.0. Version 0.10.0 awaits its own formal scan. Passing one step does not establish the full production plugin's detection rule or directory listing status.

This independent experimental plugin transfers the full text of one designated Markdown note. Each release adds a bounded piece of original Vault Relay Mix code to investigate its review report. The production Vault Relay Mix repository is untouched.

## What 0.10.0 adds

This release adds unchanged Vault Relay Mix 8.7.5 excerpts: the mobile-core content-manifest validator, `MobileEngine.checkedPack`, the shared `VR761Vault` create/modify/folders unit and its original receiving-vault configuration-directory guard. It retains the earlier original inventory reader, public-info registration and outer-envelope identity/signature units. [ORIGINAL-SYNC-SOURCE.json](ORIGINAL-SYNC-SOURCE.json) records all **35 unchanged excerpts** and their source locations/hashes.

New nonempty exports contain a signed STORE outer ZIP with three members:

```text
vaultrelay-package.json
content/notes.zip
sync-inventory.json
```

The DEFLATE inner `content/notes.zip` contains:

```text
vaultrelay-content.json
files/0001.bin
```

The inner manifest uses the original `vaultrelay.content.v2` schema and identifies the Markdown destination, payload, byte count and SHA-256. A fixture builder creates this one-note inner package. On import the unchanged original reader validates it, the wrapper requires its sender/group and one upsert to match the signed outer inventory, then the actual original writer creates or replaces the Markdown note through Obsidian's vault APIs. Written bytes are checked afterward. Identical existing content skips writing.

The original mobile reader is exercised on simulated desktop and mobile hosts. This does not include the separate Windows `readPack`/Node filesystem implementation or the full sync engine's plan/history/backup behavior. Only valid UTF-8 Markdown is accepted by the plugin, although the unchanged writer also contains its original binary fallback branches.

**Empty-note exception approved by the user:** the unchanged original reader rejects zero-byte ZIP payloads because bundled JSZip does not expose the `uncompressedSize` field it checks for these entries. Empty-note exports therefore keep the working 0.9.0 signed direct-MD route (`content/Vault Relay MD 实验.md`) and earlier Markdown writer. The original reader is not silently modified. Nonempty new notes exercise the nested-content route. Both empty round-trip/reuse and the original reader's empty-entry rejection have regression coverage.

## Retained identity and shared-info experiment

On first export, original code generates an isolated ECDSA P-256/RSA-OAEP 2048-bit test identity and persists it under `signedIdentityExperiment` using `Plugin.saveData`. The outer manifest is signed; the inventory carries the public ID. Private keys stay in this plugin's data and are never exported. RSA key generation exercises the original identity format; Markdown content is not encrypted.

The original envelope/inventory/signature checks run before note writes or registration. The signed path requires a verified identity. Original public-info units receive that identity but save results only under the isolated `sharedInfoExperiment` context. They do not change actual local identity, group binding, trust, permissions or cloud settings. Discovery does not grant trust, and directory values remain unused strings.

A signature establishes consistency with the supplied public key and possession of the signing key; it does not establish human identity or trusted-device status. The group, names, package ID, sequence and 1980 fixture date are not a real freshness/history protocol. This release does not add real group joining, permission checks, restricted-note encryption, history/conflict decisions, backups, deleting, scanning, external filesystem access or review UI. Those full production paths remain separate experiments.

## Use

1. In the source vault, create `Vault Relay MD 实验.md` at the root.
2. Run `ZIP 实验：导出笔记变更`. The plugin writes `Vault Relay MD 实验-传输.zip` to the vault root and reuses an identical previously verified archive.
3. Transfer that ZIP to the receiving device. The optional `ZIP 实验：打开百度网盘上传或下载` opens Baidu Netdisk in a browser; upload and download are manual, with no cloud API.
4. In the receiving vault, run `ZIP 实验：选择下载的 ZIP 并直接导入`, then select the ZIP. A missing note is created; different same-path text is replaced; identical content is skipped. There is no review dialog, so preserve local edits before importing.
5. After successful note processing, verified path/digest/whitelisted identity metadata are saved as `lastImportedSync`, followed by a separate save of changed isolated shared info. Other local settings are preserved. A later settings failure reports the partial outcome; retry can finish without rewriting identical notes.

Only the selected ZIP is read. Limits remain one Markdown note up to 2 MiB, an outer archive up to 4 MiB and each experiment manifest/inventory up to 16 KiB. A bounded inner preflight preserves these experiment limits before the original parser runs. The outer codec requires STORE; the new inner content ZIP supports DEFLATE. Earlier experiment ZIP imports retain their tested behavior, including the synthetic 0.8.0 fixture path and signed direct-MD 0.9.0 path.

Nested destination parents must already exist, preserving the experiment's prior behavior. Absolute paths, traversal, hidden components, ambiguous platform names, non-Markdown targets and current-vault configuration/plugin directories are rejected. The original writer rechecks the receiving vault's actual configuration directory. Received manifests are parsed in memory; packages cannot choose a settings destination or replace arbitrary settings fields.

If writing fails, the plugin does not record successful sync metadata. If the write happened but indexing or post-write hash verification failed, the message reports that state; it does not claim rollback or silently mark the import successful.

## Experiment history

| Version | Added behavior |
| --- | --- |
| 0.1.0 | Plain Markdown transfer |
| 0.2.0 | ZIP with one note and a fixed destination |
| 0.3.0 | Destination from the ZIP member's relative path |
| 0.4.0 | Minimal in-memory path/hash sync inventory |
| 0.5.0 | Verified path/hash persisted through `saveData` |
| 0.6.0 | Synthetic group/device IDs and names as inert metadata |
| 0.7.0 | Actual original inventory parser and fingerprint helpers |
| 0.8.0 | Actual original public-info parsing/registration with a synthetic identity boundary |
| 0.9.0 | Actual original outer ZIP/inventory-envelope verification and real test signatures |
| 0.10.0 | Actual original inner content reader and vault writer for nonempty notes |

## Validation and provenance

Build with `node scripts/build.cjs`; syntax-check with `node --check main.js`; test with `node tests/run.cjs`. Before release, compare all excerpts with the recorded original release using `node scripts/check-original.cjs <path-to-recorded-8.7.5-main.js>`.

Tests execute the built bundle on simulated desktop/mobile hosts. They cover nested-content export/import, actual original reader/create/modify calls, signed direct-MD regressions, empty-note preservation, BOM/CRLF, identical skips, invalid inner schema/sender/group/path/size/hash/operation/members, private-key exclusion, invalid UTF-8, configuration changes during a write check, concurrent target appearance, write/index/hash failures and all earlier regressions. Physical-device behavior and the formal 0.10.0 scan remain to be confirmed.

Source units are in `src/original-sync-reader.js`, `src/original-shared-info.js`, `src/original-envelope.js` and `src/original-content.js`. The JSZip 3.10.1 dependency is unchanged from 0.9.0 and Vault Relay Mix 8.7.5; its script-element scheduler fallbacks were removed, with timer fallbacks retained. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) and [LICENSE](LICENSE).
