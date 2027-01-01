# Reviewing a Vietnamese translation

Run commands from the repository root. Replace `P` with the project directory. Review commands print JSON and leave the corpus, translations, SPEC and build output untouched. Keep generated material with the private project. Use a new directory for each handoff.

## Review levels

Use the approved level from the [project SPEC](spec.md). All levels require a translation in context, technical checks, terminology and relationship checks, resolution of findings and package verification. Keep the existing workflow for legacy projects with no structured SPEC.

| Level | Reading and verification | Additional evidence keys |
| --- | --- | --- |
| Basic | Review risky scenes and flags. Report the actual sample and remaining unread IDs | None |
| Standard (default) | Read all scenes, compare branches, check revision regressions and independently review high-risk lines | `branches`, `regression`, `independent-risk` |
| Deep | Cover the standard checks with a second independent full read and deeper prose editing | `branches`, `regression`, `independent-full`, `editing` |

Record each required key as a layer using the same snapshot and evidence format as semantic and editorial checks. Include the reviewed IDs or scene ranges and the log location. For a genuinely absent feature, document the evidence for its absence. A manual attestation is only as reliable as the recorded review. Check `reviewPlan.pending` and `reviewPlan.status` in quality-report. A pass covers the language review only. Check technical, package and runtime layers separately. A new SPEC invalidates previous snapshot evidence.

## Six passes

1. Translate by scene from source, preserving intent, speaker, listener, third parties, technical tokens and choice consequences. Mark uncertain IDs. Follow the existing [pilot and translation workflow](workflow.md).
2. Read every reachable conversation in order. Compare shared lines before and after each branch with every applicable path. Check both directions of address, changes in status, flashbacks, roleplay and configurable relationships. Omit unnecessary pronouns on shared lines when the meaning remains clear. Keep voice samples and exceptions with evidence in the character and relationship files.
3. Check each entity across dialogue, nameplates, choices, journals, maps, quest notifications, codex, items, achievements and gallery. Compare lower-case uses, aliases, quantities and destinations. Check what clicking a choice actually does.
4. Read Vietnamese alone for rhythm, register and repeated pronouns. Then compare with the original for idioms, agency, negation, ambiguity, emotion and omissions. Distinguish narration, interior monologue, speech and interface text.
5. Review the merged text independently before consulting previous suggestions. Compare a fresh `final.json` with source by ID, including unchanged lines. Another task can use the handoff. Record which scenes were actually read. A scan cannot certify meaning.
6. Recheck changed and related IDs, then run technical QA, build, readback and package verification. Follow the existing playtest and installation approvals. Record package and runtime evidence separately.

## Rules and context

### Shared UI and gameplay glossary

After batching, run `node scripts/workflow.mjs glossary P` for the effective entries before translating UI. Run `node scripts/workflow.mjs audit-terms P` to compare the draft. Use the existing `--inherit-vi` mode for inherited translations. Each finding includes the source, actual row, expected Vietnamese wording, context and origin. Review findings are suggestions. Neither command changes game text.

Apply the user's latest decision first. Record game-specific choices in P/glossary.tsv. Each game overrides [Ren’Py](../glossaries/renpy.tsv), which overrides [shared gameplay](../glossaries/gameplay.tsv) and [shared UI](../glossaries/ui.tsv). The Ren’Py layer activates for renpy and renpy-game adapters or corpus paths ending in .rpy or .rpyc. A shared alias has its own lookup key. Overriding Settings leaves Preferences intact.

For example, a project can use this tab-separated glossary. Keep the existing columns in a populated project and append the optional `match` column at the end.

```tsv
source	vi	category	match
Gallery	Bộ sưu tập	ui	label
Settings	Tùy chọn	ui	label
Harbor	Bến Cảng	place	phrase
```

- `label` compares the entire source and target, ignoring case, extra whitespace and Unicode composition differences. Use it for actions and menus. It applies to text rows without a speaker and skips dialogue and story choices. A reader can set `ui: true` for known UI or `ui: false` to exclude a non-UI text row. Check ambiguous strings manually, especially when the engine provides no UI metadata.
- `phrase` uses the original terminology check across text types. Only use it for a term shared with dialogue when the wording really applies throughout. With a blank match column, a shared label or an entry categorized ui, menu, settings or action defaults to label. Other local entries retain phrase matching.
- Prefer short action verbs, noun labels for screens and Vietnamese sentence case. Distinguish Load (Tải), Load Game (Tải bản lưu) and Reload (Tải lại). A menu Gallery can be Thư viện while a building in a story can be phòng tranh. Verify what the Back button does before changing it.
- Handouts from both export-handoff and review-handoff contain `glossary.effective.json`. The effective glossary participates in review hashes. Recheck stale decisions after changing rules. Select reusable terms after review and keep story names and local exceptions in the project.

### Project rules

Use UTF-8 TSV with one line per rule, no embedded tabs or line breaks. Keep the old glossary header `source vi category note` (tab-separated) or append the columns in [the template](../templates/game/glossary.tsv). The existing `vi` and `category` fields hold the canonical target and entity type. Use one source spelling per row. Separate aliases and forbidden renderings with `|`. Set `policy` to `keep` for exact case, `translate` for case-insensitive target checks, or `context` for ambiguous terms. Record the scope and source IDs in `context` and `evidence`. Set `locked` to `yes` for high priority on direct violations. Case variants remain suggestions. Never replace all matches automatically.

Copy [relationships.tsv](../templates/game/relationships.tsv) into older projects when needed. Use a row per direction. Only `speaker` and at least one check are required. Set `listener` only when the reader supplies that field. Use `scene` for a narrower rule. A blank filter matches all. Use a literal substring of the original condition in `guard`, a substring of the active branch in `condition`, or the special value `shared` for neighboring shared lines. Each populated `self` and `address` field expects one of its pipe-separated phrases. Any `forbidden` phrase triggers review. Prefer forbidden terms alone where omission is natural. Document exceptions in relationships.md.

```tsv
speaker	listener	scene	guard	condition	self	address	forbidden	evidence
K		greeting	family_mode	else			ba|con	greeting line 9
K		greeting	family_mode	shared			ba|con	greeting lines 6 and 11
```

```sh
node scripts/workflow.mjs review-context P path/to/game
node scripts/workflow.mjs concordance P "Harbor"
node scripts/workflow.mjs audit-terms P
node scripts/workflow.mjs audit-relationships P
node scripts/workflow.mjs audit-duplicates P
node scripts/workflow.mjs audit-language P
```

The optional Ren’Py command reads source .rpy scripts under the supplied game root. It matches unique simple double-quoted lines by text and speaker, preferring the scene label. It records indentation-based if/elif/else and menu hints in a new `review-context.json`. Inspect the script before acting. Multiple matches, jumps, computed text, nested paths and complex statements can leave gaps. Preserve the old file separately before regenerating. Other readers can supply scene, speaker, listener, guard, branch and shared metadata directly.

Concordance searches source and target text, IDs, keys, speakers and scenes. Duplicate checks group exact sources, casing or punctuation variants, sentences of 5–24 words differing by one word and reused targets. Language checks highlight selected literal phrases and differing translations of a repeated choice. Supply a verified destination ID as `nextId` on the choice row when known. Otherwise the check uses the adjacent line in the same scene and file. Follow remaining branches manually. Warnings are candidates, including intentional variants and common words. Use source scripts to decide.

## Revision and decisions

```sh
node scripts/workflow.mjs review-start P previous-final.json
node scripts/workflow.mjs review-status P
node scripts/workflow.mjs review-record P decisions.jsonl
node scripts/workflow.mjs review-findings P
node scripts/workflow.mjs review-diff P
node scripts/workflow.mjs quality-report P
node scripts/workflow.mjs review-handoff P path/to/new-export
```

For a project explicitly using existing Vietnamese translations in `corpus.jsonl`, append `--inherit-vi` to review commands. Later E revisions always win. This mode applies only to review. Use the project's documented writer and inherited-text QA for packaging. Never use it to count source placeholders as translations.

Start once after translation. Omit the baseline argument to freeze the current map. An external baseline must contain the same corpus IDs and string values. The command creates `review/baseline.json` and `review/ledger.json`. Archive the entire directory outside that path before starting a new cycle. Baseline and corpus hashes are checked on resume. Use `review-diff P previous-final.json` for read-only comparison without starting a ledger.

Write corrections in E first. Record one decision per ID per input file with the exact current Vietnamese text. Allowed states are reviewed (read and kept), edited, flagged, verified and accepted. Flagged issues and accepted exceptions require reasons. Verify all findings for an ID before closing it. Unrecorded or stale IDs are unreviewed. Changing the line, nearby same-scene wording, context or review rules invalidates prior decisions. Progress groups by batch, file and scene. Review findings also include manual flags until verified or accepted.

```jsonl
{"id":"example-1","vi":"Đến bến cảng.","status":"accepted","reason":"Generic harbor in the prologue, confirmed by the next line."}
{"id":"example-2","vi":"Về thôi.","status":"verified"}
```

The diff separates changed and unchanged IDs, verified fixes, unresolved findings, possible regressions, related unchanged lines and exceptions. Both versions use the current rules. Check neighbors, repeated sources and related entities even when the diff shows no change to a line. Counts of findings can exceed counts of lines.

## Evidence and handoff

Coverage refers to inventoried nonblank IDs. Check dynamic strings and excluded sources separately. Technical QA uses the existing validator. Terminology and relationship results cover matching configured rules only. Missing coverage of a rule set yields NOT_RUN. Semantic, editorial, package and runtime checks require evidence. Record each in a JSONL file with `review-record` using the current `quality-report` snapshot, layer, status (PASS, FAILED or NEEDS_REVIEW), and a reason referencing the actual log, scope and artifact hash. A changed snapshot invalidates these attestations. Confirm the actual package hash again after rebuilding. No review command opens the game.

```jsonl
{"layer":"package","snapshot":"replace-with-current-snapshot","status":"PASS","reason":"Record actual artifact SHA-256 and readback log here."}
```

The handoff includes the existing translation TSV export and SPEC, plus review references, frozen baseline, ledger, decisions, open findings, progress CSV, quality report and RESUME.md. Use it alongside a matching project backup. Reconcile snapshot, next occurrence, outstanding findings and permissions before continuing. Generate a fresh handoff after changes. Keep PROGRESS.md as a milestone summary and obtain live counts from the ledger.
