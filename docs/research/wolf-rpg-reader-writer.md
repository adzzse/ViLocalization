# Choosing a WOLF RPG reader and writer for ViLocalization

Source review conducted on 2026-11-07. This document records evidence from README files, source code, and the GitHub API. Successful operation on an actual game remained unverified. Tests with real game data and integration results belong in the task checkpoint.

## Recommendation

Use **WolfTL v0.6.2 with a small JSON bridge** and reuse its binary parser. WolfTL already handles CommonEvent, databases and their schemas, and maps. The bridge converts only classified fields into corpus occurrences, then applies `final.json` to a copy of the dump before repacking. This preserves the existing workflow, batching, and QA without adding Ruby or Python dependencies used only by the CLI. Verify compatibility with each game through a round trip. [WolfTL README](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/README.md), [CLI source](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfTL.cpp).

## Version and source to pin

| Item | Verified value |
| --- | --- |
| Release | `v0.6.2` |
| Tag commit | `77aca5017170d1c22190e695c60e4c9de75773e4` |
| Windows binary | `WolfTL.exe`, 1,484,288 bytes |
| GitHub asset SHA-256 | `a66ffcdb8efa6340b6003cb0afe0cb2bcf3aba5c14499d0b67f8fb868bcfc276` |
| Published license | MIT, Copyright (c) 2024 Sinflower |

At the time of review, `main` was at `bfc38fc2735ab4f7f7ddbec8d57b7fef65f0712f`. Use the tag commit to describe the release binary's behavior. The v0.6.2 release notes report a fix to Game.dat handling and a check for invalid maps. [Release API](https://api.github.com/repos/Sinflower/WolfTL/releases/tags/v0.6.2), [tag ref](https://api.github.com/repos/Sinflower/WolfTL/git/ref/tags/v0.6.2), [release binary](https://github.com/Sinflower/WolfTL/releases/download/v0.6.2/WolfTL.exe), [LICENSE at the tag](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/LICENSE).

## CLI contract and effects on data

The tagged source supports the syntax below. The README still shows examples with the old positional mode.

```text
WolfTL.exe DATA_PATH OUTPUT_PATH --create
WolfTL.exe DATA_PATH OUTPUT_PATH --patch
```

- `--create` creates `OUTPUT_PATH/dump/mps`, `dump/db`, `dump/common`, and Game.dat JSON.
- `--patch` reads the dump and writes runtime files under `OUTPUT_PATH/patched/data`.
- `--skip-game_dat` skips reading, exporting, and writing Game.dat.
- `--inplace` changes the write destination to the input directory. The bridge can use the default destination.
- `--save_uncompressed` or `-s` creates a debug dump in `uncompressed` under the working directory. The bridge does not need the debug dump.
- On the default path, the constructor only loads data. The write paths are ToJson, Patch, and Dump. Source review found no step that modifies Game.exe or Game.ini in this flow. Verify input preservation at runtime by comparing hashes before and after execution.

[WolfTL.cpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfTL.cpp), [WolfRPG.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/WolfRPG.hpp), [WolfDataBase.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/WolfDataBase.hpp).

## Formats and limitations that affect the bridge

1. **Legacy and Unicode encodings.** `MagicNumber` identifies Unicode by byte `0x55` at a specified position. `FileCoder` has branches for UTF-8 and Shift-JIS/CP932. The `s_isUTF8` state is static and global across runtime objects. Test mixed-encoding datasets separately even if each file can be read on its own. On Windows, the CP932 write path calls `WideCharToMultiByte` without requesting an error for characters it cannot represent. Full Vietnamese support on the legacy runtime needs a separate renderer or encoding solution. Writing UTF-8 into a CP932 file is insufficient. [FileCoder.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/FileCoder.hpp).
2. **CommonEvent version.** WolfTL preserves the version byte separately and permits more than one Unicode header. `0x93` and `0xCC` use the v3.5 compression branch. Other version bytes are preserved on write. This better fits the `...c9` header observed in the game under investigation. The parser still needs to be verified against all records in that game. [CommonEvents.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/CommonEvents.hpp).
3. **Maps can be skipped silently.** `loadMaps` scans recursively for `.mps` files and skips files that raise `WolfRPGException`. The bridge must compare the input and dump inventories to verify coverage even when the exit code is 0. [WolfRPG.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/WolfRPG.hpp).
4. **Database discovery.** WolfTL finds `.project` and `.dat` pairs in BasicData, excluding `SysDataBaseBasic.project`. It exports schemas, field names, numeric data, and string values together. Identify which strings are visible to players before translating. [WolfRPG.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/WolfRPG.hpp), [Database.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/Database.hpp).
5. **Command JSON includes technical data.** The fields include `code`, `codeStr`, `stringArgs`, and `intArgs`. Common events also include `index`, and map pages use `list`. Strings can be paths, comments, labels, or comparison conditions. Message 101 and Choices 102 can be classified directly. Picture 150 requires checking the picture type. SetString and Database or CommonEvent arguments require evidence of how they are used. Preserve metadata and modify only the selected JSON pointers. [Command.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/Command.hpp), [Map.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/Map.hpp).
6. **Archives and fonts.** WolfTL reads `.dat`, `.project`, and `.mps` files. Extract `.wolf` archives separately. Game.dat JSON contains the title, message, and font. Decide separately whether to translate the title or change the font and keep font names intact unless a font change is intended. Verify fonts, text fitting, save/load, and Vietnamese rendering in the game after repacking and reading back the output. [README](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/README.md), [GameDat.hpp](https://github.com/Sinflower/WolfTL/blob/77aca5017170d1c22190e695c60e4c9de75773e4/WolfTL/WolfRPG/GameDat.hpp).

## Alternatives reviewed

- **wolftrans_py.** The Python port at commit `d9b900434a2e0bfa6a8a6b30314c90afd10ade02` provides core parsers for the required formats and a UTF-8 option. CommonEvents accepts only the Unicode magic ending in `0x90`. The observed header ends in `0xc9`. One decoder branch drops invalid bytes, and the writer has an encoding fallback. These behaviors rule out using it as-is for lossless handling. The CLI adds ruamel.yaml and colorama. LICENSE declares the Unlicense, while setup.py still lists MIT. [README](https://github.com/UserUnknownFactor/wolftrans_py/blob/d9b900434a2e0bfa6a8a6b30314c90afd10ade02/README.md), [CommonEvents](https://github.com/UserUnknownFactor/wolftrans_py/blob/d9b900434a2e0bfa6a8a6b30314c90afd10ade02/wolfrpg/common_events.py), [FileCoder](https://github.com/UserUnknownFactor/wolftrans_py/blob/d9b900434a2e0bfa6a8a6b30314c90afd10ade02/wolfrpg/filecoder.py), [requirements](https://github.com/UserUnknownFactor/wolftrans_py/blob/d9b900434a2e0bfa6a8a6b30314c90afd10ade02/requirements.txt), [LICENSE](https://github.com/UserUnknownFactor/wolftrans_py/blob/d9b900434a2e0bfa6a8a6b30314c90afd10ade02/LICENSE), [setup.py](https://github.com/UserUnknownFactor/wolftrans_py/blob/d9b900434a2e0bfa6a8a6b30314c90afd10ade02/setup.py).
- **Original Ruby Wolf Trans.** Licensed under MPL-2.0, with the reviewed README at commit `dcf5d7625868e38597e161bf1e3f383841785de1` from 2017. It requires Ruby, and the CLI warns that it deletes the output if it already exists. This workflow was ruled out for the new integration. [README](https://github.com/elizagamedev/wolftrans/blob/dcf5d7625868e38597e161bf1e3f383841785de1/README.md), [LICENSE](https://github.com/elizagamedev/wolftrans/blob/dcf5d7625868e38597e161bf1e3f383841785de1/LICENSE).
- **Translator++/WolfJS.** The author reported automatic version detection and control over read and write encodings starting with WolfJS 1.2. This is a larger application, and the review did not establish that a standalone parser package with a suitable contract and license was available. [Author's changelog](https://dreamsavior.net/translator-ver-5-10-31-automatic-character-encoding-for-wolf-rpg-engine/).

## Integration acceptance criteria

WOLF display codes are case-sensitive. They include bracketless codes such as `\>`, `\.`, `\^`, and `\E`, forms with signs such as `\f+[n]`, variables such as `\v1[n]`, and nested variables. The bridge preserves the literal codes in each occurrence's `tokens` and adds an order check to QA. Reading the binary back alone cannot detect codes accidentally deleted during translation. [Engine manual on special words](https://smokingwolf.github.io/tool_wolf_rpg_editor/help/06specialword.html).

- Pin the source, hash, and license for the binary and dependencies. Commands run offline after setup.
- Verify that input hashes remain identical and keep new output separate from the game and saves.
- Compare the inventory of `.mps` files and database pairs with the dump and report any missing sources.
- Require a byte-identical round trip with no edits for recognized formats. If normalization or decryption occurs, report the specific file and reason and check decoded equality and metadata outside the text.
- Try synthetic Vietnamese text with tokens, line breaks, brackets, and a length different from the source. Repack and extract it again, then require an exact match.
- Use synthetic fixtures to check malformed or missing IDs, stale source or hashes, and edits restricted to allowlisted fields. Keep real game data out of the tests and repository.
- Report the verified parser coverage and identify any runtime or font behavior still awaiting a playtest.
