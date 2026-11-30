# Ren'Py and Unity offline extraction, translation, and repackaging

Research conducted on 2026-11-05. The workflows implemented afterward are documented in [Ren’Py](../tools.md#renpy) and [Unity TextAsset](../tools.md#unity-textasset). Use this report to investigate formats outside the scope of those two adapters.

## Proposed approach

The agreed workflow is **game files -> extract the corpus -> agent translates offline -> QA -> rebuild translation files or assets -> export the patch -> back up and apply to the game on request**. Translations are prepared before play. Runtime capture, text replacement hooks, and in-game API translation are outside this workflow. Launch the game only to verify the patch.

Start with Ren'Py, then handle Unity according to how the game actually stores text. Share the corpus, `E/`, and QA workflow across engines. For Ren'Py, prioritize existing native translation files. For Unity, read and write standalone text tables or assets that contain text. Choose one primary workflow and one justified fallback per game. Investigate other engines on request.

Assess how lightweight a tool is in terms of dependencies, disk footprint, and the volume of output the agent must read. A command-line tool can still have many dependencies. Download only the components needed for the target files.

## Tools and when to use them

| Tool | When to use it | Cost, limitations, and sources |
| --- | --- | --- |
| Compatible Ren'Py runtime or CLI | Source scripts or translation templates are available | Prefer the existing runner. The CLI depends on the version and uses the `game/tl/<language>/` structure. [Translation](https://www.renpy.org/doc/html/translation.html), [CLI](https://www.renpy.org/doc/html/cli.html#translation-and-localization). |
| rpatool | List or extract scripts from `.rpa/.rpi` archives | The author's source snapshot inspected uses the Python standard library on Python >=3.8 and is licensed under the WTFPL. The GitHub repository was archived and moved to Codeberg. Pin the version and hash before use. [Author's GitHub repository](https://github.com/shizmob/rpatool), [source](https://raw.githubusercontent.com/Shizmob/rpatool/master/rpatool), [new repository](https://codeberg.org/shiz/rpatool). |
| unrpyc v2 | Only compiled `.rpyc/.rpymc` scripts are available | Requires Python >=3.9 and the accompanying module. MIT, with codegen under BSD-3-Clause. The CLI and injector support different cases. Use the injector only where appropriate. [README and license](https://github.com/CensoredUsername/unrpyc). |
| UnityPy | Extract or edit a TextAsset or a field or table in an asset | MIT. Requires additional compression, image, and audio dependencies. Use an isolated environment, pin the version, and read only the required objects. [Read and write support](https://github.com/K0lb3/UnityPy), [dependencies](https://github.com/K0lb3/UnityPy/blob/master/pyproject.toml). |
| UnityDataTool | Inspect bundles or objects that have a TypeTree and require filtered output | Official CLI with a self-contained release that requires neither the Editor nor a separate .NET installation. Use it for inspection and keep translation writes in the writer. Unity Companion License. [README](https://github.com/Unity-Technologies/UnityDataTools), [license](https://github.com/Unity-Technologies/UnityDataTools/blob/main/LICENSE.md). |

The Windows x64 ZIP for [UnityDataTool v2.4.0](https://github.com/Unity-Technologies/UnityDataTools/releases/tag/v2.4.0) was listed at 34,911,042 bytes. This figure measures the archive alone. The installed UnityPy environment was not measured.

Reserve [unrpa](https://github.com/Lattyware/unrpa) for RPA files that the selected extractor cannot read. It requires Python >=3.7, is licensed under GPLv3+, and handles archive extraction. Script decompilation still requires a decompiler. [UABEA](https://github.com/nesrak1/UABEA) and [UABEANext](https://github.com/nesrak1/UABEANext) are options for manual asset inspection. The author still described the Next branch as a work in progress. Include GUI, SDK, or tool build environments only where a translation project needs them.

## Default Ren'Py workflow

1. Survey filenames and counts for the runtime and version, `tl/`, `.rpy/.rpym`, `.rpyc/.rpymc`, `.rpa`, and fonts.
2. Reuse existing templates. Use native generation when loose source scripts are available. For archives, list the index before extracting scripts. Decompile only scripts whose source is missing.
3. Create a corpus that preserves native translation IDs, speakers, locations, and tokens. The agent writes translations to `E/`. After QA, the writer exports finished translation files to `tl/vietnamese/` in staging or build. The game loads those prepared native translations during play. Preserve source scripts and identifiers.
4. Package the required translation files, fonts, and language configuration. Repack an entire archive only when needed. Before bulk translation, check one scene and UI with variables and markup, along with fonts and save/load.

These sample commands came from the documentation and source and were not executed. Check `--help` in the version you plan to use.

```text
python rpatool -l archive.rpa
python rpatool -o staging/scripts -x archive.rpa script.rpyc
python unrpyc.py staging/scripts/script.rpyc
<renpy-runner> <staging-project> translate vietnamese --empty
<renpy-runner> <staging-project> dialogue None --strings
```

`<renpy-runner>` refers to a compatible runner supplied separately from this repository. `translate` creates or updates templates. `dialogue` only exports a table. Use exports that retain markup as QA data. [CLI](https://www.renpy.org/doc/html/cli.html#translation-and-localization), [dialogue.py](https://github.com/renpy/renpy/blob/master/renpy/translation/dialogue.py).

For games with only compiled scripts or archives, verify completeness by comparing counts after extraction or decompilation. The reviewed `generation.py` selects loose sources and skips archive entries. Preserve dialogue IDs because string lookup by text has limited ability to distinguish contexts. Native translation supports language-specific styles and fonts. Keep `RENPY_UPDATE_STRINGS` outside this pipeline because it collects strings during gameplay. [generation.py](https://github.com/renpy/renpy/blob/master/renpy/translation/generation.py), [Translation docs](https://www.renpy.org/doc/html/translation.html).

## Unity workflow by data format

| Observed data | Proposed workflow |
| --- | --- |
| Standalone JSON/CSV/TSV/XML or scenario files | Use a reader and writer for the schema. Start with the standard library and export the translated files to the location the game's loader reads. |
| TextAsset containing text | Use UnityPy to extract and edit the specific object, with a parser for the payload. A TextAsset can also contain binary data, so verify each `m_Script` before treating it as text. |
| Unity Localization StringTable | Preserve table and entry IDs, locales, and Smart Strings. Identify the actual schema and loader before writing. |
| MonoBehaviour with text fields | Read and write only the identified fields. A missing TypeTree requires separate handling. |
| Text absent from inspected files and generated or loaded at runtime | Record the gap and investigate its specific data source or loader. Keep the workflow offline and leave extraction coverage open until verified. |

UnityPy can read and write TextAsset and TypeTree data. Identifying which fields carry player-facing text requires separate inspection. [README](https://github.com/K0lb3/UnityPy).

Unity Localization has table and entry identities and its own string formatting. Verify on the target game whether it uses these formats. [String Tables](https://docs.unity3d.com/Packages/com.unity.localization@1.5/manual/StringTables.html), [Smart Strings](https://docs.unity3d.com/Packages/com.unity.localization@1.5/manual/Smart/SmartStrings.html).

For asset corpus IDs, the proposed key combines the bundle path, SerializedFile, path ID, and field or key. Asset names or source sentences alone cannot serve as unique IDs. Change only the text, read the output back, and compare fields outside the translation scope. Verify each writer's round trip separately. This proposal covers a broader range of Unity data. The current adapter handles TextAssets with flat JSON payloads in `.assets` files.

### Writing translations back to Unity game files

1. Map the file or container, SerializedFile, path ID, field or key, and source hash. Parse only the identified payload or object. Store the full metadata and inventory on disk.
2. The reader creates a corpus keyed by location. The agent translates into `E/` by scene or UI group and preserves tokens and IDs.
3. The writer loads the QA-approved final data, replaces the identified fields, and saves a new `.assets` file, AssetBundle, or text table in `build/`. For compressed containers, catalogs, and references, preserve or update metadata to match the observed loader behavior. Changing an export's filename extension alone cannot produce a suitable replacement.
4. Reopen the output with the reader and compare all translations and fields outside scope. Export a patch with the changed files, then back up and apply it to the game within the requested scope.

UnityPy can edit objects and save files or containers. Determine the payload parser, mapping, compression format, and writer requirements for each game. [Read, edit, and save examples](https://github.com/K0lb3/UnityPy#usage).

Identifying Mono or IL2CPP can inform the investigation. Verify the asset format separately. Keep BepInEx and XUnity outside this workflow. Verify UGUI and TMP fonts in the patch because replacing one TTF file may be insufficient for some renderers.

### Filtered inspection with UnityDataTool

These examples were checked against the v2.4.0 documentation and were not executed.

```text
UnityDataTool serialized-file metadata candidate.assets
UnityDataTool dump candidate.bundle -t TextAsset -o staging/text-dump
UnityDataTool dump candidate.bundle -e <serialized-file> -i <object-id> -o staging/one-object
```

`-e` selects the file within the archive. `-i` takes the local object ID. Keep database row IDs separate. `dump` requires a TypeTree, which many Player builds lack. An empty database or a completed command leaves the presence of game text unresolved. Avoid asking users to rebuild commercial games to enable TypeTree. Create a SQLite index only when a group of files is hard enough to inspect that the index will be useful again. Standalone text tables can be read directly. Leave large binary arrays and textures out of dialogue searches. [dump v2.4.0](https://github.com/Unity-Technologies/UnityDataTools/blob/v2.4.0/Documentation/command-dump.md), [agent guide](https://github.com/Unity-Technologies/UnityDataTools/blob/v2.4.0/Documentation/agent-guide.md).

## Practices to borrow from other projects

| Project | Verified behavior | Application to ViLocalization |
| --- | --- | --- |
| [UnRen](https://github.com/huchukato/UnRen) | Combines an extractor, decompiler, and supplemental operations into separate steps | Reuse small tools by file type. Leave the full menu, developer mode, and media processing out of the default workflow. The reviewed Bash wrapper targets macOS and Linux and can be omitted on Windows. |
| [UnityPy](https://github.com/K0lb3/UnityPy) | Reads objects, edits their data, and saves the file or container | Create a small reader and writer for the specific format. Preserve object identity and location so offline translations can go back into the asset. |
| [UnityDataTools agent guide](https://github.com/Unity-Technologies/UnityDataTools/blob/v2.4.0/Documentation/agent-guide.md) | Writes an index to disk, queries views, and inspects specific objects | Store bulky data in files or a database and pass only relevant results into the agent's context. Use Python's built-in sqlite3 when queries are needed. |

## Limiting investigation so translation can start sooner

These are proposed workflow practices. No benchmarks were run or CLI options added for them.

1. **Survey once.** Save the metadata inventory and counts to disk. Return one page with the engine, version, text groups, selected adapter or tool, hashes, unreadable portions, and next step. Print at most about 20 representative filenames and leave out the directory tree and game source.
2. **Load the relevant engine reference.** Use the short core skill and one Ren'Py or Unity reference. Open only the relevant section of the research report or tool README when a tool fails or a new format appears. Reuse the existing recipe and version when they still fit the game.
3. **Research the language choices needed for the pilot.** Read one scene and a few UI entries. Record the speakers, proper names, evidence for forms of address, and open questions. Start translating without requiring a full read of the wiki or plot. Before bulk translation, finish the in-scope structural inventory and token rules. Investigate further when a new scene calls for it and revisit affected decisions.
4. **Pilot before bulk translation.** Check the round trip, a line with tokens, Vietnamese diacritics and layout, and how the game loads the translation. If native QA cannot run yet, mark it pending and continue only with independent work that has been checked. Report static checks accurately and keep further repository reading tied to a specific need.
5. **Provide only what each batch needs.** Include the current scene, necessary neighboring context, profiles for characters who appear, and relevant terminology. Keep the full game handbook as the source of truth on disk and update summaries when it changes. Leave unrelated corpus entries and character profiles out of the batch and keep scenes intact when a token target would split them.
6. **Reuse verified investigation.** When the source, tool, and configuration are unchanged, use the existing manifest and verified results. One primary workflow and one fallback usually suffice for intake. Record the specific cause of remaining failures and extend the investigation only where the evidence warrants it.

Initial operating targets were about 500–1,000 tokens for the intake report, about 1,000 tokens for the engine reference, and about 500–1,000 tokens of handbook context per batch when the scene allows. These are rough design estimates that were never measured with a tokenizer. Keep important evidence, verification, and context even if it takes more tokens.

## Smallest next implementation steps

- Write short Ren'Py and Unity references and have the skill load only the identified engine's reference.
- Add a probe that returns a summary and manifest. Reuse ENGINE.md and PROGRESS.md for state.
- Implement the Ren'Py template adapter first. For Unity, start with observed text or TextAsset data and implement extraction and rebuilding together. Give each writer a round-trip fixture and a game pilot.
- Download tools on demand and record source, version, hash, and license in the existing mechanism. Keep whole applications, API backends, model downloads, and an all-engine framework outside this implementation.

## Research limitations

No target game was available to demonstrate compatibility, font rendering, coverage, or translation quality. The rpatool Codeberg repository could not be fetched during this investigation. The reviewed snapshot came from the author's GitHub repository, so the Codeberg HEAD remained unverified. Documentation or source on master may differ from the game's runtime. Check the version before use. Tool installation, token benchmarks, and workflow changes were outside this research.
