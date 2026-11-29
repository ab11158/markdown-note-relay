# Markdown Note Relay 0.6.0

This release adds one experimental dimension to 0.5.0: new sync inventories contain groupId, deviceId, deviceShortName and groupShortName. Export uses documented fixed synthetic values whose syntax matches the corresponding Vault Relay fields. These are test data shared by every installation, not real device identities or a functioning group.

Import validates all four fields when any is present and saves only those fields, together with the existing note path and digest, into lastImportedSync through the existing Plugin.saveData flow. Metadata-only changes update the record even when note text is identical; unchanged records still skip saving. Startup restores the record using Plugin.loadData. Local device/group settings and unrelated data are preserved. Earlier inventories without identity fields retain their existing behavior.

The IDs are inert metadata: they are not used as paths, do not authenticate a sender, grant trust, register devices, bind/switch groups or change the receiver's own identity. Commands, Markdown writer, path protection, single-note ZIP behavior and dependency are unchanged. No filesystem APIs, extra payload types, scanning or review UI are added. This does not implement the full Vault Relay identity or shared-settings protocol.

The user confirmed that formal reports through 0.5.0 had no red Error. Formal review of 0.6.0 is pending. Local tests and previews do not establish formal approval or reveal the exact detection rule.

Validation: reproducible build, JavaScript syntax check and built-bundle tests in simulated desktop/mobile environments. Tests cover exported field values, validation and persistence of IDs/names, metadata-only updates, reload and identical-record skips, preservation of local identity/settings, malformed or partial identity fields leaving notes/settings unchanged, and all previous ZIP/checksum/path/size/picker/settings failure/retry regressions. Physical-device behavior and formal review remain to be confirmed.
