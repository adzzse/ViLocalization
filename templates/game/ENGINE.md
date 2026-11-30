# Engine contract

The built-in adapter accepts flat UTF-8 JSON objects such as `{ "id": "source text" }`. RPG Maker's nested JSON requires its own adapter. For an actual game, record the engine and version, text location, encoding, archive, extraction and rebuild tools, and fonts.

## Commands and verification

Record the commands for extraction, rebuilding, comparison against untranslated data, and comparison of translations against `final.json`. Keep the source intact and IDs stable. Add speaker, scene, and order when supported by in-game evidence. Give each occurrence its own ID, including occurrences with identical text.

## Fonts and layout

- Identify the fonts actually used for dialogue, character names, and UI. Record the file or asset and fallback for each area.
- Check glyph coverage. Record the `cmap` or glyph table results for Vietnamese characters in NFC and characters from the corpus, missing code points, and which fonts cover them.
- If the game accepts names or runtime text, record the NFC and NFD test strings, results, and pending checks.

Check dialogue box width, line count, and subtitles. Measure actual rendered width in addition to checking character limits.

## Installation, rollback, and game updates

Record the changed files, original hashes and version, backup location, and how to restore it. Close the game before installing the requested patch. Test save/load and a representative scene after installation. When the game updates, keep the old version and create a new project. Reuse a translation only after checking its ID, source text, and context.
