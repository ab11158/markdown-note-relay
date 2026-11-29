# Markdown Note Relay 0.2.0

Version 0.1.0 transferred one fixed note as a plain Markdown file. Version 0.2.0 transfers the same note in a ZIP. Selecting the downloaded ZIP imports its text directly. Missing notes are created, existing text is replaced when it differs, and identical text is skipped.

The optional Baidu Netdisk browser link and fixed receiving note are unchanged. The command IDs are preserved. There is no directory scanner or review screen. The payload archive contains only the fixed Markdown note, with no package metadata file. ZIPs cannot set an import destination.

The ZIP dependency is JSZip 3.10.1, using the same dependency build already bundled with Vault Relay Mix 8.7.5. Notices and local dependency modifications are documented in THIRD_PARTY_LICENSES.md.

The user reported that the formal Obsidian review of 0.1.0 passed. A formal review of this release is still required. No result from a branch preview is counted as a formal result. This experiment compares plain Markdown against a ZIP of the same note; it does not yet establish which part of the full Vault Relay Mix code triggered its report.

Validation: `node --check main.js` and `node tests/run.cjs` pass. Tests exercise the built installation file in desktop and mobile-like environments, including import creation and updates, unchanged-content skips, export updates, malformed/oversized ZIPs, unexpected members and paths, BOM/line-break preservation, and the file-picker callback. The build reproduces main.js. Physical-device operation and the formal community report remain to be checked.
