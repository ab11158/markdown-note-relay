# Markdown Note Relay experiment

- This is a separate repository and community entry from Vault Relay Mix. Do not modify Vault Relay Mix as part of this experiment.
- The user reported that the formal review of 0.1.0 passed. Treat this as the plain Markdown baseline; preview scan completion is not proof of formal approval.
- Version 0.2.0 changes the transfer to a ZIP containing the same fixed note, retaining direct import, same-note updates, and identical-content skips. Do not add review UI, directory scanning, or other sync behavior to this step.
- In 0.2.0 both destinations were fixed; keep that version as the comparison baseline.
- Build with `node scripts/build.cjs`, run `node tests/run.cjs` and `node --check main.js`, then verify that release attachments match committed files.
- Release 0.2.0 on the same new entry only after local checks pass. Wait for its formal report before adding another experimental behavior.
- The user reported that 0.2.0 also passed formal review. ZIP plus fixed-note updates alone did not reproduce the full plugin's error; this does not establish the full detection rule.
- Version 0.3.0 changes only the import destination selection: the single Markdown ZIP member's relative path chooses the destination within the current vault. Export remains the same fixed note. No metadata file, directory scanner, review UI, or automatic parent-folder creation is added. Parent directories must already exist.
- Validate destinations at write time against the actual vault.configDir and the default .obsidian directory. Reject traversal, absolute/platform-ambiguous paths and non-Markdown destinations. Use only the Obsidian vault APIs for writes.
- Keep same-path text replacement and identical-text skipping. Verify both fixed-note regressions and dynamic root/nested paths, configured directory protection and rejected imports preserving existing data. Publish on this independent entry, then wait for its formal report.
- The user reported that 0.3.0 passed formal review. Archive-selected relative destinations alone did not reproduce the full plugin's error.
- Version 0.4.0 adds only an in-memory sync-inventory.json to the ZIP, containing the one note's relative path and SHA-256. New exports always include it. Import validates its format, path and digest before using its path for the existing Markdown write. Keep the already-supported single-note ZIP import, unchanged writeMarkdown, destination checks and UI.
- This is a minimal sync-inventory experiment, not the full Vault Relay sync schema. Do not add device/group registration, plugin-setting persistence, filesystem APIs, review UI or more payload types in this step. Do not write the received inventory into the vault or plugin directory. Check rejected inventories preserve local notes. Formal approval of this step would not prove approval of the full sync behavior.
