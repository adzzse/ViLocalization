import * as fs from 'node:fs';
import path from 'node:path';
import { sha256 as hash } from '../patch.mjs';
import { decodeUtf8, fail, json, readJson, withExtractionLock, write } from '../project-files.mjs';

export function parseTable(bytes) {
  const text = decodeUtf8(bytes);
  const table = JSON.parse(text);
  if (!table || Array.isArray(table) || typeof table !== 'object' ||
      Object.values(table).some(value => typeof value !== 'string')) fail('Only a flat JSON object of string values is supported.');
  const tokens = text.match(/"(?:\\.|[^"\\])*"|[{}:,]/g) || [];
  const keys = tokens.filter((token, i) => tokens[i + 1] === ':').map(token => JSON.parse(token));
  if (new Set(keys).size !== keys.length) fail('Duplicate JSON keys would lose data.');
  if (keys.some(key => !key || /[\r\n\0]/.test(key))) fail('Keys must be non-empty single-line IDs.');
  return table;
}

function render(bytes, table, translations) {
  if (Object.entries(table).every(([key, value]) => translations[key] === value)) return bytes;
  const translated = Object.fromEntries(Object.keys(table).map(key => [key, translations[key]]));
  return Buffer.from(json(translated));
}

export function extractFlatJson(work, input) {
  return withExtractionLock(work, () => extractFlatJsonSource(work, input));
}

function extractFlatJsonSource(work, input) {
  const project = readJson(path.join(work, 'project.json'));
  if (fs.existsSync(path.join(work, 'corpus.jsonl')) || fs.existsSync(path.join(work, 'original/strings.json'))) {
    fail('This project already has source data. Use a new project for a new source version.');
  }
  const bytes = fs.readFileSync(input);
  const table = parseTable(bytes);
  const corpus = Object.entries(table).map(([id, en], order) => ({ id, key: id, kind: 'text', en, vi: '', group: 'strings', order }));
  if (!render(bytes, table, Object.fromEntries(corpus.map(row => [row.id, row.en]))).equals(bytes)) fail('Identity round trip failed.');
  write(path.join(work, 'original/strings.json'), bytes);
  write(path.join(work, 'corpus.jsonl'), corpus.map(row => JSON.stringify(row)).join('\n') + '\n');
  write(path.join(work, 'project.json'), json({ ...project, adapter: 'flat-json', source_sha256: hash(bytes), identity_roundtrip: 'byte-identical' }));
  return { entries: corpus.length, identity: 'byte-identical', sha256: hash(bytes) };
}

export function load(work, project, rows) {
  const bytes = fs.readFileSync(path.join(work, 'original/strings.json'));
  if (hash(bytes) !== project.source_sha256) fail('Original source hash changed.');
  const table = parseTable(bytes);
  if (Object.keys(table).length !== rows.length || rows.some(row => !Object.hasOwn(table, row.id) || row.key !== row.id || row.en !== table[row.id])) {
    fail('Corpus source/IDs changed since extraction. Create a new project for updated game text.');
  }
  return { bytes, table };
}

export function build(work, { bytes, table }, translations) {
  const output = render(bytes, table, translations);
  if (JSON.stringify(parseTable(output)) !== JSON.stringify(translations)) fail('Rebuilt output differs from final translations.');
  const file = path.join(work, 'build/strings.vi.json');
  write(file, output);
  return file;
}
