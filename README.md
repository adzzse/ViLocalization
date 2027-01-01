# ViLocalization

[Tiếng Việt](README.vi.md)

ViLocalization is a workspace for translating games into Vietnamese with a coding agent. Each game has its own style guide, conventions for forms of address, character profiles, glossary, translation batches, and QA checks. Your current agent translates directly by default, so no additional API key is required. The repository includes tools for batching, QA, text fitting, and extraction.

The workflow moves from **survey and source preparation → spec approval → research and style guide → pilot → translation → QA → rebuild → playtest → patch**.

## Setup

- **Node.js 22+**
- **Python 3.10+** for ZIP packaging, text fitting, ASAR, or WOLF RPG

Clone the repository and open the `ViLocalization` directory.

```powershell
git clone https://github.com/adzzse/ViLocalization.git
cd ViLocalization
```

The core workflow runs with Node.js and Python. For Unity `.assets` files, install UnityPy separately using the [Unity instructions](docs/tools.md#unity-textasset).

## Localize your first game

Open the ViLocalization project in your coding agent and send this prompt.

```text
Use $viet-hoa-game to localize <game name and version> from <source language> into Vietnamese. Game files: <path>.
```

The [localization skill](.agents/skills/viet-hoa-game/SKILL.md) is stored in the [repository-local skill directory that Codex reads](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills). If the skill is missing from the list, start a new chat from the repository or ask the agent to read the file directly. To try the workflow manually with a flat JSON string table, run the following commands.

```powershell
node scripts/workflow.mjs init my-game en
node scripts/workflow.mjs extract projects/my-game examples/flat-json/strings.en.json
node scripts/workflow.mjs batch projects/my-game
node scripts/workflow.mjs status projects/my-game
```

Complete the research notes and style guide before translating. For the demo data, build with the sample translation.

```powershell
Copy-Item examples/flat-json/b001_text.part01.jsonl projects/my-game/E/
node scripts/workflow.mjs build projects/my-game
```

The output is `projects/my-game/build/strings.vi.json`. The source remains intact in `original/`. The corpus field `en` inherits its name from VH and holds the original text in any source language. Set the source language in the `init` command to match the game, such as `ja`, `ko`, or `zh-CN`.

## Engine workflow

After `init`, extract text with `node scripts/workflow.mjs extract-engine <project> <engine> <source-directory>`. Run `batch`, [generate and approve the standard SPEC](docs/spec.md) using [shared Translation Preferences](translation-preferences.json), and translate in `E/`. Then run `build` to check QA, rebuild the output, and create a ZIP in `build/preview-r<N>/`.

| `<engine>` | Supported input |
| --- | --- |
| `mv`, `mz` | The `www` directory for [RPG Maker MV](docs/tools.md#rpg-maker-mv), or the root containing `data/` and `js/` for [RPG Maker MZ](docs/tools.md#rpg-maker-mz). |
| `wolf-rpg` | The extracted `Data` directory for [WOLF RPG](docs/tools.md#wolf-rpg-on-windows) on Windows. |
| `renpy` | Native [Ren’Py](docs/tools.md#renpy) translation templates in `game/tl/vi/`. |
| `renpy-game` | [Ren’Py game root](docs/tools.md#renpy-game-overlay) with loose scripts or supported archives. Generates a native Vietnamese overlay. |
| `godot` | Selected text-format scenes and resources from a copy of the [Godot 4](docs/tools.md#godot-4) source project. |
| `unity` | Flat UTF-8 JSON in selected TextAssets within [Unity](docs/tools.md#unity-textasset) `.assets` files. |
| `unity-game` | [Unity game root](docs/tools.md#unity-game-candidates-and-writeback) with reviewed candidates from resources or supported code literals. |

Check the extraction scope and test a build in the engine before translating at scale. For other formats, use a [custom reader and writer](docs/workflow.md#add-an-engine-adapter) with the same corpus, batches, and QA.

## Tools and documentation

`vendor/` contains the bundled tools and their licenses. Refer to `sources.lock.json` for SHA-256 hashes to verify local files.

The skill also covers source inventory and coverage, canary tests, scene-by-scene dialogue review, text fitting, save/load checks, and patch verification. The repository provides the following tools.

- `scripts/fit_text.py` suggests line breaks for a given width and line count while leaving the input file intact.
- `vendor/asar/unpack_asar.py` extracts an ASAR archive offline to a new directory and preserves the original archive.
- `scripts/wolf_rpg.py` uses the pinned version of WolfTL. `scripts/engines/` contains readers and writers for Ren’Py, Godot, and Unity.

- [Workflow, corpus schema, and engine adapters](docs/workflow.md)
- [Keep rollback builds and clean up old previews](docs/workflow.md#clean-up-old-previews)
- [Using the tools](docs/tools.md)
- [Sources, upstream changes, and licenses](docs/sources.md)

## Hand off or resume a translation

- A Git clone contains the workflow. To hand off a translation, share the complete `projects/<slug>/` directory separately, including the source files, translations in `E/`, style guide, and progress notes. Keep an independent backup of that directory.
- The recipient needs the matching game version and should update paths for their machine. Open the repository and give `$viet-hoa-game` the path to the project to resume.
- Git ignores `tools/`. Share any additional tools the game needs separately, along with their instructions and licenses. Include `.agents/`, `vendor/`, and their licenses when sharing the repository.
- Keep personal configurations and API keys private. Review the output in `build/` and back up the game files before installing the Vietnamese patch.

## License

ViLocalization's own code and documentation are available under the [MIT License](LICENSE). The bundled tools have their own [licenses and notices](docs/sources.md).
