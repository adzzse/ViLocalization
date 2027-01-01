# Vietnamese localization workflow

## Workspace and milestones

Create a project with `node scripts/workflow.mjs init <slug> <source-language>`. Run commands from the repository root and pass a project directory such as `projects/my-game`. Use a separate project for each game version. Keep the original game in place and store copies of the text files, the corpus, `E/`, `build/`, and project notes in the project directory. Work only on files within the translation scope.

| Milestone | Work | Before proceeding |
| --- | --- | --- |
| Survey and spec | Identify the engine, text sources, and language slots | `SPEC.md` records the scope, feasibility, locale strategy, and translation steps |
| Extract | Assign each occurrence its own corpus ID and verify that the reader and writer round-trip the text | Record source hashes. Verify byte identity or document why the decoded result is equivalent |
| Approve the spec | Share the spec and a source dialogue transcript when available | The user approves the scope and answers the decisions in `SPEC.md` before pilot translation |
| Research | Read the game text, consult sources, and verify characters and relationships | Character profiles and `relationships.md` record evidence and open questions |
| Style guide | Document forms of address in both directions, tone, terminology, and proper names | Complete `STYLE_GUIDE.md` for the game |
| Pilot | Use one continuous scene and UI text with variables or markup. [Verify the pilot statically](#pilot-and-revision-verification) | Verify readback, tokens, and font coverage before bulk translation. Record layout cases for later verification |
| Translate | Read by scene, preserve source lines, and write JSONL by batch | Each ID has a translation. Record open questions in `followups.md` |
| QA | Follow the [language review and revision workflow](review.md), then run static text and package checks | Record the reviewed material and any display checks awaiting playtest |
| Build | Run `build` or run `finalize` followed by a custom writer | Structural QA passes, readback matches the final translations, and files outside scope are unchanged |
| Playtest and patch | If the user chose Yes in `SPEC.md`, test UI, dialogue, save/load, and subtitles on a copy after all approved content is translated | Record the playtest result or that it was skipped, plus original hashes, patch files, and rollback instructions |

Install or release only within the current request. Keep the game closed while replacing files and store backups outside the patch directory. Include only changed files and installation and restoration instructions in the patch. State the compatible game version.

## Approve the spec before translating

Follow the [fixed SPEC workflow](spec.md). `init` prepares `spec.json` with shared Translation Preferences. Populate the fields, run `spec-render` and `spec-check`, and use the generated document and chat presentation unchanged. For a new game or when expanding the scope, prepare the source and share `SPEC.md` with `dialogue.source.txt` if dialogue is available. If the game only has other types of text, share the list of source batches. Document any text you could not extract and why.

Wait for the user to approve the submitted spec before translating the pilot or writing translations to `E/`. Record the date, approved scope, language slot, and user decisions in `PROGRESS.md`. Reuse those decisions within the approved scope. Share an updated spec for approval before implementing changes to the approved scope, locale strategy, or user decisions.

Keep the six standard decisions and include only applicable conditional questions. Explain why each decision matters and give at least two lettered options per question. Mark the recommended option with `[recommend]` and briefly explain why it fits the game. Record the user's choices using `spec-approve` and check them with `spec-check <project> --approved`. Always ask how to add and enable Vietnamese, whether to playtest on a copy after translation (default No), and whether to back up and install the checked patch in the actual game (default Yes). Record the two permissions independently. If a Vietnamese option in Preferences is proposed, ask for explicit approval of that UI change. Approval of a Vietnamese locale alone does not authorize adding the Preferences option.

Propose adding a Vietnamese language slot when the engine supports extending its locales. If reusing an existing slot, document which one will be replaced and the effects on other languages, the UI, and save/load. Record open questions and the small tests needed to resolve them. Keep detailed commands, hashes, and evidence in `ENGINE.md` and track progress in `PROGRESS.md`.

## Prepare sources and hand off to the agent

Source preparation uses Node.js 22+ and tools for the game engine. Run the commands from the ViLocalization repository root.

1. **Create the project.** Run `node scripts/workflow.mjs init my-game ja` with the correct slug and source language code. Follow `ENGINE.md` if the adapter requires its own setup. Survey the game, fill in `SPEC.md`, and back up source data before extracting it.
2. **Extract the source.** For flat JSON, run `node scripts/workflow.mjs extract projects/my-game D:/backup/strings.ja.json`. For other engines, use the extraction command in `ENGINE.md`. Verify the hashes and round trip, then check that `corpus.jsonl` contains IDs and context. The flat JSON adapter sets the kind to `text` by default. If an entry is confirmed dialogue, add `kind: "dlg"`, the scene, and its order before batching.
3. **Batch and export the transcript.** Run `node scripts/workflow.mjs batch projects/my-game`. For a corpus with dialogue, run `node scripts/workflow.mjs export-dialogue projects/my-game` to create `dialogue.source.txt` in the same format as `dialogue.txt`. Leave the `VI` column blank. If the adapter provides a separate English column, place `dialogue.en.json` next to the corpus before exporting.
4. **Approve the spec and hand off translation.** Approve `SPEC.md` and share the batches in `B/`, the manifest, the relevant style guide sections, and `dialogue.source.txt` for reference. The agent translates from the original text and writes each ID to `E/`.
5. **Build and package.** After the agent translates and reviews the text, use the [QA and resume commands](#qa-and-resuming-work). For a custom engine integration, run `finalize` and the writer in `ENGINE.md`. Reopen the package and verify the file list and hashes. Include the game version and instructions for installation and rollback.

## Hand off to a human translator

Run `export-handoff` after `batch`. If you want a dialogue transcript in the package, run `export-dialogue` before exporting.

```powershell
node scripts/workflow.mjs export-handoff projects/my-game
node scripts/workflow.mjs --json export-handoff projects/my-game D:/handoff/my-game-review
```

The default folder is `projects/my-game/handoff/`. Choose a new destination for a later export. Each package contains a copy of `SPEC.md`, its `spec.json` when present, and one UTF-8 TSV with BOM per batch under `translation/`. The exporter fills `vi` from the current revisions and includes a transcript and glossary when they contain data. If the spec is blank or contains template placeholders, the command reports a warning and still exports the package.

In Excel or Google Sheets, import the TSV with tab as the delimiter and the columns treated as text. Keep `id` and `source` as supplied and enter translations in `vi`. Return one TSV per batch. Rows and columns can be reordered with the headers and IDs intact.

```powershell
node scripts/workflow.mjs import-tsv projects/my-game "D:/handoff/b001_dialogue - Sheet1.tsv"
node scripts/workflow.mjs import-tsv projects/my-game D:/handoff/review.tsv b001_dialogue
```

The optional batch name takes precedence over a standard batch filename. With a renamed file, the CLI can infer the batch from the IDs when they all belong to the same batch. The importer accepts UTF-8 TSV and Excel Unicode Text (tab-separated UTF-16LE with BOM). It checks the entire file before writing a revision under `E/`, skipping blank cells and unchanged translations. Source values must match the corpus exactly, including CRLF and LF inside cells.

Spreadsheet conversion can strip leading zeros from IDs or change tabs and line breaks inside cells. Try a small batch containing those cases before handing off a full project. If the spreadsheet changes source data, keep the original TSV and copy back only the translated `vi` values by ID using an editor or TSV-aware tool. Use `status`, `diff`, and `check` to review the accepted revision before building.

### Compact TSV for model trials

```powershell
node scripts/workflow.mjs export-model-tsv projects/my-game b001_dialogue b001_dialogue.compact.tsv
```

Omit the output filename to write TSV to standard output. The compact format uses five tab-separated columns with one physical line per occurrence. In the scene or group column, an empty cell inherits the previous row's context and `\N` explicitly clears it. The first row always sets its context. Escapes `\t`, `\r`, `\n` and `\\` represent literal characters inside fields. If you send a slice of a batch to a model, restore the first row's context from the preceding rows. Use the usual JSONL `id` and `vi` format for translated output. The existing `B/*.txt` remains the default input for model translation.

## Corpus and translations

Each line of `corpus.jsonl` contains one object, and each occurrence has its own ID.

```json
{"id":"chapter1:scene2:line3","key":"original-key","kind":"dlg","en":"Are you ready, {PLAYER}?","vi":"","speaker":"Mira","scene":"chapter1-scene2","order":3}
```

- `en` contains the original text in any source language, including English, Japanese, Korean, or Chinese. Translate directly from it.
- `vi` contains any prior translation for reference. Include each ID in the output even if you reuse the prior translation.
- `kind` is `dlg`, `choice`, or `text`. Take `speaker`, `scene`, and `order` from the game data. Avoid inferring them from the preceding line.
- `group` identifies a UI or document group, and `key` is the original key. `tokens` lists technical literals whose occurrence counts must be preserved.
- Give identical strings in different contexts distinct IDs. The first pass leaves them separate and does not automatically reuse one translation for another.
- For the flat JSON adapter, preserve `id`, `key`, and `en`. You can add context metadata before batching.

`batch` uses the original VH script, targets roughly 15,000 source characters per batch, and groups dialogue by scene. A large scene may span batches. Read adjacent entries in the corpus when continuing that scene. `B/manifest.json` lists the IDs and `B/*.txt` supplies a readable view for people and agents. The `EN:` label also denotes the original text in any source language. Existing batches remain in place when work resumes.

Write the output to `E/b001_dialogue.part01.jsonl`, using the actual batch name from the manifest.

```json
{"id":"chapter1:scene2:line3","vi":"Sẵn sàng chưa, {PLAYER}?"}
```

Each file can contain at most one line per ID. A later-sorting revision overrides an earlier entry, such as `part02` overriding `part01`. Keep revision numbers the same length and include only the IDs that need correction in the next revision. Use the JSON escape `\n` for a line break and `\\n` for a literal backslash followed by `n`. Once `JSON.parse` has decoded the value, leave its escape sequences as parsed. The readable `B/*.txt` files escape backslashes, CR, and LF (`\\`, `\r`, and `\n`) to distinguish line breaks from literal characters. Consult `corpus.jsonl` for the exact source. The updated display applies to new batches, while existing batch files remain unchanged.

When a custom reader discovers more text in the same game version (`adapter: null`), export verified occurrences as JSONL using the corpus schema. Leave `vi` empty and keep the context and location metadata. Use a new filename matching the batch type, such as `b012_text.jsonl`.

```powershell
node scripts/workflow.mjs append-batch projects/my-game D:/review/b012_text.jsonl
```

The command adds entries to the corpus and updates `B/b012_text.txt` and the manifest. Keep the selection so you can retry after an interruption. If a stopped append leaves `.engine-extract-lock`, confirm the process has exited, remove the empty lock directory, and retry with the same selection. Run write commands sequentially within each project. For custom projects, verify the source, tokens, and entry kind before import. The [WOLF RPG adapter](tools.md#wolf-rpg-on-windows) checks the selected rows against its source catalog during the append.

## QA and resuming work

```powershell
node scripts/workflow.mjs status projects/my-game
node scripts/workflow.mjs --json diff projects/my-game b001_dialogue
node scripts/workflow.mjs build projects/my-game
```

`status` includes distinct scenes and speakers from untranslated rows of the next batch when that metadata is available. Use `diff <project> [batch]` to review changes between each ID's first edit and its current effective translation. Each result identifies the source and the two revision files. Rows edited only once or restored to their first value are omitted.

`status` reports progress, the first incomplete batch, and errors that need review. Use `node scripts/workflow.mjs --help` for the full command list, `--json` for machine-readable JSON output, and `node scripts/workflow.mjs doctor` to verify Node, Python, vendored tool hashes, and optional backends. (`extract-mv` remains as a legacy alias for `extract-engine <project> mv <www-directory>`.) For flat JSON and the supported `extract-engine` paths, `build` runs QA, rebuilds the output, and then updates the project's `final.json`. For a game-specific writer, run `finalize` to run QA and write the final translations, then run the writer in `ENGINE.md`. Use `check` for QA diagnostics and `rebuild` to rebuild from an approved final file. QA returns a nonzero exit code when validation fails. It checks manifest coverage, invalid or duplicate IDs, invalid JSON, non-string values, invalid UTF-8, empty translations, case-sensitive placeholders, tag order and attributes, timing, control codes, and line breaks, and warns on non-NFC Unicode translations (such as NFD combining marks) that may render poorly in game fonts. `finalize` requires a translation for each ID in the current batches. `rebuild` rejects stale or externally edited `final.json` and verifies the source and corpus hashes. Unnumbered printf placeholders (`%s`, `%d`) must preserve argument order. Numbered placeholders (`%1$s`, `%2$d`) may be reordered. A literal `%%` is handled separately and does not introduce a new argument. You can restrict printf checks to the fields that the game formats.

```json
{ "printf_ids": ["menu:score", "battle:turn"] }
```

With the key omitted, printf checks apply to every ID. When present, each array entry must be a nonempty, unique ID from the corpus. An empty array disables printf checks across the project. The person configuring QA determines which fields the game passes to printf. RPG Maker MV QA checks `%1` independently.

When QA passes, `finalize` creates `dialogue.txt` at the project root if the manifest contains `dlg` entries. The transcript follows batch order and includes the scene, ID, speaker, original text, and final Vietnamese translation. For an English source, the original appears under `EN`. For other source languages, the adapter can supply `dialogue.en.json` next to the corpus as an object such as `{ "ID": "original English text" }`. When English text is unavailable, `EN` displays `[Không có]` (unavailable). Use `dialogue.txt` to read and compare entries. Edit translations in `E/`, then rerun `finalize` to update the transcript.

At handoff, fill out the [character relationship template](../templates/game/relationships.md) as `relationships.md` next to `dialogue.txt`. Record the relationships, forms of address in each direction, and source IDs or scenes as evidence. Mark inferences and unverified entries.

`qa.json` contains the game's rules and regular expressions. Before the pilot, add engine tags, printf placeholders, control codes, or literal `tokens` as needed. Extend the defaults for the token syntax your engine uses. Parentheses or brackets in natural text may trigger a false positive. Confirm in `ENGINE.md` whether the characters are prose or a control code and adjust the rule accordingly. Review meaning and fonts separately.

Before pausing, update `PROGRESS.md` with the current batch, next step, verified build, and evidence paths. On resuming, run `status` to find the correct batch, check the running build from its process record if available, and read the relevant parts of `ENGINE.md` and the style guide before translating or rebuilding.

## Pilot and revision verification

For adapters that export ZIP files through the shared CLI, `build` and `rebuild` create a new revision in `build/preview-r<N>/` after successfully writing, reading back, and checking the ZIP. Use the path returned by the command. The directory contains `patch.zip`, the snapshot of `final.json` used to build it, and `build-report.json` with SHA-256 hashes for both. A failed build leaves previous revisions intact.

1. Verify a small pilot statically before bulk translation. Read back the output, check IDs and tokens, confirm font coverage from the font files, and list visual checks for later. Keep the game closed during pilot QA.
2. The agent may playtest only after the source inventory covers the approved scope, every occurrence in that scope is translated, and the user has selected Yes for playtesting in `SPEC.md`. This applies to manual tests, automated smoke tests, and opening the game to verify a screen or a save. If the choice is No or pending, continue static QA and packaging and record that playtesting was not run.
3. For an approved playtest, compare the exact patch hash with `build-report.json` before installing on a copy of the matching game version. In PowerShell, use `Get-FileHash -Algorithm SHA256 -LiteralPath 'projects/my-game/build/preview-r1/patch.zip'`. Back up the files to be replaced and verify the changed dialogue, variables, tags, fonts, and layout. Test save/load if affected. Restore the backed-up files and reopen the copy to verify rollback.
4. After playtesting, write `verification.json` next to `build-report.json`. Use `pass` or `fail` for the tests actually run. Record the scope, anything untested, and any errors. Update `PROGRESS.md` with the revision and evidence paths.

```json
{
  "result": "pass",
  "scope": "Menu and opening scene on a copy of version 1.0. Text and variables displayed correctly, and rollback succeeded. Existing saves were not tested.",
  "artifacts": {
    "patch.zip": "<SHA-256 of the tested ZIP>"
  }
}
```

## Clean up old previews

Keep the two most recent verified rollback builds, the build currently under test, and builds needed to reproduce issues. For ZIP revisions created by the shared CLI, `prune-builds` counts a revision as a rollback target only if `verification.json` has `result: "pass"`, a nonempty `scope`, and a hash matching the build report. Building and reading back the ZIP are checks that precede playtesting.

For a custom writer with multiple trial builds, use `build/preview-r<N>/` too. Record SHA-256 hashes for packaged files eligible for cleanup in `build-report.json`, for example `{"artifacts":{"game/Preview.exe":"<SHA-256>","pilot.pck":"<SHA-256>"}}`. In `verification.json`, record the hash of the tested file, the result, and the scope. Use paths relative to the preview directory with `/` separators. Older custom-writer reports without a `result` are still matched by hash, including the old EXE and PCK formats. Cleanup supports payloads with `.exe`, `.pck`, `.zip`, `.7z`, and `.asar` extensions.

After recording the result in `PROGRESS.md`, preview cleanup and apply it in batches when it would reclaim a meaningful amount of space. At handoff, keep the release package, rollback builds, and handoff records.

```powershell
node scripts/workflow.mjs prune-builds projects/my-game
```

The command above prints the list and total bytes. Place a `KEEP` file next to the report for any additional build you want to keep. Store releases and backups outside the preview directories. After reviewing the list, stop the project's writer and add `--apply` to delete the listed payloads. The command verifies the hashes of the two retained builds and the files to be deleted, then writes `pruned.json` beside the report before deleting payloads. It preserves logs, reports, sources, and undeclared files. `pruned.json` records the cleanup. Roll back using a retained build or backup. If the installed package or a build needed to reproduce an issue is listed, pin it before cleanup.

## Add an engine adapter

Use the flat JSON adapter as the reference for verification. It saves the source bytes in `original/strings.json`, rejects duplicate keys and invalid UTF-8, extracts text, verifies a byte-identical rebuild with unchanged text, then writes a new table to `build/strings.vi.json`. With translations applied, JSON formatting whitespace may change. The adapter verifies the set of keys and every value. For nested RPG Maker JSON and other [supported inputs](../README.md#engine-workflow), use `extract-engine <project> <engine> <source-directory>`. For Ren’Py, Godot, and Unity, `original/engine/` stores the selected files, SHA-256 hashes, and corpus fingerprint. `status` and `check` validate the corpus and translations directly without reopening assets or calling UnityPy. `build` and `rebuild` reverify the source bytes, read back the selected occurrences after writing, and then package the ZIP. The IDs and source metadata for these projects are fixed. Declare built-in adapters and their QA rules in [`scripts/adapters.mjs`](../scripts/adapters.mjs). Apply the same token rules when checking translations and writing files. If an interrupted extraction leaves an `.engine-extract-lock` and incomplete data, confirm that the process has stopped, then extract again into a new project. Keep the old directory for comparison with the source and logs.

For other engines, write a small reader and writer for the observed format and document them in `ENGINE.md`.

1. Back up and hash every file that will change. The reader creates the corpus with locations, speakers, scenes, and order.
2. With an unchanged corpus, the writer must reproduce the original bytes or verify decoded equality and explain any changed metadata bytes. Record commands, hashes, and results for later verification.
3. Use the shared `batch` and `finalize` commands. With `adapter: null`, extend the corpus using `append-batch` and run the custom writer documented in `ENGINE.md`.
4. The writer reads `final.json`, replaces only the intended occurrences, writes to `build/`, reads the result back to compare with `final.json`, and compares non-text fields with the source. Preserve the engine's encoding, escapes, and codes.
5. Add round-trip and QA fixtures for the format to `tests/`. Verify the pilot by readback and defer in-game checks to the approved playtest milestone.

The optional [game-root adapters](tools.md#install-the-optional-game-translation-backend) keep the upstream index and reports in `original/game-translation/`. They read back indexed source values during extraction and verify the original game inputs again before building. Keep the source game available at the recorded path.

The [skill reference](../.agents/skills/viet-hoa-game/references/translation-workflow.md) covers source inventory, canary tests, dialogue review, fitting, in-game QA, and packaging. See the [tool guide](tools.md) for text fitting or ASAR extraction.
