# Markdown Note Relay 0.3.0

This release changes one behavior compared with 0.2.0: the single Markdown member's relative path now selects the destination within the currently open vault. Export still produces the same fixed-note ZIP. Same-path updates replace differing text and skip identical text, as before. There is no review dialog; selecting a valid ZIP applies the update directly.

Only Markdown destinations are accepted. Absolute paths, traversal, hidden path components, ambiguous platform names, the default Obsidian configuration directory and the vault's actual configured directory are rejected. Parent folders must already exist. Writes continue to use the Obsidian vault API. The ZIP dependency is unchanged. No sync inventory, payload metadata file, scanner or additional sync features are introduced.

The user reported that both 0.1.0 (plain MD) and 0.2.0 (ZIP, fixed destination) passed formal Obsidian review. This release tests archive-controlled relative destinations separately. Its formal review result is pending; local tests and branch previews do not establish formal approval or the scanner's exact detection rule.

Validation: reproducible build, JavaScript syntax check and built-bundle tests in simulated desktop and mobile environments. Checks cover previous fixed-note transfers, creation/update/identical skips, archive-selected root and nested destinations, current configured-directory protection, rejected imports preserving existing content, malformed/oversized archives, BOM and newline preservation, and the file picker. Physical-device behavior and the formal review remain to be confirmed.
