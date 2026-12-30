# Localization tools

The tools run directly in the workspace. The `sources.lock.json` manifest records SHA-256 hashes for checking local files. Licenses live in `vendor/licenses/`.

## Workflow and skill

The `$viet-hoa-game` skill covers the following milestones.

- Inventory text by occurrence and distinguish discovered coverage from fully inventoried coverage.
- Run a canary to verify the field and loader before translating at scale. Use identities and source hashes to resume.
- Document evidence for speaker profiles, consult earlier game installments, and review dialogue by scene against the source.
- Fit text by both width and row count. Check Vietnamese fonts, runtime variables, and individual UI regions separately.
- Run native QA on changed content, test save and load, verify the patch allowlist and hashes, and document what the checks covered.

The `PROGRESS.md` template records the census, canary, native QA, and batch progress. The agent translates directly by default. The corpus supports any source language. Apply census rules appropriate to the game's source language. See the [skill reference](../.agents/skills/viet-hoa-game/references/translation-workflow.md) for details.

## Standalone text fitting

Use Python 3.10+ without pip dependencies. Place one message in a UTF-8 file and run the command below.

```powershell
python -X utf8 scripts/fit_text.py --input projects/my-game/message.txt --width 40 --lines 3
```

The command prints JSON containing the proposed text, `rows`, `widest_cells`, `fits`, and `approximate: true`. Exit code 0 means the text fits the cell limits. Exit code 1 means it does not fit. Invalid input also returns a nonzero exit code. The tool leaves the input, corpus, and `E/` untouched. It normalizes the proposed text to NFC for consistent Vietnamese text measurement.

The `vendor/text-fitting/layout.py` module provides `reflow`, `fit_width`, `fit_box`, `line_count`, `widest`, and `restore_indent`. The repository retains the upstream tests. Width is an estimate in cells. For markup and control codes, the game adapter should mask tokens as whitespace-free units before fitting, then restore them and run QA. Apply line-break revisions only when `ENGINE.md` and `qa.json` allow them. The tool leaves newline preservation rules in effect. Measure the actual renderer and font to confirm the layout.

## Standalone ASAR unpacking

```powershell
python -X utf8 vendor/asar/unpack_asar.py C:/Games/MyGame/resources/app.asar projects/my-game/decoded
```

If the game has loose files alongside the archive, pass `--unpacked-dir <app.asar.unpacked>`. The output directory must be new. The script validates the header, offset and size bounds, paths, and duplicate names before writing, and preserves the input archive. Each sidecar must match its declared size. ASAR links and missing sidecars cause the script to fail.

This command unpacks the container. Corpus extraction and Tyrano/Electron repacking or injection require separate tooling. Choose a parser that matches the resource loader, preserve the encoding and byte spans, and demonstrate a round trip before translating. See [engine routing](../.agents/skills/viet-hoa-game/references/engine-routing.md).

## RPG Maker MV

Use Node.js 22+ for extraction and QA. Rebuild requires Python 3.10+ on `PATH` to create and read back the ZIP. The workflow requires no npm or pip dependencies. Pass the MV `www` directory containing `data/` and `js/`. The adapter checks `Utils.RPGMAKER_NAME` and rejects MZ. Keep the localization project outside the game directory.

```powershell
node scripts/workflow.mjs init my-mv-1-0 en
node scripts/workflow.mjs extract-mv projects/my-mv-1-0 "D:/Games/MyGame/www"
node scripts/workflow.mjs batch projects/my-mv-1-0
node scripts/workflow.mjs export-dialogue projects/my-mv-1-0
```

Prepare and review the spec and style guide before writing translations to `E/`. Use the existing commands for revisions, QA, and finalization.

```powershell
node scripts/workflow.mjs check projects/my-mv-1-0
node scripts/workflow.mjs finalize projects/my-mv-1-0
node scripts/workflow.mjs rebuild projects/my-mv-1-0
```

**Selected sources**

- `Map`, `CommonEvents`, and `Troops` use blocks 101+401 and 105+405. Each block is one `dlg` occurrence that preserves the line count and slot order. IDs identify the file, event, page, and command in the specific source build.
- Choice 102 produces one occurrence per choice and records exact matches for the corresponding 402 branch labels. A label mismatch stops extraction so the source can be reviewed.
- Extracted database text includes map `displayName`, Actor names, profiles, and nicknames, selected database `name` and `description` fields, State messages, System terms, equipment, skill, and element types, `currencyUnit`, and `gameTitle`. Event, switch, and variable names, asset paths, note tags, and scripts are excluded from automatic translation.
- Galv_QuestLog extraction covers quest names, individual objectives and resolutions, and description lines in the configured `Folder` and `File` under `quest/` or `data/`. It preserves IDs, categories, delimiters, and line breaks. Quest names cannot contain `:` because the runtime parser uses it to separate the ID. Resolution segments separated by `|` stay distinct.
- `plugins.js` must use the form `var $plugins = <JSON array>;`. The adapter parses it without evaluating JavaScript. It selects UI labels from enabled Galv_QuestLog and RecipeCrafting plugins and Galv category names. It preserves recipe values, paths, category colors, and disabled plugins.

`mv-report.json` records occurrence counts by source and type, skipped script commands or dialogue lines without headers, plugins whose text has yet to be inventoried, and TXT files with no parser. `dlg` counts dialogue blocks. `choice` counts displayed choices and excludes 402 copies. Images, dynamically generated text, text in scripts, `Recipes.txt`, hints outside `www`, and other plugin text fall outside the report's coverage. Track unsupported sources in the game census and translate only selected JSON strings.

**QA and integrity**

- `original/mv/` preserves the bytes and hashes of the data read, along with JS, font, and TXT files in the surveyed directories. Each command checks the corpus against the source. Preserve IDs, targets, and source metadata. Reuse IDs only within the same source build, even if positions match across versions.
- MV QA always checks escape codes and their arguments, order, and counts, as well as `%1` and supported markup. It treats the code names `c` and `C` as equivalent. It preserves unknown codes exactly after normalizing their names. Plugin syntax beyond that check still needs verification. Namebox payloads stay unchanged.
- Invalid brackets, variables, or control codes cause errors. Color or font-size changes produce warnings for layout review. `check` and `status` show warning counts and examples. QA warns when an entry with malformed source codes stays unchanged and blocks a revised translation that still contains malformed syntax.
- Generic QA still runs. Extraction drops only the two default backslash rules that conflict with MV checks. Other engines retain their rules. Preserve the line count. This adapter cannot add or remove commands to repaginate text. `check` and `finalize` report `line count` errors by ID using the writer's rules. They compare dialogue line counts and reject new line breaks in other fields when the source had none.
- The writer replaces only selected string spans and preserves the BOM, CRLF line endings, and bytes outside those spans. It rejects duplicate JSON keys and invalid UTF-8 and leaves numeric data as serialized. Readback must match every occurrence in the final translations. Font checks, layout verification, language review, and playtesting are separate steps.

**Delivery package**

`build/preview-r<N>/` contains changed runtime files under `www/`, `patch-manifest.json`, `INSTALL.txt`, and `patch.zip`. Python's `zipfile` builds the ZIP from the allowlist, reopens it, and checks file names, bytes, and CRCs. The payload excludes backups and unchanged files. The manifest records before and after hashes, a compatibility hash for the captured source, and `playtest: not-run`. It omits personal game paths.

Rebuild requires access to the source game directory and matching hashes for every captured file. Create a new project when the source changes. After moving to another machine, restore the source at the original path or extract a new project. Leave the manifest guard in effect. Each successful rebuild creates the next revision. Before installing a requested patch, check the compatibility hash, close the game, and back up the files that the patch will overwrite to a separate location. Roll back using a hash-verified backup and keep saves separate. The hash verifies only the captured source. Compatibility with other images, audio, or game builds requires separate verification.

## WOLF RPG on Windows

`scripts/wolf_rpg.py` uses the bundled WolfTL v0.6.2 in `vendor/wolftl/`, runs offline, and verifies its SHA-256 hash before each invocation. Use Windows, Python 3.10+, and Node.js 22+. The workflow requires no npm or pip packages. See [sources and licenses](sources.md) and the [WOLF RPG tool evaluation](research/wolf-rpg-reader-writer.md).

Initialize a new project for each version and pass the extracted `Data` directory.

```powershell
node scripts/workflow.mjs init my-wolf-1-0 en
node scripts/workflow.mjs extract-engine projects/my-wolf-1-0 wolf-rpg "D:/Games/MyWolf/Data"
```

Replace `en` with the actual source language. The tool copies `CommonEvent.dat`, `Game.dat` when present, `.dat` and `.project` database pairs, and `.mps` maps to `original/wolf/`. WolfTL runs only on the copy. Before exporting the corpus, the tool checks that the rebuilt file list matches in full and every file is **byte-for-byte identical**. A map that WolfTL skips also causes the check to fail. `wolf-report.json` lists unprocessed files in `BasicData`.

By default, `corpus.jsonl` selects Message 101, Choices 102, Picture 150 in text mode, and titles and messages in `Game.dat`. Each occurrence has its own ID, file, field path, scene, and order. Keep the speaker as `unknown` until evidence identifies them. The tool records WOLF codes, including nested variables, in `tokens` and updates `qa.json` to check the order of display control codes. Preserve all `tokens` when reviewing or selecting corpus entries. The writer uses a balanced-delimiter parser to recheck the full sequence of codes, including nested arguments that the generic QA regex cannot parse completely. `review-candidates.jsonl` contains other string arguments, record names, and database string values, including identifiers, asset paths, and comments. Review each field in context and copy the **entire selected line** to the corpus before `batch`. Preserve `id`, `key`, and `en`. The default selection excludes font names, schema field names, and editor metadata.

Prepare the spec, source dialogue transcript, and style guide according to the workflow before translating.

```powershell
node scripts/workflow.mjs batch projects/my-wolf-1-0
node scripts/workflow.mjs export-dialogue projects/my-wolf-1-0
```

After batching, save newly reviewed candidates in a selection such as `b012_text.jsonl` and use [`append-batch`](workflow.md#corpus-and-translations). The command verifies each selected ID, key, source value, and token list against the WOLF catalog before updating the corpus. New extractions record `"adapter": "wolf-rpg"`. Older WOLF projects with `"adapter": null` and a WOLF manifest support the same command.

Once translations are in `E/`, run the existing QA and finalization commands, then use the WOLF writer.

```powershell
node scripts/workflow.mjs check projects/my-wolf-1-0
node scripts/workflow.mjs finalize projects/my-wolf-1-0
python -X utf8 scripts/wolf_rpg.py rebuild projects/my-wolf-1-0 projects/my-wolf-1-0/build/pilot-01
```

The project keeps `adapter: null` so you can continue reviewing and selecting database strings. The Node.js CLI identifies the WOLF workflow through `original/wolf/manifest.json`. The WOLF writer checks source and dump hashes, corpus IDs and source text, QA, and whether `final.json` is current. It then reads back all JSON and compares both text and the remaining fields. Use a **new output directory under `build/`** and choose a different name for each rebuild. The package contains only changed runtime files under `data/` and `patch-manifest.json` with before and after hashes. Building leaves the game installation untouched. An identity build with no text changes produces a manifest with zero files.

The corpus covers the selected fields. Inspect image text, unprocessed metadata, name-based lookups, and runtime strings separately. Extract `.wolf` archives to loose files first. The byte-for-byte check rejects encrypted or compressed game data and serialization that changes bytes, even when WolfTL can read the data. Legacy CP932 may round-trip and still lack some Vietnamese characters. Readback rejects lost or altered text. Confirm that the workflow supports a particular game only after checking the canary, fonts, layout, and save and load on a copy.

The common CLI uses the same reader and writer. Use `extract-engine <project> wolf-rpg <Data>` in place of the Python extraction command, then run `build <project>` after translating. The common build in `build/preview-r<N>/` contains a ZIP that the tool has read back, a compatibility hash, and instructions for installing on a copy. The Python CLI still accepts a separate output directory for building multiple trials.

## RPG Maker MZ

Pass the game or project root containing `data/` and `js/rmmz_core.js` identifying the engine as MZ. This workflow shares MV's event, choice, and database parsers and QA, and also extracts the speaker name from Show Text command 101. See [MZ Show Text documentation](https://rpgmakerofficial.com/product/MZ_help-en/01_10_01.html).

```powershell
node scripts/workflow.mjs extract-engine projects/my-mz-1-0 mz "D:/Games/MyMZ"
node scripts/workflow.mjs batch projects/my-mz-1-0
```

After translating, run `build`. The ZIP at `build/preview-r<N>/patch.zip` uses `data/` paths relative to the game root. Check `mz-report.json` for out-of-scope plugins, TXT files, and commands. MZ has no dedicated plugin parser yet. VX Ace, VX, and XP require separate readers and writers for RGSS data.

## Ren’Py

Use a compatible Ren’Py version to create `vi` templates with `translate vi --empty`. Copy the selected templates to a staging directory and preserve their `game/tl/vi/**/*.rpy` paths. The adapter preserves dialogue IDs, commands, speakers, tokens, and `old` keys. The writer fills in dialogue and `new` literals. See the [Ren’Py translation CLI](https://www.renpy.org/doc/html/cli.html#translation-and-localization).

```powershell
node scripts/workflow.mjs extract-engine projects/my-renpy-1-0 renpy "D:/Staging/MyRenPy"
```

Use `batch` and `build` as in the common workflow. The ZIP goes to `build/preview-r<N>/`. The source hash in the manifest refers to the staged templates. Try `compile`, select the `vi` locale, and check dialogue, menus, and fonts on a copy. This workflow covers templates with source dialogue comments and single-line `old/new` entries. For native IDs in loose or packaged scripts, see [Ren’Py game overlay](#renpy-game-overlay).

## Godot 4

Stage UTF-8 `.tscn` and `.tres` source files without a BOM and with `format=3` or `format=4`. Preserve paths relative to the project root. The adapter reads direct string values for `text`, `tooltip_text`, and `placeholder_text`. For explicitly declared `RichTextLabel` nodes, the writer preserves BBCode order and URL and image payloads. See the [text scene format](https://docs.godotengine.org/en/4.5/engine_details/file_formats/tscn.html) and [Godot 4.5.2 format constants](https://github.com/godotengine/godot/blob/4.5.2-stable/scene/resources/resource_format_text.h).

```powershell
node scripts/workflow.mjs extract-engine projects/my-godot-1-0 godot "D:/Staging/MyGodot"
```

`build/preview-r<N>/` contains the changed resources. Apply them to a copy of the source project, check them in Godot, and export using the project preset. For games with only standalone or embedded PCKs, binary scenes, GDScript text, translation tables, or runtime strings, choose a reader and writer that match the format and the way the game loads the data.

## Unity TextAsset

This offline workflow reads serialized `.assets` files in formats 17–22 and edits selected keys in flat UTF-8 JSON with string values, for one selected TextAsset per file. Install UnityPy in a virtual environment and point `VILOC_UNITY_PYTHON` to that Python executable. See [UnityPy 1.25.4](https://pypi.org/project/UnityPy/1.25.4/) and the [Unity Player data format](https://github.com/Unity-Technologies/UnityDataTools/blob/main/Documentation/playerbuild-format.md).

```powershell
python -m venv .codex/unity-venv
& ./.codex/unity-venv/Scripts/python.exe -m pip install -r scripts/engines/requirements-unity.txt
$env:VILOC_UNITY_PYTHON = (Resolve-Path .codex/unity-venv/Scripts/python.exe).Path
node scripts/workflow.mjs inspect-unity "D:/Games/MyUnity/MyUnity_Data/resources.assets"
```

`inspect-unity` lists the name, path ID, and keys for matching JSON TextAssets. Stage `.assets` files and preserve paths relative to the game root. Select the file, object, and display keys in `unity-textassets.json` at the staging root.

```json
{
  "MyUnity_Data/resources.assets": {
    "pathId": "42",
    "keys": ["menu.start", "menu.exit"]
  }
}
```

```powershell
node scripts/workflow.mjs extract-engine projects/my-unity-1-0 unity "D:/Staging/MyUnity"
```

Keep `pathId` as a decimal string to preserve 64-bit precision. Run `batch` and `build`. The writer reads back the written file, compares the text, and checks the data outside the selected object. The ZIP goes to `build/preview-r<N>/`. Test asset loading and check UGUI and TMP fonts on a copy of the game. For StringTables, other asset types, bundles, and supported code literals, see [Unity game candidates and writeback](#unity-game-candidates-and-writeback).

## Install the optional Game Translation backend

Set up the pinned checkout for `unity-game` and `renpy-game`. The following commands run from the ViLocalization root in PowerShell. Install `unrpa` and clone `unrpyc` when working with archived or compiled Ren’Py scripts.

```powershell
git clone https://github.com/S0ra233/Game-translation-skill.git tools/game-translation-skill
git -C tools/game-translation-skill checkout --detach b44bcc51952eef1875f8b7afefe2df9189cf753b
python -m venv tools/game-translation-skill/.venv
$translatorPython = (Resolve-Path tools/game-translation-skill/.venv/Scripts/python.exe).Path
& $translatorPython -m pip install -r scripts/engines/requirements-unity.txt
& $translatorPython -m pip install unrpa==2.3.0
git clone --branch v2.0.4 https://github.com/CensoredUsername/unrpyc.git tools/game-translation-skill/tools/renpy/vendor/unrpyc
```

On Linux, use `.venv/bin/python`. A different checkout can be selected with `VILOC_GAME_TRANSLATION_ROOT` and a different Python executable with `VILOC_GAME_TRANSLATION_PYTHON`. The default is the checkout’s `.venv` when present, then `VILOC_UNITY_PYTHON` or `python`. Keep the original game root available for source hash checks and temporary build staging. Allow enough free space in `build/` for a temporary game copy and the patch. The final revision keeps the patch files and ZIP.

## Unity game candidates and writeback

Initialize a fresh ViLocal project, then export Unity candidates using the pinned tool. Select actual display fields in `selected_groups`. Keep the report’s source hashes and group IDs.

```powershell
node scripts/workflow.mjs init my-unity ja
& $translatorPython tools/game-translation-skill/run.py candidates "D:/Games/MyUnity" projects/my-unity/unity-candidates.json
# Review and edit unity-candidates.json before extracting.
node scripts/workflow.mjs extract-engine projects/my-unity unity-game "D:/Games/MyUnity"
node scripts/workflow.mjs batch projects/my-unity
```

- `run.py locate <game> <text>` searches all parsed Unity candidates for an exact substring. `run.py fonts <game> <report> --characters <sample>` inventories font references and checks a TMP character sample.
- Candidate coverage includes StreamingAssets tables, serialized TextAsset and StringTable assets, TMP, Fungus, and Utage. Stripped custom component types may need `TypeTreeGeneratorAPI`. The binary routes cover IL2CPP metadata v29 and Mono `ldstr` in supported assemblies. The latter requires the [Windows Mono helper](https://github.com/S0ra233/Game-translation-skill/tree/b44bcc51952eef1875f8b7afefe2df9189cf753b/tools/unity_mono).
- For supported local Addressables bundles, build the [.NET 8 catalog helper](https://github.com/S0ra233/Game-translation-skill/tree/b44bcc51952eef1875f8b7afefe2df9189cf753b/tools/unity_addressables). The backend checks the catalog mapping and updates affected CRC, size, and catalog cache identifiers. Custom providers, remote bundles and unsupported catalogs require a game-specific route.
- For font replacement, put an upstream [font plan](https://github.com/S0ra233/Game-translation-skill/blob/b44bcc51952eef1875f8b7afefe2df9189cf753b/tools/unity_fonts.md) in `projects/<slug>/unity-font-plan.json` before `build`. Review the source font, target assets, and Vietnamese glyphs, then test layout in the game.

Translate in `E/` and use the common `check` and `build` commands. The writer validates the selected text and reads it back before exporting the changed runtime files and any font or catalog changes. Review the reports under `original/game-translation/index/` for unread or uncertain sources.

## Ren’Py game overlay

Use the game root that contains `game/`. `renpy-game` reads loose `.rpy` with native IDs, compatible `.rpyc`, and compiled script members in supported `.rpa` archives. If a loose source lacks native IDs, set `VILOC_RENPY_SDK` to the matching SDK launcher before extraction to request native template generation. That route runs Ren’Py initialization on a temporary game copy.

```powershell
node scripts/workflow.mjs init my-renpy en
node scripts/workflow.mjs extract-engine projects/my-renpy renpy-game "D:/Games/MyRenPy"
node scripts/workflow.mjs batch projects/my-renpy
```

After translation, `build` creates `game/tl/vi/game_translation.rpy` in the patch. Verify that the game can activate `vi` on a copy, for example with an existing language selector or a canary calling `renpy.change_language("vi")`. A game with an existing `vi` locale needs the staged [Ren’Py template route](#renpy). Check `original/game-translation/index/extraction_report.json` for unparsed resources and dialogue without IDs. Games that force archived scripts or use custom load rules need a route that the launcher can load.

## Verification and updates

The test suite is kept locally. To run the tests in a fresh clone, copy your local `tests/` directory and `vendor/text-fitting/test_layout.py` into the same paths. Add `/tests/` and `/vendor/text-fitting/test_layout.py` to the clone's `.git/info/exclude`. The demo runs directly with `npm run demo`.

```powershell
node scripts/workflow.mjs doctor
npm run check:sources
npm test
npm run test:tools
```

All commands run offline. With the local test suite available, `npm run verify` runs the demo, source hash checks, Node tests, and Python tool tests together. The Python tests cover the original text-fitting regressions and a generated ASAR fixture. Testing on a real game remains a separate step.

Add tools or scripts only to meet a specific engine requirement. Review dependencies and licenses, verify input and output, and demonstrate a round trip before using them on game text.
