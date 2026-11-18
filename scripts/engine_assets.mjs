import * as fs from 'node:fs';
import path from 'node:path';
import { jsonDocument } from './json-document.mjs';
import { portablePath, sha256, writePatch } from './patch.mjs';
import { withExtractionLock } from './project-files.mjs';

const snapshot = 'original/engine';
const selector = 'unity-textassets.json';
const json = data => JSON.stringify(data, null, 2) + '\n';
const inside = (root, target) => {
  const relative = path.relative(root, target);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
};

function readFile(root, name) {
  const file = path.join(root, portablePath(name));
  if (path.relative(file, fs.realpathSync(file)) || !fs.statSync(file).isFile()) {
    throw new Error('Source must be a regular file at its declared path: ' + name);
  }
  return fs.readFileSync(file);
}

function namesIn(root, engine, folder = '') {
  return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap(entry => {
    const file = folder + entry.name;
    if (entry.isSymbolicLink()) throw new Error('Symlink in staged source: ' + file);
    if (entry.isDirectory()) return namesIn(root, engine, file + '/');
    return entry.isFile() && engine.accepts(file) ? [file] : [];
  });
}

const occurrenceId = (file, key) => JSON.stringify([file, key]);
const fingerprint = rows => sha256(JSON.stringify(rows.map(({ vi, ...row }) => row)));
const corpusRow = (file, { key, en, current, kind = 'text', ...metadata }, order) =>
  ({ ...metadata, id: occurrenceId(file, key), key, file, kind, en, vi: '', order });

function openDocument(engine, file, bytes, selection) {
  const doc = engine.read(file, bytes, selection);
  const keys = new Set(doc.rows.map(row => row.key));
  if (keys.size !== doc.rows.length || doc.rows.some(row =>
    typeof row.key !== 'string' || !row.key || typeof row.en !== 'string' || typeof row.current !== 'string')) {
    throw new Error('Invalid or duplicate source slots: ' + file);
  }
  return doc;
}

function writeNew(file, bytes) {
  fs.writeFileSync(file, bytes, { flag: 'wx' });
}

export function extractEngineAssets(work, root, adapter, engine) {
  work = fs.realpathSync(work);
  root = fs.realpathSync(root);
  if (inside(work, root) || inside(root, work)) throw new Error('Keep project and staged source in separate directories.');
  if (path.relative(path.join(work, 'original'), fs.realpathSync(path.join(work, 'original')))) {
    throw new Error('original/ must be a local project directory.');
  }
  return withExtractionLock(work, () => {
    const projectFile = path.join(work, 'project.json');
    const project = jsonDocument(readFile(work, 'project.json')).value;
    const corpusFile = path.join(work, 'corpus.jsonl');
    const destination = path.join(work, snapshot);
    if (project.adapter !== null || [destination, corpusFile, path.join(work, 'B')].some(file => fs.existsSync(file)) ||
        fs.readdirSync(path.join(work, 'E')).some(file => file.endsWith('.jsonl'))) {
      throw new Error('Use a fresh project for engine extraction.');
    }
    const selection = adapter === 'unity' ? jsonDocument(readFile(root, selector)).value : null;
    if (adapter === 'unity' && (!selection || typeof selection !== 'object' || Array.isArray(selection))) {
      throw new Error(selector + ' must map relative .assets paths to TextAsset selectors.');
    }
    const names = (selection ? Object.keys(selection) : namesIn(root, engine)).sort();
    if (new Set(names.map(name => name.normalize('NFC').toLowerCase())).size !== names.length) {
      throw new Error('Staged paths collide on case-insensitive filesystems.');
    }
    const rows = [];
    const files = [];
    const nativeKeys = new Set();
    const stage = fs.mkdtempSync(path.join(work, '.engine-extract-'));
    const published = [];
    try {
      const staged = path.join(stage, 'snapshot');
      for (const file of names) {
        if (!engine.accepts(file)) throw new Error('Unsupported staged input: ' + file);
        const bytes = readFile(root, file);
        const config = selection?.[file] ?? null;
        const doc = openDocument(engine, file, bytes, config);
        if (!doc.render(new Map()).equals(bytes)) throw new Error('Identity round trip failed: ' + file);
        for (const key of doc.nativeKeys ?? []) {
          if (nativeKeys.has(key)) throw new Error('Duplicate native translation key: ' + key);
          nativeKeys.add(key);
        }
        for (const row of doc.rows) if (row.en.trim()) rows.push(corpusRow(file, row, rows.length));
        const target = path.join(staged, 'files', file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        writeNew(target, bytes);
        files.push({ file, sha256: sha256(bytes), ...(config !== null ? { config } : {}) });
      }
      if (!rows.length) throw new Error('No supported non-empty text in the staged files.');
      const manifest = json({ adapter, corpus_sha256: fingerprint(rows), files });
      writeNew(path.join(staged, 'manifest.json'), manifest);
      writeNew(path.join(stage, 'corpus.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
      writeNew(path.join(stage, 'project.json'), json({ ...project, adapter, source_sha256: sha256(manifest), identity_roundtrip: 'byte-identical' }));
      fs.renameSync(staged, destination);
      published.push(destination);
      fs.renameSync(path.join(stage, 'corpus.jsonl'), corpusFile);
      published.push(corpusFile);
      fs.renameSync(path.join(stage, 'project.json'), projectFile);
    } catch (error) {
      for (const file of published.reverse()) fs.rmSync(file, { recursive: true });
      throw error;
    } finally {
      fs.rmSync(stage, { recursive: true });
    }
    return { adapter, files: files.length, entries: rows.length, identity: 'byte-identical' };
  });
}

export function loadEngineManifest(work, project, rows) {
  const bytes = readFile(fs.realpathSync(work), snapshot + '/manifest.json');
  if (sha256(bytes) !== project.source_sha256) throw new Error('Engine source manifest changed.');
  const manifest = jsonDocument(bytes).value;
  if (manifest.adapter !== project.adapter || manifest.corpus_sha256 !== fingerprint(rows)) {
    throw new Error('Engine corpus source/IDs/locations changed.');
  }
  return manifest;
}

function* changedEngineFiles(work, engine, manifest, translations, corpus) {
  const root = fs.realpathSync(work);
  let order = 0;
  for (const { file, sha256: expectedHash, config } of manifest.files) {
    const bytes = readFile(root, snapshot + '/files/' + file);
    if (sha256(bytes) !== expectedHash) throw new Error('Original engine source hash changed: ' + file);
    const doc = openDocument(engine, file, bytes, config ?? null);
    const edits = new Map();
    for (const row of doc.rows) {
      if (!row.en.trim()) continue;
      const extracted = corpusRow(file, row, order);
      const original = corpus[order++];
      const { id, key } = extracted;
      if (!original || JSON.stringify(extracted) !== JSON.stringify({ ...original, vi: '' })) {
        throw new Error('Engine source text, slot or metadata changed: ' + id);
      }
      const text = translations[id];
      if (typeof text !== 'string' || text.includes('\0')) throw new Error('Missing or invalid translation: ' + id);
      if (text !== row.current) edits.set(key, text);
    }
    if (!edits.size) continue;
    const output = doc.render(edits);
    const check = openDocument(engine, file, output, config ?? null);
    const values = new Map(check.rows.map(row => [row.key, row.current]));
    if (values.size !== doc.rows.length || doc.rows.some(({ key, current }) => values.get(key) !== (edits.get(key) ?? current))) {
      throw new Error('Engine readback differs: ' + file);
    }
    if (!output.equals(bytes)) yield [file, output];
  }
  if (order !== corpus.length) throw new Error('Final engine occurrences differ.');
}

export function rebuildEngineAssets(work, engine, manifest, translations, corpus, output) {
  return writePatch(output, { adapter: manifest.adapter,
    changed: changedEngineFiles(work, engine, manifest, translations, corpus),
    compatibility: Object.fromEntries(manifest.files.map(({ file, sha256 }) => [file, sha256])),
    readback: 'exact-text-and-stable-slots', instructions: engine.instructions });
}
