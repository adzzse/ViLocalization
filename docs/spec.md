# Standard SPEC and Translation Preferences

Every new game uses the same [Vietnamese template](../templates/game/SPEC.md). Its six sections, subheadings, row labels, order, choice letters, recommendation markers and approval lines belong to the renderer. Fill the data in `spec.json`. Never retype the Markdown or invent a different presentation for chat. See the [worked input](../examples/flat-json/spec-input.json) or run `npm run demo` to generate a sample.

## Shared defaults

`init` copies [translation-preferences.json](../translation-preferences.json) into the project's `spec.json` under `preferences`. Edit the shared file for future projects and the snapshot for a game-specific proposal. Changes to global defaults do not rewrite prior approvals. The latest explicit user request takes priority, followed by approved project decisions, shared preferences and agent suggestions. Seek approval for changed scope or delivery choices. Shared preferences never grant permission to open a game, change Preferences UI, install, or publish.

Keep `review` at `standard` by default. Offer `basic` for a limited pass and `deep` for a second independent full read and deeper editing. Use `reviewReason` to explain a project-specific recommendation. Always include the method for adding Vietnamese, playtesting (default No), and backup with installation (default Yes). The renderer supplies both Yes/No questions and their default recommendations. Use `playtestReason` and `installReason` for project-specific reasons. These recommendations leave both decisions pending until approval.

## Prepare and present

Run commands from the repository root. Replace P with a project directory prepared using [the project workflow](workflow.md). Extract the source and verify the round trip before presenting the proposal. For a legacy project, keep the existing approved SPEC on resume. Use `node scripts/workflow.mjs spec-init P` only when preparing a fresh proposal for a project without spec.json. It refuses to replace an existing data file. Transfer the old decisions into the proposal and retain their evidence.

1. Fill all `fields` with short single-line Vietnamese text. Keep every row. Use “Không áp dụng” with a reason for inapplicable items and “Chưa xác minh” with the missing evidence for unknowns. Summarize the premise in three to five spoiler-light sentences when supported. Explain branching, register and language complexity. Give the source language, alternatives and rationale.
2. The renderer counts nonblank corpus IDs, exact repeated sources after the first, Unicode code points, detected tokens, distinct speaker codes and scenes, and existing nonempty vi values. These are inventory indicators. Confirm the meaning of inherited vi values and unextracted sources separately. Add `inventory` rows as [group, nonnegative count or null, status]. Detail rows do not increase the total. Identify menus, names, items, skills, quests, journals, generated notices, subtitles and embedded text when relevant. Label overlapping counts, exclusions and unknowns.
3. For a reference translation, give coverage, sample size, scenes, pass ratio, meaning, naturalness, voice, terminology, technical defects, example and reuse recommendation. Avoid extrapolating a small sample. Document loading, fonts, readback, fallback, restarts, UI and save effects. Use `risks` rows [risk, severity, mitigation]. Keep commands and hashes in ENGINE.md.
4. Adjust the proposed policy to the game's setting. In `examples`, cite a few names, roles, idioms or source IDs. Do not start translating the pilot. Distinguish configurable roles from defaults. Account for gender, aliases, honorifics, units, money, dates, sound effects, wordplay and terms players need to look up. Keep routine technical decisions with the agent.
5. Fill `questions.scope`, `questions.locale` and `questions.style`. Each needs `reason` explaining the recommendation, at least two distinct `options` in letter order and one lowercase `recommend` letter. Where only one method is feasible, offer deferring that change or limiting the scope instead of inventing support. Explain how to enable Vietnamese for each locale option, including any replaced language, settings changes and fallback. Review, playtest and backup with installation are generated automatically.
6. Leave unrelated conditional questions null. Use the same question structure for applicable keys below. The renderer fixes their order. Ask only about choices that materially affect the user. Do not ask again about preferences already settled for this game.

| Key | When to include |
| --- | --- |
| source | Multiple credible source languages |
| existing | Existing localization. Offer repair, retranslation or filling gaps as appropriate |
| previous | Reusing a prior version or installment |
| names | Ambiguous names, factions, skills or geography |
| address | Configurable roles or competing address conventions |
| honorifics | Meaningful cultural suffixes, ranks or forms of address |
| tone | A choice about register or directness |
| media | Embedded image or video text with a feasible translation path |
| replace | Reusing a locale. Name the affected language and consequences |
| ui | Any proposed addition of a Vietnamese UI option. Supply exactly two outcomes, first Yes then No. The CLI adds the labels |

```sh
node scripts/workflow.mjs spec-render P
node scripts/workflow.mjs spec-check P
```

Only present a passing proposal. Link SPEC.md and dialogue.source.txt, or the batch list if there is no dialogue. Paste the decoded `presentation` Markdown returned by spec-check directly into chat. Keep the table, order, option text and reasons intact. Do not paste raw JSON. The file and table use the same question numbers. The user can reply with codes or a natural-language selection. Translate an explicit approval of recommendations into the displayed letters, applying any stated overrides. Resolve unclear decisions before recording them.

## Record approval

```sh
node scripts/workflow.mjs spec-approve P "1a 2a 3a 4b 5b 6a"
node scripts/workflow.mjs spec-check P --approved
```

The codes illustrate the six-question layout only. Use the actual choices for the current proposal. The agent records consent from the conversation. The command does not independently authenticate consent. Inspect `approved`, `level`, `playtest`, `install` and `ui`. A null or false value grants no action. Approval of a language slot alone never authorizes changing the settings screen. Record the date, scope and selected outcomes in PROGRESS.md. Carry the approved rules into STYLE_GUIDE.md, glossary.tsv, relationships.md, relationships.tsv and character_bible.md. Keep technical details in ENGINE.md.

An approved `install: true` authorizes backup and installation of the verified patch for the approved game version. Keep the game closed, verify the destination and backup before replacing files, record new paths for rollback, then verify installed hashes. If the backup cannot be verified, stop before replacement. With No, deliver the package and instructions only. Installation never authorizes launching the game or publishing the patch. Playtesting on a copy never authorizes modifying the installed game.

Check approval before the pilot and writing translations to E. The check compares the entire generated document, allowing CRLF or LF, and binds the approval to the proposal and corpus. Update spec.json and render again for changed inputs. Reconcile any earlier decisions and seek approval for the revised proposal. The renderer backs up manual Markdown changes in a sibling SPEC.manual-*.md file. Inspect the backup and transfer any intended changes to the data file. Never edit generated approval or hash fields manually.

The [review workflow](review.md) reports the chosen level and remaining evidence. Keep the same project snapshot for handoff. For a legacy project without spec.json, continue using its existing approval and review records.
