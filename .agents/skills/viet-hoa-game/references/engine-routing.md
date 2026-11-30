# Choose tools based on engine evidence

Record the engine indicators, version, observed text format, and extraction and rebuild requirements in `ENGINE.md`. Choose the matching route in the [tool guide](../../../../docs/tools.md) before preparing the source files.

| Indicators | What to investigate | Built-in support in ViLocalization |
| --- | --- | --- |
| Flat UTF-8 JSON object with string values only | Verify the keys and where the game loads the file | Built-in extraction and rebuild adapter |
| `BasicData/CommonEvent.dat`, `.dat`/`.project` databases, and `MapData/*.mps` | WOLF RPG. Supply the extracted `Data` directory | `extract-engine <project> wolf-rpg <Data>` uses WolfTL v0.6.2 on Windows. Verify database and runtime selection for the game |
| `resources/app.asar`, Electron/Tyrano | Inspect the ASAR for data, scenarios, and scripts. Trace the resource loader | Offline extraction script. Parsing and repacking depend on the game |
| `data/System.json` or `www/data`, `js/rpg_core.js`/`rmmz_core.js` | RPG Maker MV/MZ. Check the engine name in the core script | `extract-engine <project> mv <www>` or `extract-engine <project> mz <root>`. Read `mv-report.json` or `mz-report.json` for sources outside the corpus |
| `Data/*.rvdata2`, `Game.rgss3a` | RPG Maker VX Ace, Marshal serialization, and its archive format | Inspect the format and choose a matching reader and writer |
| `game/tl/`, `.rpy`, `.rpyc`, `.rpa` | Ren’Py. Identify native translation IDs and the active script source | Use `renpy` for staged `game/tl/vi/` templates or [`renpy-game`](../../../../docs/tools.md#renpy-game-overlay) for a new native overlay from the detected game root |
| `*_Data/Managed` or `GameAssembly.dll` with metadata | Unity. Identify the string table, asset, or loader | Use `inspect-unity` with `unity` for selected flat JSON TextAssets. For other supported sources, review candidate groups before using [`unity-game`](../../../../docs/tools.md#unity-game-candidates-and-writeback) |
| `project.godot`, `.tscn`/`.tres`, `.pck` | Godot. Determine whether the input is a source project or a packaged PCK export | `extract-engine <project> godot <staging>` handles text properties in Godot 4 text-format scenes and resources. A PCK-only build needs a game-specific writer |
| `Engine/`, `.pak`/`.utoc`/`.ucas` | Unreal | Identify the version, container, and text in `.locres` or `.uasset` files |
| `data.win`/`game.unx` with `FORM`, `GEN8`, `STRG` | GameMaker | Track literals by occurrence so replacements affect only the intended entries |
| `xp3`, `ypf`/`ystb`, `Scene.pck` | Visual novel engines | Identify the container, encoding, and byte spans before choosing an extractor |

Add an engine-specific tool or module only when the game needs it. Record its source, version, license, and dependencies. Start with the [bundled tools](../../../../docs/tools.md) and select any additional extractor or repacker based on the observed format and version.

Read the source before bringing a sample script into the project. Replace hardcoded paths with the game's input paths and check imports, dependencies, output, and the identity round trip. Keep each tool's license, especially for third-party modules. Download only the files you need.
