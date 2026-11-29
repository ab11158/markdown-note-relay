# Markdown Note Relay experiment

- This is a separate repository and community entry from Vault Relay Mix. Do not modify Vault Relay Mix as part of this experiment.
- The user reported that the formal review of 0.1.0 passed. Treat this as the plain Markdown baseline; preview scan completion is not proof of formal approval.
- Version 0.2.0 changes the transfer to a ZIP containing the same fixed note, retaining direct import, same-note updates, and identical-content skips. Do not add review UI, directory scanning, or other sync behavior to this step.
- Keep both transfer and note destinations fixed. Archive paths must not control destination paths. The unchanged writeMarkdown method is the comparison baseline.
- Build with `node scripts/build.cjs`, run `node tests/run.cjs` and `node --check main.js`, then verify that release attachments match committed files.
- Release 0.2.0 on the same new entry only after local checks pass. Wait for its formal report before adding another experimental behavior.
