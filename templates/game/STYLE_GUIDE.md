# Vietnamese localization style guide

Status — Research required before translation.

## Setting and tone

Record the genre, period, narrative voice, level of formality, and how to handle humor and profanity based on the original.

## Forms of address

Record general conventions here. Consult `relationships.md` for forms of address by character pair and scene. When evidence about gender or relationships is missing, use names or titles, or omit the subject. Record lines that need verification in `followups.md`.

## Names and terminology

Settle terms in `glossary.tsv`. Note which terms are kept as written, translated by meaning, or transliterated. Use `chúng ta` when including the listener and `chúng tôi` when excluding the listener. Use a distinct register for dialogue, documents, and UI.

## Technical constraints

Preserve IDs, variables, control codes, tags, subtitle timing, and line breaks according to `qa.json`. In JSONL, encode a real line break as the JSON escape `\n` and the two literal characters backslash and n as `\\n`. Add engine-specific codes to `qa.json` or the source row's `tokens` field before the pilot.

## Examples from the game

Record the original line, approved translation, context, and rationale to guide later batches.

## Additional decisions

| Date | Decision | Relevant ID or scene | Rationale |
| --- | --- | --- | --- |
