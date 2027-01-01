# Translation verification steps

Work in the ViLocalization workspace with the game's corpus, `E/` directory, and style guide. Use the [tool guide](../../../../docs/tools.md) for text fitting or ASAR extraction.

## Source inventory and coverage

List the screens, scenes, and display paths in scope. Trace displayed text back to dialogue, choices, UI, databases, scripts or plugins, runtime text, and images. In `ENGINE.md`, record the count by occurrence, stable IDs, source hashes, speakers and scenes, and any areas the reader could not access. Include untranslated lines in the total. Keep identical text as separate occurrences when different characters say it.

Report the number of discovered entries separately from the total for fully inventoried sources. `status` measures coverage of the current corpus. Verify extraction completeness against the source inventory. Record the location and reason for skipped entries, such as identifiers, comments, or asset names. Treat inaccessible text as a gap. Use inventory rules appropriate to every source language. A Japanese-character filter alone misses text in English, Korean, Chinese, and multilingual games.

## Canary tests for each text-loading path

After verifying an identity round trip, change one recognizable entry for each way the game loads text, including paths discovered while expanding the pilot. Choose an entry with variables or markup if the source contains them. Read back the build and check it against the loader to confirm the field, key or index, language slot if applicable, and tokens. Record results for each path before translating at scale. Keep the game closed for pilot verification. Record display and variable substitution checks to revisit at the approved playtest milestone.

## Font checks before bulk translation

1. Identify the active fonts for dialogue, character names, and UI from the Vietnamese locale's styles or settings. Record file paths or asset names and the fallback chain in `ENGINE.md`.
2. Check the `cmap` against precomposed Vietnamese characters in NFC, including uppercase, lowercase, Đ, and đ, plus visible characters from the corpus, including text kept unchanged. Exclude engine control tokens. For a font atlas, check the asset's glyph table. Record missing code points by display area and confirm which font or fallback covers them before translating at scale.
3. If the game accepts names or other runtime text, prepare the same accented string in NFC and decomposed Unicode (NFD) and document it in `ENGINE.md`. Send the strings through the in-game input or loading path only at the approved playtest milestone.

## Context and dialogue review

Use the [six review passes and CLI](../../../../docs/review.md). Record voice samples, status, pacing, public and private speech, and changes after story events. Distinguish the speaker, listener and third parties. Check each reachable path with its shared lead-in and response. Never read mutually exclusive lines as consecutive dialogue or infer a player's relationship from the default. Preserve justified exceptions such as roleplay and flashbacks.

Compare nicknames, professions and landmarks with lower-case uses, menus, map labels, quest conditions, codex, inventory, achievements and gallery instructions. Flag ambiguous matches for human review. Read the Vietnamese on its own, then check idioms, agency, negation, intent, and word order against source. Review the merged text independently before looking at earlier edits. Report automated scans, manual coverage, accepted exceptions and remaining work separately. Regenerate handoff data after the last edit.

Identify speakers from nameplates, events, or face codes when there is evidence. Keep the speaker marked as unknown when uncertain. Preserve scenes, addressees, aliases, and when identities are revealed. Record story context and character profiles in `research_story.md` and `character_bible.md`. Record relationships and forms of address for each pair in `relationships.md`, with IDs or scenes as evidence. Use `STYLE_GUIDE.md` for general conventions and `glossary.tsv` for terminology.

Keep a previous game installment or reference translation supplied by the user read-only. Reuse it only when the original text, speaker, and context match. Resolve terminology conflicts in the glossary before translating. Record unresolved items in `followups.md`.

Translate dialogue as a continuous exchange. Read Vietnamese dialogue and subtitles in scene order to check responses, pacing, forms of address, and character voice. Compare each line with the original to preserve meaning, ambiguity, and emotion. Verify entries left identical to the original before finalizing. Keep speech habits and laughter that the source supports. Choose Vietnamese wording for the context and treat English writing conventions and Japanese transliterations case by case. Read neighboring entries on both sides of a batch boundary when a scene is split.

Check terminology against the glossary. Compare quantities, completion conditions, and item names between related quests, UI, and dialogue. If sources disagree, preserve each line's information and record its ID in `followups.md` for verification. Record reviewed batches or scenes in `PROGRESS.md`.

## Text fitting in the renderer

Determine whether the container is fixed, scrollable, paginated, or resizable. Measure width and line count together for titles, body text, icons, and dynamic values. Measure strings after variable substitution and with the Vietnamese font. Reducing the width may make the text too tall. If the text does not fit, shorten it while checking the meaning, paginate it, or adjust the appropriate widget within the approved scope.

Use the cell-width fitter to suggest line breaks. Use NFC, mask the engine's tokens, and rerun QA before adding a revision to `E/`. Change line breaks only when the renderer allows it and the rule is documented in `qa.json` and `ENGINE.md`. Verify actual pixel fit in the game at the approved playtest milestone.

## In-game QA, packaging, and resuming

Playtest only after every occurrence in the fully inventoried, approved scope is translated and the user has selected Yes in `SPEC.md`. This also applies to automated smoke tests and individual screen checks that open the game. If the user chose No or the choice is pending, use static QA and package verification and record that playtesting was not run. Choose approved playtests for the packaged build based on the diff, including fonts, fitting, and variables. For UI or database changes, open screens that use the edited data. For dialogue, trigger the affected scenes and test variable substitution and relevant save/load behavior. Record the scenes, build, and hash tested, along with synthetic fixtures used and what remains untested. Report text coverage, layout coverage, and play progress separately.

Package only allowlisted runtime files that changed, with the supported version and instructions for installation and rollback. Reopen the archive to check file names and CRCs or hashes. Ensure the package excludes the workspace, API keys, the original game, logs, saves, and test fixtures. During approved playtesting, test installation and restoration on a copy of the matching game version. Keep spoilers out of commit messages and release notes. Publish only when requested separately.

Record the milestone in `PROGRESS.md` with source and style guide hashes, the current batch or file, canary results, unresolved IDs, and the next batch or scene. Report these four items separately at handoff.

- **Translated in the corpus** — translated occurrences out of the total, counted from the files.
- **Language reviewed** — batches or scenes checked against the original and those still pending.
- **Playtested** — the build and screens or scenes tested. If verification was static, record whether playtesting was declined or remains pending.
- **Text sources outside the package or still awaiting inventory** — the locations or source groups and the reason.

Use **fully translated** only when the source inventory covers the requested scope and every occurrence in that scope has been translated.

When resuming, compare the source, guidance, and output. If the source or style guide changed, review the affected text again. Verify that prior results still apply before reusing them, even if file names or strings match.
