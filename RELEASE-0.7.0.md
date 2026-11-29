# Markdown Note Relay 0.7.0

This experiment now executes the original sync inventory reader from Vault Relay Mix 8.7.5. Version 0.6.0 used a simplified identity reader, so its successful formal scan did not test the original implementation.

The unchanged source excerpts include createVaultComparison's parse, validate, checkRecord, fingerprint and supporting group/device/path/hash checks. Their source commit, original line locations and SHA-256 digests are recorded in ORIGINAL-SYNC-SOURCE.json. scripts/check-original.cjs checks that the excerpts remain unchanged and can compare them with the recorded full-plugin source. The new module is built into the installed main.js and is invoked for new-format inventories.

New exports use the original vaultrelay.vault-inventory.v1 structure: schema, groupId, deviceId, vaultName, fixed fixture createdAt, fileCount, totalBytes, file records, errors and contentFingerprint. IDs and short names remain the same fixed synthetic test values. A file record includes path, byte size, SHA-256, null mtimeMs/versionId/knownOp. A fixed fixture date retains deterministic exports; it does not establish freshness.

Import runs the original parser, then retains the experiment's stricter single-Markdown-member/path/body checks and the existing whitelisted lastImportedSync saveData/loadData flow. No received JSON is extracted to a file. Legacy experiment inventories and note-only ZIPs retain their tested behavior. The 16 KiB experiment inventory bound remains; the original parser's own 8 MiB bound is also exercised in direct unit checks.

This is the original inventory/ID reader, not the full signed envelope or public-settings pipeline. VR606.inspectInventory, VRSharedInfo.parsePublic, signatures, public device cards, device/group registration, trust, permissions and upload/download setting updates are not included. Fixed IDs do not change local identity or grant trust. Commands, Markdown writer, existing settings persistence and JSZip dependency remain unchanged. The production Vault Relay Mix plugin is untouched.

The user confirmed that formal reports through 0.6.0 had no red Error. Formal review of 0.7.0 is pending; local tests do not establish approval or the exact scan rule.

Validation: deterministic build, syntax check, source-excerpt equality with the recorded 8.7.5 source, and built-bundle tests in simulated desktop/mobile environments. Tests cover original-format export/import, actual group/device validation, schema and fingerprint errors, record safety/size/order/duplicates, metadata-only changes, save/reload and invalid imports preserving notes/settings, plus all earlier regressions. Physical-device behavior and the formal scan remain to be confirmed.
