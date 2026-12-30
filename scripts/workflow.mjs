import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { extractEngine, inspectUnity, projectAdapter } from './adapters.mjs';
import { extractFlatJson } from './engines/flat-json.mjs';
import { jsonDocument } from './json-document.mjs';
import { pruneBuilds } from './preview-builds.mjs';
import { decodeUtf8, fail, json, readJson, write } from './project-files.mjs';
import { resolvePython } from './python-runtime.mjs';

export { extractFlatJson, parseTable } from './engines/flat-json.mjs';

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
  for (const folder of ['original', 'E', 'build']) fs.mkdirSync(path.join(work, folder));
  write(path.join(work, 'project.json'), json({ name: slug, source_language: language, target_language: 'vi', adapter: null }));
  return work;
}

function readRows(file) {
  const text = decodeUtf8(fs.readFileSync(file)).replace(/^\uFEFF/, '');
  return text.split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim()) return [];
    if (line.startsWith('\uFEFF')) return fail(`${file}:${i + 1}: invalid JSON`);
    try { return [jsonDocument(Buffer.from(line, 'utf8')).value]; }
    catch (error) { return fail(`${file}:${i + 1}: ${error.message}`); }
  });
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

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const matches = (text, regex) => text.match(regex) || [];
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const defaultBracePattern = String.raw`\$?\{[^{}\r\n]+\}`;
const printfRegex = /%%|%(?:[1-9][0-9]*\$)?[-+ #0]*(?:[0-9]+|\*)?(?:\.[0-9*]+)?[sdifuxXoegGc]/g;
const compiledQaCache = new WeakMap();

function compilePattern(pattern, label) {
  if (typeof pattern !== 'string' || !pattern) fail(`qa.json ${label} must contain non-empty strings.`);
  try { return new RegExp(pattern, 'g'); }
  catch (error) { fail(`qa.json invalid ${label} regex ${JSON.stringify(pattern)}: ${error.message}`); }
}

export function compileQaConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) fail('qa.json must be a JSON object.');
  const cached = compiledQaCache.get(config);
  if (cached) return cached;
  for (const field of ['tag_names', 'protected_patterns', 'ordered_patterns']) {
    if (!Array.isArray(config[field]) || config[field].some(item => typeof item !== 'string')) {
      fail(`qa.json ${field} must be an array of strings.`);
    }
  }
  if (config.preserve_newlines !== undefined && typeof config.preserve_newlines !== 'boolean') {
    fail('qa.json preserve_newlines must be a boolean.');
  }
  const tags = config.tag_names.length
    ? new RegExp('<\\/?(?:' + config.tag_names.map(escapeRegex).join('|') + ')(?:[\\s=][^>]*)?\\/?>', 'gi')
    : null;
  const protectedRules = config.protected_patterns.map(pattern => ({
    pattern,
    regex: compilePattern(pattern, 'protected_patterns'),
  }));
  const orderedRules = config.ordered_patterns.map(pattern => ({
    pattern,
    regex: compilePattern(pattern, 'ordered_patterns'),
    atStart: new RegExp('^(?:' + pattern + ')'),
  }));
  const compiled = { tags, protectedRules, orderedRules, preserveNewlines: Boolean(config.preserve_newlines) };
  compiledQaCache.set(config, compiled);
  return compiled;
}

export function validateTranslation(source, target, config, options = {}) {
  const compiled = compileQaConfig(config);
  const errors = [];
  if (!target.trim() && source.trim()) errors.push('empty translation');
  if (compiled.tags && !equal(matches(source, compiled.tags), matches(target, compiled.tags))) {
    errors.push('tag sequence/attributes changed');
  }
  if (options.printf !== false) {
    const sourceArgs = matches(source, printfRegex);
    const targetArgs = matches(target, printfRegex);
    if (!equal([...sourceArgs].sort(), [...targetArgs].sort())) errors.push('printf tokens changed');
    const unnumbered = args => args.filter(token => token !== '%%' && !/^%[1-9][0-9]*\$/.test(token));
    if (!equal(unnumbered(sourceArgs), unnumbered(targetArgs))) errors.push('unnumbered printf argument order changed');
  }
  for (const { pattern, regex } of compiled.protectedRules) {
    const masked = options.braceTexts && pattern === defaultBracePattern;
    if (!equal(matches(masked ? options.braceTexts.source : source, regex).sort(),
               matches(masked ? options.braceTexts.target : target, regex).sort())) errors.push('protected token changed: ' + pattern);
  }
  for (const { pattern, regex, atStart } of compiled.orderedRules) {
    if (!equal(matches(source, regex), matches(target, regex))) errors.push('ordered token changed: ' + pattern);
    if (atStart.test(source) && !atStart.test(target)) errors.push('leading control/timing mark moved');
  }
  if (compiled.preserveNewlines && !equal(matches(source, /\r?\n/g), matches(target, /\r?\n/g))) errors.push('newlines changed');
  return errors;
}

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

export function appendBatch(work, selection) {
  const name = path.basename(selection, '.jsonl');
  const type = /^b\d+_(dialogue|choices|text)$/.exec(name)?.[1];
  if (!type || path.extname(selection) !== '.jsonl') fail('Name the selection bNNN_dialogue.jsonl, bNNN_choices.jsonl or bNNN_text.jsonl.');
  const { rows, project } = loadCorpus(work);
  if (project.adapter !== null) fail('append-batch is for custom adapters. Use the engine extractor for managed sources.');
  const additions = readRows(selection);
  validateCorpus(additions);
  const kind = { dialogue: 'dlg', choices: 'choice', text: 'text' }[type];
  if (!additions.length || additions.some(row => row.kind !== kind || !row.en.trim() || row.vi !== '')) {
    fail('Selection must contain non-empty source rows of the batch kind with blank vi.');
  }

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

function inspect(work, needsWriter = false) {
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
  const batches = new Map(manifest.map(batch => [batch.name, new Set(batch.ids)]));
  const edits = new Map();
  for (const file of fs.readdirSync(path.join(work, 'E')).filter(name => name.endsWith('.jsonl')).sort()) {
    const batch = batches.get(file.split('.', 1)[0]);
    if (!batch) fail('Edit file has no matching batch: ' + file);
    const seen = new Set();
    for (const row of readRows(path.join(work, 'E', file))) {
      if (!row || typeof row.vi !== 'string' || !batch.has(row.id) || seen.has(row.id)) fail('Invalid, extra or duplicate edit in ' + file);
      seen.add(row.id);
      edits.set(row.id, row.vi);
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
    if (value !== value.normalize('NFC')) warnings.push(id + ': translation is not Unicode NFC normalized');
    for (const token of row.tokens || []) {
      const regex = new RegExp(escapeRegex(token), 'g');
      if (matches(row.en, regex).length !== matches(value, regex).length) errors.push(id + ': literal token changed: ' + token);
    }
    translations[id] = value;
  }
  for (const [id, error] of adapter?.reviewEdits?.(corpus, edits) ?? []) errors.push(id + ': ' + error);
  const pending = manifest.find(batch => batch.ids.some(id => !edits.has(id)));
  const nextBatch = pending ? { name: pending.name, missing: pending.ids.filter(id => !edits.has(id)).length } : null;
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
  '  extract <project> <flat-json>                  Extract a flat UTF-8 JSON string table',
  '  extract-engine <project> <engine> <source-dir> Extract using an engine adapter (mv, mz, wolf-rpg, renpy, renpy-game, godot, unity, unity-game)',
  '  extract-mv <project> <www-directory>           Legacy alias for: extract-engine <project> mv <www-directory>',
  '  inspect-unity <file.assets>                    List matching JSON TextAssets in a Unity .assets file',
  '  batch <project>                                Split corpus.jsonl into scene-ordered batches in B/',
  '  append-batch <project> <bNNN_type.jsonl>       Append verified custom-adapter rows as a new batch',
  '  export-dialogue <project>                      Export source dialogue transcript to dialogue.source.txt',
  '  status <project>                               Show translation progress, next batch, and QA diagnostics',
  '  check <project>                                Run full QA and exit nonzero on errors',
  '  finalize <project>                             Run QA and write final.json (and dialogue.txt if dialogue exists)',
  '  rebuild <project>                              Rebuild output from an up-to-date final.json',
  '  build <project>                                Run QA, rebuild output, and update final.json',
  '  prune-builds <project> [--apply]               Preview or apply cleanup of superseded preview builds',
  '  doctor                                         Check Node, Python, vendored tool hashes, and optional backends',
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
  const arity = { init: 2, extract: 2, 'extract-mv': 2, 'extract-engine': 3, 'inspect-unity': 1, batch: 1, 'append-batch': 2, 'export-dialogue': 1, check: 1, status: 1,
    finalize: 1, rebuild: 1, build: 1, 'prune-builds': extra === '--apply' ? 2 : 1, doctor: 0 };
  if (!Object.hasOwn(arity, command) || argv.slice(1).length !== arity[command]) {
    fail('Usage: workflow.mjs [--json] init <slug> <source-language> | extract <project> <flat-json> | extract-engine <project> <engine> <source-directory> | extract-mv <project> <www-directory> | inspect-unity <file.assets> | append-batch <project> <bNNN_type.jsonl> | prune-builds <project> [--apply] | batch|export-dialogue|check|status|finalize|rebuild|build <project> | doctor');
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
    case 'check': { const { total, translated, warnings } = checked(work).result; output = { total, translated, errors: 0, warnings: warnings.length, first_warnings: warnings.slice(0, 10) }; break; }
    case 'status': { const { total, translated, errors, warnings, nextBatch } = inspectProject(work); output = { total, translated, next_batch: nextBatch, errors: errors.length, first_errors: errors.slice(0, 10), warnings: warnings.length, first_warnings: warnings.slice(0, 10) }; break; }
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
    if (result.raw) console.log(result.output);
    else if (result.jsonOutput) console.log(JSON.stringify(result.output, null, 2));
    else console.log(result.output);
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
