import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { extractEngine, extractFlatJson, inspectUnity, projectAdapter } from './adapters.mjs';
import { loadEdits, nextEditFile } from './edits.mjs';
import { compactModelTsv, readHandoffTable, writeHandoff } from './handoff.mjs';
import { pruneBuilds } from './preview-builds.mjs';
import { decodeUtf8, fail, json, readJson, readRows, withExtractionLock, write } from './project-files.mjs';
import { compileQaConfig, normalizationWarning, validateLiteralTokens, validateTranslation } from './qa.mjs';
import { resolvePython } from './python-runtime.mjs';
import { review, reviewCommands } from './review.mjs';
import { initSpec, specCommand } from './spec.mjs';

export { extractFlatJson } from './adapters.mjs';
export { parseTable } from './engines/flat-json.mjs';

export { compileQaConfig, validateTranslation } from './qa.mjs';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const languageTag = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export function initProject(slug, language, base = path.join(ROOT, 'projects')) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 64 ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(slug)) fail('Use a short lowercase game slug, e.g. my-game.');
  if (!languageTag.test(language)) fail('Specify a source language, e.g. en, ja, zh-CN.');
  const work = path.join(base, slug);
  fs.mkdirSync(base, { recursive: true });
  fs.mkdirSync(work); // An existing project must never be replaced.
  fs.cpSync(path.join(ROOT, 'templates/game'), work, { recursive: true });
  initSpec(work, language);
  for (const folder of ['original', 'E', 'build']) fs.mkdirSync(path.join(work, folder));
  write(path.join(work, 'project.json'), json({ name: slug, source_language: language, target_language: 'vi', adapter: null }));
  return work;
}

function validateCorpus(rows) {
  const ids = new Set();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id || /[\r\n\0]/.test(row.id) || ids.has(row.id) ||
        typeof row.en !== 'string' || typeof row.vi !== 'string' || !['dlg', 'choice', 'text'].includes(row.kind) || row.dupOf) {
      fail('Invalid corpus row or duplicate ID; keep distinct occurrences separate.');
    }
    ids.add(row.id);
  }
}

function loadCorpus(work) {
  const rows = readRows(path.join(work, 'corpus.jsonl'));
  validateCorpus(rows);
  const project = readJson(path.join(work, 'project.json'));
  const adapter = projectAdapter(work, project.adapter);
  const source = adapter?.load?.(work, project, rows);
  return { rows, project, adapter, source };
}

export function buildBatches(work) {
  loadCorpus(work);
  if (fs.existsSync(path.join(work, 'B/manifest.json'))) fail('Batches already exist; keep their IDs stable when resuming.');
  if (fs.readdirSync(path.join(work, 'E')).some(name => name.endsWith('.jsonl'))) fail('Review existing edits before creating batches.');
  const result = spawnSync(process.execPath, [path.join(ROOT, 'vendor/vh-workflow/build_batches.cjs')], {
    cwd: work, encoding: 'utf8', env: { ...process.env, LIMIT: '15000' }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(result.stderr || 'Batch builder failed.');
  return JSON.parse(fs.readFileSync(path.join(work, 'B/manifest.json'), 'utf8'));
}

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function loadManifest(work, corpus, manifest = readJson(path.join(work, 'B/manifest.json'))) {
  const expected = new Set(corpus.filter(row => row.en.trim()).map(row => row.id));
  const assigned = new Set();
  const names = new Set();
  for (const batch of manifest) {
    if (!/^b\d+_(dialogue|choices|text)$/.test(batch.name) || names.has(batch.name)) fail('Invalid or repeated batch name.');
    names.add(batch.name);
    for (const id of batch.ids) {
      if (!expected.has(id) || assigned.has(id)) fail('Manifest has an unknown, empty or repeated ID: ' + id);
      assigned.add(id);
    }
  }
  if (assigned.size !== expected.size) fail('Manifest does not cover every source ID.');
  return { manifest, expected };
}

function summarizeNextBatch(manifest, edits, byId) {
  for (const batch of manifest) {
    const missing = batch.ids.filter(id => !edits.has(id));
    if (!missing.length) continue;
    const result = { name: batch.name, missing: missing.length };
    for (const [field, key] of [['scene', 'scenes'], ['speaker', 'speakers']]) {
      const values = new Set(missing.map(id => byId.get(id)[field])
        .filter(value => typeof value === 'string' && value.trim()));
      if (values.size) result[key] = [...values];
    }
    return result;
  }
  return null;
}

function diffEdits(work, batchName) {
  const { rows } = loadCorpus(work);
  const { manifest } = loadManifest(work, rows);
  const batches = batchName === undefined ? manifest : manifest.filter(batch => batch.name === batchName);
  if (batchName !== undefined && !batches.length) fail('Unknown batch: ' + batchName);
  const history = new Map();
  loadEdits(work, manifest, history);
  const byId = new Map(rows.map(row => [row.id, row]));
  const changes = [];
  for (const batch of batches) {
    for (const id of batch.ids) {
      const revisions = history.get(id);
      if (!revisions || revisions.length < 2) continue;
      const from = revisions[0];
      const to = revisions.at(-1);
      if (from.vi === to.vi) continue;
      const { en, scene, speaker } = byId.get(id);
      const change = { id, batch: batch.name, en };
      if (typeof scene === 'string' && scene.trim()) change.scene = scene;
      if (typeof speaker === 'string' && speaker.trim()) change.speaker = speaker;
      changes.push({ ...change, from, to });
    }
  }
  return changes;
}

export function appendBatch(work, selection) {
  const name = path.basename(selection, '.jsonl');
  const type = /^b\d+_(dialogue|choices|text)$/.exec(name)?.[1];
  if (!type || path.extname(selection) !== '.jsonl') fail('Name the selection bNNN_dialogue.jsonl, bNNN_choices.jsonl or bNNN_text.jsonl.');
  return withExtractionLock(work, () => appendSelection(work, selection, name, type));
}

function appendSelection(work, selection, name, type) {
  const { rows, project, adapter } = loadCorpus(work);
  if (!(adapter ? adapter.allowsAppendBatch : project.adapter === null)) {
    fail('append-batch is for custom adapters and WOLF RPG. Use the engine extractor for other managed sources.');
  }
  const additions = readRows(selection);
  validateCorpus(additions);
  const kind = { dialogue: 'dlg', choices: 'choice', text: 'text' }[type];
  if (!additions.length || additions.some(row => row.kind !== kind || !row.en.trim() || row.vi !== '')) {
    fail('Selection must contain non-empty source rows of the batch kind with blank vi.');
  }
  adapter?.validateAppend?.(work, additions);

  const ids = additions.map(row => row.id);
  const batch = { name, type, lines: ids.length, chars: additions.reduce((sum, row) => sum + row.en.length, 0), ids };
  const manifestFile = path.join(work, 'B/manifest.json');
  const manifest = readJson(manifestFile);
  const listed = manifest.find(item => item.name === name);
  const byId = new Map(rows.map(row => [row.id, row]));
  const found = additions.filter(row => byId.has(row.id));
  if (found.some(row => !isDeepStrictEqual(row, byId.get(row.id)))) fail('Selection disagrees with existing corpus rows.');
  if (listed) {
    loadManifest(work, rows, manifest);
    if (!equal(listed.ids, ids) || found.length !== additions.length) fail('Batch name is already used by a different selection.');
  } else {
    const newIds = new Set(ids);
    loadManifest(work, rows.filter(row => !newIds.has(row.id)), manifest);
    if (found.length && !equal(rows.slice(-ids.length).map(row => row.id), ids)) fail('Selection overlaps an unfinished corpus update.');
  }

  const batchFile = path.join(work, 'B', name + '.txt');
  const escape = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
  let previous;
  const body = additions.map(row => {
    const context = escape((kind === 'text' ? row.group ?? row.scene : row.scene) ?? name);
    const header = context === previous ? '' : `## ${kind === 'text' ? 'NHÓM' : 'CẢNH'} ${context}\n\n`;
    previous = context;
    return `${header}@${row.id}${row.speaker ? ' | ' + escape(row.speaker) : ''}\nEN: ${escape(row.en)}\nVI: \n\n`;
  }).join('');
  if (fs.existsSync(batchFile)) {
    if (!listed && decodeUtf8(fs.readFileSync(batchFile)) !== body) fail('Batch text already exists with different contents.');
  } else {
    write(batchFile, body);
  }
  if (listed) return { name, lines: ids.length, appended: false };
  if (!found.length) {
    const corpusFile = path.join(work, 'corpus.jsonl');
    const bytes = fs.readFileSync(corpusFile);
    const suffix = (bytes.length && bytes.at(-1) !== 10 ? '\n' : '') + additions.map(row => JSON.stringify(row) + '\n').join('');
    write(corpusFile, Buffer.concat([bytes, Buffer.from(suffix)]));
  }
  // Publish manifest last so rerunning the same selection can finish an interrupted append.
  write(manifestFile, json([...manifest, batch]));
  return { name, lines: ids.length, appended: true };
}

function inspect(work, needsWriter = false, inheritVi = false) {
  const { rows: corpus, project, adapter, source } = loadCorpus(work);
  if (needsWriter && !adapter) fail('This project needs an engine-specific rebuild adapter. See docs/workflow.md.');
  const { manifest, expected } = loadManifest(work, corpus);
  const byId = new Map(corpus.map(row => [row.id, row]));
  const config = readJson(path.join(work, 'qa.json'));
  compileQaConfig(config);
  const printfIds = config.printf_ids;
  if (printfIds !== undefined && (!Array.isArray(printfIds) || printfIds.some(id => typeof id !== 'string' || !id) ||
      new Set(printfIds).size !== printfIds.length || printfIds.some(id => !byId.has(id)))) {
    fail('qa.json printf_ids must list distinct existing non-empty IDs.');
  }
  const printf = printfIds === undefined ? undefined : new Set(printfIds);
  const edits = loadEdits(work, manifest);
  if (inheritVi) {
    for (const { id, vi } of corpus) {
      if (expected.has(id) && !edits.has(id) && vi.trim()) edits.set(id, vi);
    }
  }
  const errors = [];
  const warnings = [];
  const translations = Object.fromEntries(corpus.map(row => [row.id, row.en]));
  for (const id of expected) {
    if (!edits.has(id)) { errors.push(id + ': missing translation'); continue; }
    const value = edits.get(id);
    const row = byId.get(id);
    const review = adapter?.reviewText?.(row, value);
    const options = review?.options ?? {};
    if (printf && !printf.has(id)) options.printf = false;
    errors.push(...validateTranslation(row.en, value, config, options).map(error => id + ': ' + error));
    for (const error of review?.errors ?? []) errors.push(id + ': ' + error);
    for (const warning of review?.warnings ?? []) warnings.push(id + ': ' + warning);
    const warning = normalizationWarning(value);
    if (warning) warnings.push(id + ': ' + warning);
    for (const error of validateLiteralTokens(row, value)) errors.push(id + ': ' + error);
    translations[id] = value;
  }
  for (const [id, error] of adapter?.reviewEdits?.(corpus, edits) ?? []) errors.push(id + ': ' + error);
  const nextBatch = summarizeNextBatch(manifest, edits, byId);
  const result = { total: expected.size, translated: edits.size, errors, warnings, nextBatch, translations, corpus, manifest,
    language: project.source_language, engineManifest: source?.engineManifest };
  return { result, adapter, source };
}

export function inspectProject(work) {
  return inspect(work).result;
}

function checked(work, needsWriter = false) {
  const inspection = inspect(work, needsWriter);
  const { errors } = inspection.result;
  if (errors.length) fail(`${errors.length} QA error(s):\n` + errors.slice(0, 30).join('\n'));
  return inspection;
}

function renderDialogue(work, { corpus, manifest, translations, language }) {
  const dialogue = new Map(corpus.filter(row => row.kind === 'dlg').map(row => [row.id, row]));
  const ids = manifest.flatMap(batch => batch.ids).filter(id => dialogue.has(id));
  if (!ids.length) return;

  const englishFile = path.join(work, 'dialogue.en.json');
  const english = fs.existsSync(englishFile) ? readJson(englishFile) : {};
  if (!english || typeof english !== 'object' || Array.isArray(english) ||
      Object.entries(english).some(([id, value]) => !dialogue.has(id) || typeof value !== 'string')) {
    fail('dialogue.en.json must map dialogue IDs to English strings.');
  }

  const sourceLabel = typeof language === 'string' && languageTag.test(language) ? language.toUpperCase() : 'SOURCE';
  const englishSource = /^EN(?:-|$)/.test(sourceLabel);
  const field = (label, value) => label + ': ' + value.replace(/\r\n?|\n/g, '\n    ');
  const inline = value => String(value).replace(/[\r\n]+/g, ' ');
  const lines = ['# Hội thoại', ''];
  let previousScene;
  for (const id of ids) {
    const row = dialogue.get(id);
    const scene = inline(row.scene ?? '(chưa rõ)');
    if (scene !== previousScene) lines.push('## CẢNH ' + scene, '');
    previousScene = scene;
    lines.push('@' + id + (row.speaker ? ' | ' + inline(row.speaker) : ''));
    if (!englishSource) lines.push(field(sourceLabel, row.en));
    const reference = Object.hasOwn(english, id) ? english[id] : '';
    const englishText = englishSource ? row.en : reference;
    lines.push(field('EN', englishText.trim() ? englishText : '[Không có]'));
    lines.push(field('VI', translations?.[id] ?? ''), '');
  }
  return lines.join('\n') + '\n';
}

function exportDialogue(work) {
  const { rows: corpus, project } = loadCorpus(work);
  const { manifest } = loadManifest(work, corpus);
  const report = renderDialogue(work, { corpus, manifest, language: project.source_language });
  if (!report) fail('No dialogue rows in the batch manifest.');
  const file = path.join(work, 'dialogue.source.txt');
  write(file, report);
  return file;
}

function exportHandoff(work, output = path.join(work, 'handoff')) {
  const { rows } = loadCorpus(work);
  const { manifest } = loadManifest(work, rows);
  return writeHandoff(work, output, rows, manifest, loadEdits(work, manifest));
}

function importTsv(work, input, batchName) {
  const incoming = readHandoffTable(input);
  return withExtractionLock(work, () => {
    const { rows } = loadCorpus(work);
    const { manifest } = loadManifest(work, rows);
    const byId = new Map(rows.map(row => [row.id, row]));
    const owners = new Map(manifest.flatMap(batch => batch.ids.map(id => [id, batch.name])));
    const selected = batchName ?? /^(b\d+_(?:dialogue|choices|text))\.(?:tsv|txt)$/i.exec(path.basename(input))?.[1].toLowerCase();
    const updates = new Map();
    let inferred;
    for (const { id, source, vi } of incoming) {
      if (updates.has(id)) fail('Duplicate TSV ID: ' + id);
      const owner = owners.get(id);
      if (!owner) fail('Unknown or unbatched TSV ID: ' + id);
      if (inferred && inferred !== owner) fail('TSV contains IDs from multiple batches.');
      inferred = owner;
      if (source !== byId.get(id).en) fail('TSV source differs from corpus for ID: ' + id);
      updates.set(id, vi);
    }
    const batch = manifest.find(entry => entry.name === (selected ?? inferred));
    if (!batch) fail(selected ? 'Unknown batch: ' + selected : 'Cannot infer batch from TSV. Specify the batch name.');
    if (inferred && inferred !== batch.name) fail('TSV IDs do not belong to batch: ' + batch.name);
    const edits = loadEdits(work, manifest);
    const changes = [];
    for (const id of batch.ids) {
      const vi = updates.get(id);
      if (vi?.trim() && vi !== edits.get(id)) changes.push({ id, vi });
    }
    const revision = changes.length ? nextEditFile(work, batch.name) : null;
    if (revision) write(revision, changes.map(row => JSON.stringify(row) + '\n').join(''), { replace: false });
    return { batch: batch.name, rows: incoming.length, changed: changes.length, revision };
  });
}

function exportModelTsv(work, batchName, destination) {
  const { rows } = loadCorpus(work);
  const { manifest } = loadManifest(work, rows);
  const batch = manifest.find(entry => entry.name === batchName);
  if (!batch) fail('Unknown batch: ' + batchName);
  const output = compactModelTsv(rows, batch);
  if (destination) write(destination, output, { replace: false });
  return output;
}

function writeFinal(work, result, report) {
  write(path.join(work, 'final.json'), json(result.translations));
  const summary = { entries: Object.keys(result.translations).length, errors: 0 };
  if (report) {
    summary.dialogue = path.join(work, 'dialogue.txt');
    write(summary.dialogue, report);
  }
  return summary;
}

export function finalize(work) {
  const { result } = checked(work);
  return writeFinal(work, result, renderDialogue(work, result));
}

export function rebuild(work) {
  const { adapter, source, result } = checked(work, true);
  const final = readJson(path.join(work, 'final.json'));
  if (!equal(final, result.translations)) fail('final.json is stale or modified. Run finalize again.');
  return adapter.build(work, source, result);
}

export function build(work) {
  const { adapter, source, result } = checked(work, true);
  const report = renderDialogue(work, result);
  const artifact = adapter.build(work, source, result);
  const summary = writeFinal(work, result, report);
  return { ...summary, warnings: result.warnings.length, first_warnings: result.warnings.slice(0, 10), artifact };
}

export function runDoctor() {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const nodeOk = nodeMajor >= 22;

  const pythonBin = resolvePython();
  const pyCheck = spawnSync(pythonBin, ['-I', '-B', '-c', 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}")'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
  });
  const pyVersion = !pyCheck.error && pyCheck.status === 0 ? pyCheck.stdout.trim() : null;
  const [pyMajor = 0, pyMinor = 0] = (pyVersion || '').split('.').map(Number);
  const pythonOk = Boolean(pyVersion && (pyMajor > 3 || (pyMajor === 3 && pyMinor >= 10)));

  const lockFile = path.join(ROOT, 'sources.lock.json');
  const lock = readJson(lockFile);
  const sourceIssues = [];
  let sourceCount = 0;
  for (const [name, entry] of Object.entries(lock)) {
    for (const file of entry.files || []) {
      sourceCount++;
      const full = path.join(ROOT, file.local);
      if (!fs.existsSync(full)) {
        sourceIssues.push(`${name}: missing ${file.local}`);
        continue;
      }
      const digest = createHash('sha256').update(fs.readFileSync(full)).digest('hex');
      if (digest !== file.sha256) sourceIssues.push(`${name}: sha256 mismatch for ${file.local}`);
      else if (!file.modified && digest !== file.upstream_sha256) sourceIssues.push(`${name}: ${file.local} differs from upstream`);
    }
  }

  const gameTranslationRoot = process.env.VILOC_GAME_TRANSLATION_ROOT || path.join(ROOT, 'tools/game-translation-skill');
  const optional = {
    unity_python: process.env.VILOC_UNITY_PYTHON
      ? { configured: true, exists: fs.existsSync(process.env.VILOC_UNITY_PYTHON) }
      : { configured: false, exists: false },
    game_translation_backend: {
      path: gameTranslationRoot,
      installed: fs.existsSync(path.join(gameTranslationRoot, 'game_translation/__init__.py')),
    },
    renpy_sdk: process.env.VILOC_RENPY_SDK
      ? { configured: true, exists: fs.existsSync(process.env.VILOC_RENPY_SDK) }
      : { configured: false, exists: false },
  };

  return {
    ok: nodeOk && pythonOk && sourceIssues.length === 0,
    node: { version: process.versions.node, ok: nodeOk },
    python: { command: pythonBin, version: pyVersion, ok: pythonOk },
    sources: { checked: sourceCount, ok: sourceIssues.length === 0, issues: sourceIssues },
    optional,
  };
}

const HELP_TEXT = [
  'ViLocalization workflow CLI',
  '',
  'Usage:',
  '  node scripts/workflow.mjs [--json] <command> [args...]',
  '',
  'Commands:',
  '  init <slug> <source-language>                  Create a new game project under projects/<slug>',
  '  spec-init <project>                            Prepare spec.json for a legacy project without replacing SPEC.md',
  '  spec-render <project>                          Generate the canonical SPEC.md from spec.json and corpus',
  '  spec-check <project> [--approved]              Verify exact layout, content and optionally approval',
  '  spec-approve <project> "1a 2b ..."             Record the user’s explicit choices after spec-check',
  '  extract <project> <flat-json>                  Extract a flat UTF-8 JSON string table',
  '  extract-engine <project> <engine> <source-dir> Extract using an engine adapter (mv, mz, wolf-rpg, renpy, renpy-game, godot, unity, unity-game)',
  '  extract-mv <project> <www-directory>           Legacy alias for: extract-engine <project> mv <www-directory>',
  '  inspect-unity <file.assets>                    List matching JSON TextAssets in a Unity .assets file',
  '  batch <project>                                Split corpus.jsonl into scene-ordered batches in B/',
  '  append-batch <project> <bNNN_type.jsonl>       Append reviewed WOLF RPG or custom-adapter rows as a new batch',
  '  export-dialogue <project>                      Export source dialogue transcript to dialogue.source.txt',
  '  export-handoff <project> [output-dir]          Export the spec and editable TSV batches for translators',
  '  import-tsv <project> <batch-file> [batch]      Import changed translations as a new edit revision',
  '  export-model-tsv <project> <batch> [file]      Export one compact source batch for model trials',
  '  status <project>                               Show translation progress, next batch, and QA diagnostics',
  '  diff <project> [batch]                         Show net translation changes across edit revisions',
  '  check <project>                                Run full QA and exit nonzero on errors',
  '  finalize <project>                             Run QA and write final.json (and dialogue.txt if dialogue exists)',
  '  rebuild <project>                              Rebuild output from an up-to-date final.json',
  '  build <project>                                Run QA, rebuild output, and update final.json',
  '  prune-builds <project> [--apply]               Preview or apply cleanup of superseded preview builds',
  '  doctor                                         Check Node, Python, vendored tool hashes, and optional backends',
  '',
  'Language review (optional --inherit-vi for projects with existing corpus translations, see docs/review.md):',
  ...Object.entries(reviewCommands).map(([name, args]) => '  ' + name + ' <project> ' + args),
  '',
  'Options:',
  '  --json                                         Format command output as JSON',
  '  -h, --help                                     Show this help message',
].join('\n');

async function main() {
  const rawArgs = process.argv.slice(2);
  let jsonOutput = false;
  const argv = [];
  for (const arg of rawArgs) {
    if (arg === '--json') jsonOutput = true;
    else argv.push(arg);
  }
  const [command, input, extra, source] = argv;
  if (command === '-h' || command === '--help') {
    return { output: HELP_TEXT, raw: true };
  }
  if (['spec-init', 'spec-render', 'spec-check', 'spec-approve'].includes(command)) {
    const needsArg = command === 'spec-approve' || (command === 'spec-check' && extra === '--approved');
    if (!input || argv.length !== (needsArg ? 3 : 2)) fail('See workflow.mjs --help for SPEC command arguments.');
    const work = path.resolve(input);
    const run = () => {
      if (command !== 'spec-init') return specCommand(work, command, extra);
      initSpec(work, readJson(path.join(work, 'project.json')).source_language);
      return { file: path.join(work, 'spec.json') };
    };
    return { output: command === 'spec-check' ? run() : withExtractionLock(work, run), jsonOutput: true };
  }
  if (Object.hasOwn(reviewCommands, command)) {
    const inheritVi = argv.at(-1) === '--inherit-vi';
    const args = inheritVi ? argv.slice(0, -1) : argv;
    const usage = reviewCommands[command];
    if (!args[1] || args.length > (usage ? 3 : 2) || (usage.startsWith('<') && !args[2])) {
      fail('Usage: workflow.mjs ' + command + ' <project> ' + usage);
    }
    const work = path.resolve(input);
    const run = () => review(work, inspect(work, false, inheritVi).result, command, args[2], inheritVi);
    const output = ['review-start', 'review-record', 'review-context', 'review-handoff'].includes(command)
      ? withExtractionLock(work, run) : run();
    return { output, jsonOutput: true };
  }
  const arity = { init: 2, extract: 2, 'extract-mv': 2, 'extract-engine': 3, 'inspect-unity': 1, batch: 1, 'append-batch': 2, 'export-dialogue': 1, check: 1, status: 1,
    'export-handoff': extra === undefined ? 1 : 2, diff: extra === undefined ? 1 : 2,
    'import-tsv': source === undefined ? 2 : 3, 'export-model-tsv': source === undefined ? 2 : 3,
    finalize: 1, rebuild: 1, build: 1, 'prune-builds': extra === '--apply' ? 2 : 1, doctor: 0 };
  if (!Object.hasOwn(arity, command) || argv.slice(1).length !== arity[command]) {
    fail('Usage: workflow.mjs [--json] init <slug> <source-language> | extract <project> <flat-json> | extract-engine <project> <engine> <source-directory> | extract-mv <project> <www-directory> | inspect-unity <file.assets> | append-batch <project> <bNNN_type.jsonl> | export-handoff <project> [output-dir] | import-tsv <project> <batch-file> [batch] | export-model-tsv <project> <batch> [file] | diff <project> [batch] | prune-builds <project> [--apply] | batch|export-dialogue|check|status|finalize|rebuild|build <project> | doctor');
  }
  if (command === 'doctor') {
    const report = runDoctor();
    if (!report.ok) process.exitCode = 1;
    return { output: report, jsonOutput };
  }
  const work = path.resolve(input);
  let output;
  switch (command) {
    case 'init': output = initProject(input, extra); break;
    case 'extract': output = extractFlatJson(work, path.resolve(extra)); break;
    case 'extract-mv': output = extractEngine(work, 'mv', path.resolve(extra)); break;
    case 'extract-engine': output = extractEngine(work, extra, path.resolve(source)); break;
    case 'inspect-unity': {
      const inspected = inspectUnity(work);
      return { output: JSON.stringify(inspected, null, 2), raw: true };
    }
    case 'batch': output = buildBatches(work).map(({ name, lines }) => ({ name, lines })); break;
    case 'append-batch': output = appendBatch(work, path.resolve(extra)); break;
    case 'export-dialogue': output = exportDialogue(work); break;
    case 'export-handoff': output = exportHandoff(work, extra === undefined ? undefined : path.resolve(extra)); break;
    case 'import-tsv': output = importTsv(work, path.resolve(extra), source); break;
    case 'export-model-tsv': {
      const file = source === undefined ? undefined : path.resolve(source);
      const tsv = exportModelTsv(work, extra, file);
      if (file === undefined && !jsonOutput) return { output: tsv, raw: true };
      output = file === undefined ? { batch: extra, tsv } : { batch: extra, output: file };
      break;
    }
    case 'check': { const { total, translated, warnings } = checked(work).result; output = { total, translated, errors: 0, warnings: warnings.length, first_warnings: warnings.slice(0, 10) }; break; }
    case 'status': { const { total, translated, errors, warnings, nextBatch } = inspectProject(work); output = { total, translated, next_batch: nextBatch, errors: errors.length, first_errors: errors.slice(0, 10), warnings: warnings.length, first_warnings: warnings.slice(0, 10) }; break; }
    case 'diff': {
      const changes = diffEdits(work, extra);
      output = jsonOutput ? changes : changes.map(({ id, batch, en, scene, speaker, from, to }) => [
        [batch, id, scene, speaker].filter(Boolean).join(' | '),
        '  Source: ' + JSON.stringify(en),
        '- ' + from.file + ': ' + JSON.stringify(from.vi),
        '+ ' + to.file + ': ' + JSON.stringify(to.vi)
      ].join('\n')).join('\n\n') || 'No net translation changes.';
      break;
    }
    case 'finalize': output = finalize(work); break;
    case 'rebuild': output = rebuild(work); break;
    case 'build': output = build(work); break;
    case 'prune-builds': output = await pruneBuilds(work, extra === '--apply'); break;
  }
  return { output, jsonOutput };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await main();
    if (result.raw) process.stdout.write(result.output.endsWith('\n') ? result.output : result.output + '\n');
    else if (result.jsonOutput) console.log(JSON.stringify(result.output, null, 2));
    else console.log(result.output);
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
