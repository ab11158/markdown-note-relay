# Markdown Note Relay

Current experiment: **0.9.0 — original outer ZIP, inventory-envelope and identity-signature verification**. The user reported that 0.8.0 also passed formal review. Version 0.9.0 awaits its own formal scan. Earlier results do not establish the full production plugin's detection rule or directory listing status.

This is an independent experimental plugin. It moves the full text of one designated Markdown note between vaults. Each release adds a bounded piece of behavior to help investigate the review report for Vault Relay Mix. The production Vault Relay Mix repository is untouched.

## What 0.9.0 adds

This release includes and invokes unchanged excerpts of Vault Relay Mix 8.7.5: the strict outer ZIP encoder/decoder and CRC checks, `acceptedManifest`, the identity-key generation/public-key reader, ECDSA envelope signing/verification and `VR606.inspectInventory`. It retains the original inventory parser and original public-info registration units added in 0.7.0 and 0.8.0. [ORIGINAL-SYNC-SOURCE.json](ORIGINAL-SYNC-SOURCE.json) records the locations and hashes of all 27 excerpts; the checks compare them against the recorded production source.

The export command creates an isolated test identity on its first use. The original code generates ECDSA P-256 signing keys and RSA-OAEP 2048-bit encryption keys, derives the device ID from the public ID and signs the outer manifest. Key material is stored only under this plugin's `signedIdentityExperiment` through `Plugin.saveData`; the private keys are not included in the ZIP. Later exports reuse that identity. RSA keys are generated to exercise the original identity format; this experiment does not encrypt the Markdown content.

New ZIPs contain exactly these three members:

```text
vaultrelay-package.json
content/Vault Relay MD 实验.md
sync-inventory.json
```

The outer manifest uses the original `vault-relay-transport-envelope` schema, a body size/digest, inventory size/digest/sequence and an ECDSA signature. The inventory uses the original `vaultrelay.vault-inventory.v1` schema, the generated sender's public identity and `sharedBasic`. Imports run the original envelope/inventory/signature checks before any note write or registration. The experiment also restricts the payload to one Markdown note and requires a verified identity, rejecting the original verifier's unsigned legacy fallback on this new signed path.

The original shared-info units receive the verified identity instead of the synthetic identity used in 0.8.0. Their registration, group-name and directory results still go only into the isolated `sharedInfoExperiment` object with a fixed synthetic receiving identity. They preserve actual local identity, group binding, trust, permissions and cloud settings. Discovery does not grant trust. Directory values remain strings; no directory is scanned or opened using them.

Signature verification establishes consistency with the supplied public key and possession of the signing key. It does not establish human identity or trusted-device status. Group ID, names, package ID, sequence 1 and the date `1980-01-01T00:00:00.000Z` are test fixtures. This experiment has no functioning freshness/history protocol or real group joining. It places direct Markdown under `content/`, rather than a production inner content ZIP, so it does not exercise the full production nested-content extraction/write pipeline, restricted-note encryption, permissions, review UI or filesystem scanning.

## Use

1. In the source vault, create `Vault Relay MD 实验.md` at the root.
2. Run `ZIP 实验：导出笔记变更`. The plugin saves its isolated test identity on first export and writes `Vault Relay MD 实验-传输.zip` to the vault root. If the prior signed archive has identical content and passes verification, it is reused.
3. Copy that ZIP to the receiving device. The optional `ZIP 实验：打开百度网盘上传或下载` command opens Baidu Netdisk in a browser; upload and download are manual. No cloud API is used.
4. In the receiving vault, run `ZIP 实验：选择下载的 ZIP 并直接导入` and select the ZIP. A valid missing note is created; differing text at the same path is replaced; identical text is skipped. There is no review dialog, so preserve any local edits before importing.
5. Successful note processing saves the verified path, digest and whitelisted identity metadata under `lastImportedSync`, then saves changed isolated shared-info results separately. Actual local settings are preserved. If either settings save fails after note processing, the message reports the partial outcome; retry can finish without rewriting identical text.

Only the selected ZIP is read. Markdown text is limited to 2 MiB, the archive to 4 MiB and each experiment JSON manifest/inventory to 16 KiB. The new outer format uses the original strict STORE ZIP codec; compressed outer envelopes are rejected. Existing earlier experiment ZIP imports retain their tested behavior, including the explicitly synthetic 0.8.0 fixture path; they do not acquire signature authentication retroactively.

Signed Markdown destinations are derived by removing `content/` from the declared payload path, then applying the existing Markdown path checks. Nested parent folders must already exist. Absolute paths, traversal, hidden path components, ambiguous platform names and configuration/plugin directories are rejected. Immediately before a note write, the current vault's actual `configDir` is checked again. Writes continue to use only the existing Obsidian vault APIs. Received inventories are parsed in memory; a package cannot select a plugin-settings destination or replace arbitrary settings fields.

## Experiment history

| Version | Added behavior |
| --- | --- |
| 0.1.0 | Plain Markdown transfer |
| 0.2.0 | ZIP containing one note, fixed destination |
| 0.3.0 | Markdown destination from the selected ZIP member's relative path |
| 0.4.0 | Minimal in-memory path/SHA-256 sync inventory |
| 0.5.0 | Verified path/digest saved via `Plugin.saveData` |
| 0.6.0 | Fixed synthetic group/device IDs and names as inert saved metadata |
| 0.7.0 | Actual original inventory parser, validation and fingerprint helpers |
| 0.8.0 | Actual original public-info parsing/registration with an explicit synthetic identity at the unit boundary |
| 0.9.0 | Actual original outer ZIP/envelope/inventory verification and real test identity signatures |

The user reported no red Error in the formal scans through 0.8.0. Passing an individual step does not establish that all later combinations will pass or that the full plugin's report is a false positive.

## Validation and source provenance

Build with `node scripts/build.cjs`; syntax-check with `node --check main.js`; test with `node tests/run.cjs`. Before release, run `node scripts/check-original.cjs <path-to-recorded-8.7.5-main.js>` to compare all excerpts against the original source. Source units are in [src/original-sync-reader.js](src/original-sync-reader.js), [src/original-shared-info.js](src/original-shared-info.js) and [src/original-envelope.js](src/original-envelope.js).

The built-bundle tests simulate desktop and mobile environments and cover signed export/import, identity persistence/reload, unchanged-archive reuse, private-key exclusion, tampered manifests/body/inventory/signatures, malformed public IDs, ZIP CRC/path/compression checks, configuration-directory protection, save failures and all earlier regressions. These are automated simulations; physical-device behavior and the formal 0.9.0 community scan remain to be confirmed.

The bundled JSZip 3.10.1 build is unchanged from the prior experiment and Vault Relay Mix 8.7.5. Its script-element scheduler fallbacks were removed, with timer fallbacks retained. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) and [LICENSE](LICENSE).
