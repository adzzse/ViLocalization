# Tool sources and licenses

The repository stores its tools directly in `vendor/`. The `sources.lock.json` manifest groups files by purpose and records their local paths and SHA-256 hashes. `npm run check:sources` verifies the files offline using the local test suite. The WOLF bridge also uses `asset_sha256` to verify the executable before running it. Engine selection and the translation workflow are independent of the manifest.

## Included tools

| Component | File | License |
| --- | --- | --- |
| Batch builder | `vendor/vh-workflow/build_batches.cjs` | [MIT](../vendor/licenses/VH-Workflow-Skill.txt) |
| Text fitting | `vendor/text-fitting/layout.py` | [MIT](../vendor/licenses/python-tools-MIT.txt) |
| ASAR unpacking | `vendor/asar/unpack_asar.py` | [MIT](../vendor/licenses/python-tools-MIT.txt) |
| WOLF RPG binary reader/writer | `vendor/wolftl/WolfTL.exe` | [MIT](../vendor/licenses/WolfTL.txt), with notices for [CLI11](../vendor/licenses/WolfTL-CLI11.txt), [LZ4](../vendor/licenses/WolfTL-lz4.txt), and [JSON](../vendor/licenses/WolfTL-json.txt) |

Retain copyright notices and full license texts when distributing third-party code. Rights to game assets require separate authorization. The batch builder records upstream provenance separately in the manifest. The Python tools use local file versions, hashes, and licenses.

## Behavior to preserve

- The batch builder groups dialogue by scene and preserves IDs. The `en` field can hold any source language. The local version removes one BOM from the start of the corpus and escapes backslashes, CR, and LF in the dialogue transcript to distinguish line breaks from literal characters. The corpus remains authoritative.
- The ASAR unpacker checks the header, paths, data ranges, duplicate names, links, and sidecar sizes before writing. It requires a new output directory and preserves the source archive. The local version requires explicit `size` and `offset`, uses exclusive writes to avoid overwriting files, and publishes the output directory only after extracting every file. On failure it cleans up the temporary directory so you can retry.
- The fitting tool only proposes changes. If the initial estimate misses a layout that fits the box, the CLI tries the allowed row counts. The local regression suite tests the core module. The local version merges adjacent separators to preserve full-width spaces within a line.
- The Node.js checks enforce case-sensitive tokens, coverage, revisions, and structure before rebuild.
- The Unity workflow loads UnityPy 1.25.4 (MIT) from a separate Python environment. The repository pins the version in `scripts/engines/requirements-unity.txt`. The repository's Ren’Py, Godot, and Unity scripts implement verified formats and use synthetic fixtures. See [UnityPy 1.25.4](https://pypi.org/project/UnityPy/1.25.4/).

## Optional Unity and Ren’Py backend

`unity-game` and `renpy-game` call [S0ra233/Game-translation-skill](https://github.com/S0ra233/Game-translation-skill/tree/b44bcc51952eef1875f8b7afefe2df9189cf753b) at `b44bcc51952eef1875f8b7afefe2df9189cf753b` ([MIT](https://github.com/S0ra233/Game-translation-skill/blob/b44bcc51952eef1875f8b7afefe2df9189cf753b/LICENSE)). The checkout is installed separately under `tools/`. The bridge checks the revision and tracked files before loading it. The optional Python and .NET tools have their own licenses and setup instructions. See [setup](tools.md#install-the-optional-game-translation-backend).

## Updates

Preserve local changes, review the diff, dependencies, and licenses, and update the SHA-256 hashes for changed files in the manifest. `upstream_sha256` is the hash of the version originally imported. `modified: false` requires the file to still match that hash. Preserve vendor file bytes across checkouts for consistent results on Windows and Linux.

Run `npm run demo`. With the local test suite available, also run `npm test` and `npm run test:tools`. When changing an adapter, demonstrate a round trip and retest the affected parts of the game. See the [tool instructions](tools.md) and [verification workflow](../.agents/skills/viet-hoa-game/references/translation-workflow.md).
