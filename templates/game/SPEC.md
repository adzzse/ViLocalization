# Vietnamese localization spec — \<game and version>

## Survey

- **Game engine** — \<engine name, version, and where the game loads text>
- **Desktop runtime** — \<runtime or platform, version if known, and installation path>
- **Original text to translate** — \<source language and evidence>
- **Existing game languages** — \<available languages and the quality of reference text if it affects the translation>
- **Scope** — \<dialogue, UI, subtitles, images, or other categories. Record any material outside the scope or still to be inventoried.>

## Feasibility and language slot

- **Assessment** — \<feasible, needs verification, or blocked. Summarize evidence about extraction, rebuilding, fonts, or engine limits.>
- **How to add Vietnamese** — \<add a `Tiếng Việt` language slot, specify a slot to replace, or document what else needs testing>
- **Rationale and impact** — \<whether the game supports adding slots, which language would be replaced, if any, and which effects on UI and save/load need testing>

## Workflow

1. **Prepare sources manually.** Create a project with `init`, back up the source, and verify the hash. Record engine extraction commands in `ENGINE.md` and verify an unchanged rebuild. Run `batch` to populate `B/`. If there is dialogue, run `export-dialogue` to produce `dialogue.source.txt`.
2. **Get spec approval.** Send `SPEC.md` and the source text export to the user. Wait for approval before translating the pilot or writing translations to `E/`.
3. **Hand off translation to the agent.** Give the agent the corpus, the batches to work on, and the style guide. Settle forms of address and terminology, and test each text-loading path before bulk translation. The agent writes translations by ID to `E/` and checks meaning, terminology, and technical tokens.
4. **Rebuild and package.** Run `check` followed by `finalize` to produce `final.json` and `dialogue.txt` for comparison. Hand off `relationships.md` alongside the dialogue export. Use the engine's writer to produce output in `build/`, read it back, and package the changed runtime files with installation and rollback instructions and the playtest status.

See the [manual workflow instructions](../../docs/workflow.md#prepare-sources-and-hand-off-to-the-agent) for commands and inputs at each step.

**Deliverable** — \<spec, pilot, or patch, with the acceptance criteria for that deliverable>

**Decisions before translation** — \<user decisions or tests still needed>
