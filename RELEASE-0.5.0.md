# Markdown Note Relay 0.5.0

This release adds one experimental dimension to 0.4.0: after a ZIP's note has been validated and successfully processed, the verified inventory path and SHA-256 are persisted as `lastImportedSync` via Obsidian's `Plugin.saveData`. Startup restores local settings with `Plugin.loadData`. Unchanged records are not saved again. Unrelated settings are preserved. Only those two verified fields are accepted for the record; packages cannot choose a settings destination or supply arbitrary settings.

The package format, exporter, commands, Markdown writer, path protection and JSZip dependency remain unchanged from 0.4.0. Existing 0.4.0 ZIPs can exercise this behavior. No archive is extracted into the plugin directory. The inventory file is still decoded in memory; only its verified path/digest record is saved using the plugin data API. No device/group registration, permission synchronization, direct filesystem APIs, extra payload types, scanner or review UI is added.

Rejected imports do not update settings. If saveData fails after note processing, the processed note is retained, the in-memory record stays unchanged and the error explicitly states that the sync test record was not saved. Retrying an identical note can save the record without rewriting its text.

The user reported formal review passes for 0.1.0 through 0.4.0. The formal result for 0.5.0 is pending. Local checks and branch previews do not establish formal approval or the exact detection rule; this experiment does not implement all of Vault Relay Mix's settings behavior.

Validation: reproducible build, JavaScript syntax check and built-bundle tests in simulated desktop/mobile environments. Tests cover settings save/load across reload, record updates and unchanged skips, preservation of unrelated settings, ignoring package-supplied arbitrary settings, failed saves and successful retries, rejected imports preserving notes/settings, and prior export/import/path/size/picker regressions. Physical-device behavior and formal review remain to be confirmed.
