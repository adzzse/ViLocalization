import * as fs from 'node:fs';
import path from 'node:path';
import { decodeUtf8, fail } from './project-files.mjs';
import { specCommand } from './spec.mjs';
import { effectiveGlossary } from './language-review.mjs';

const columns = ['id', 'scene_or_group', 'speaker', 'source', 'vi'];

function tsvField(value) {
  const text = String(value ?? '');
  return /["\t\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function rowContext(row) {
  return row.kind === 'text'
    ? row.group || row.scene || String(row.key || row.id).replace(/^t:/, '').split(/[_/]/)[0]
    : row.scene;
}

export function readHandoffTable(file) {
  const bytes = fs.readFileSync(file);
  let text;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    try { text = new TextDecoder('utf-16le', { fatal: true }).decode(bytes); }
    catch { fail('Invalid UTF-16LE TSV. Save the sheet again as Unicode Text or UTF-8 TSV.'); }
  } else {
    text = decodeUtf8(bytes);
  }
  const cell = /("(?:[^"]|"")*"|[^"\t\r\n][^\t\r\n]*|)(\t|\r\n|\r|\n|$)/y;
  const records = [];
  let record = [];
  let position = 0;
  while (position < text.length || record.length) {
    cell.lastIndex = position;
    const match = cell.exec(text);
    if (!match) fail('Invalid TSV syntax at record ' + (records.length + 1) + '.');
    const [, raw, separator] = match;
    record.push(raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw);
    position = cell.lastIndex;
    if (separator !== '\t') {
      records.push(record);
      record = [];
    }
  }
  const header = records.shift();
  if (header?.length !== columns.length || new Set(header).size !== columns.length ||
      columns.some(name => !header.includes(name))) fail('Expected TSV columns: ' + columns.join(', ') + '.');
  const [idColumn, sourceColumn, translationColumn] = ['id', 'source', 'vi'].map(name => header.indexOf(name));
  return records.flatMap((fields, index) => {
    if (fields.every(field => field === '')) return [];
    if (fields.length !== columns.length || !fields[idColumn]) fail('Invalid TSV data at record ' + (index + 2) + '.');
    return [{ id: fields[idColumn], source: fields[sourceColumn], vi: fields[translationColumn] }];
  });
}

function optionalFile(file) {
  try { return fs.readFileSync(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function references(work) {
  const files = new Map();
  const transcript = optionalFile(path.join(work, 'dialogue.source.txt'));
  if (transcript && decodeUtf8(transcript).trim()) files.set('dialogue.source.txt', transcript);
  const glossary = optionalFile(path.join(work, 'glossary.tsv'));
  if (glossary) {
    const [, ...entries] = decodeUtf8(glossary).split(/\r?\n/).filter(line => line.trim());
    if (entries.some(line => {
      const [source, vi] = line.split('\t');
      return source.trim() && vi?.trim();
    })) {
      files.set('glossary.tsv', glossary);
    }
  }
  return files;
}

// Resolve existing ancestors before creating missing directories.
function destinationPath(output) {
  const parent = path.dirname(output);
  if (fs.lstatSync(output, { throwIfNoEntry: false })) return fs.realpathSync(output);
  return path.join(destinationPath(parent), path.basename(output));
}

function assertNewDestination(output) {
  if (fs.lstatSync(output, { throwIfNoEntry: false })) fail('Handoff destination already exists: ' + output);
}

function assertOutsideSource(work, output) {
  for (const name of ['original', 'B', 'E']) {
    const relative = path.relative(path.join(work, name), output);
    if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) {
      fail('Choose a handoff destination outside original/, B/ and E/.');
    }
  }
}

export function writeHandoff(work, output, corpus, manifest, edits, review) {
  assertNewDestination(output);
  const project = fs.realpathSync(work);
  assertOutsideSource(path.resolve(work), output);
  const destination = destinationPath(output);
  assertOutsideSource(project, destination);
  const spec = fs.readFileSync(path.join(project, 'SPEC.md'));
  const specData = optionalFile(path.join(project, 'spec.json'));
  if (specData && JSON.parse(decodeUtf8(specData)).renderedHash) specCommand(project, 'spec-check', undefined, corpus);
  const specText = decodeUtf8(spec);
  const warnings = [];
  if (!specText.trim() || /\{\{[\w.]+\}\}|<game và phiên bản>|<chờ người dùng chọn>/u.test(specText)) {
    warnings.push('SPEC.md is blank or still contains template placeholders.');
  }
  const reference = references(project);
  const byId = new Map(corpus.map(row => [row.id, row]));
  const parent = path.dirname(destination);
  fs.mkdirSync(parent, { recursive: true });
  const stage = fs.mkdtempSync(path.join(parent, '.handoff-'));
  try {
    const translation = path.join(stage, 'translation');
    fs.mkdirSync(translation);
    fs.writeFileSync(path.join(stage, 'SPEC.md'), spec);
    fs.writeFileSync(path.join(stage, 'glossary.effective.json'), JSON.stringify(effectiveGlossary(project, corpus), null, 2) + '\n');
    if (specData) fs.writeFileSync(path.join(stage, 'spec.json'), specData);
    let rows = 0;
    for (const batch of manifest) {
      const lines = [columns.join('\t')];
      for (const id of batch.ids) {
        const row = byId.get(id);
        lines.push([id, rowContext(row), row.speaker, row.en, edits.get(id) ?? ''].map(tsvField).join('\t'));
      }
      fs.writeFileSync(path.join(translation, batch.name + '.tsv'), '\uFEFF' + lines.join('\r\n') + '\r\n');
      rows += batch.ids.length;
    }
    if (reference.size) {
      const folder = path.join(stage, 'reference');
      fs.mkdirSync(folder);
      for (const [name, bytes] of reference) fs.writeFileSync(path.join(folder, name), bytes);
    }
    if (review) {
      const folder = path.join(stage, 'review');
      fs.mkdirSync(folder);
      for (const [name, bytes] of review) fs.writeFileSync(path.join(folder, name), bytes);
    }
    assertNewDestination(destination);
    fs.renameSync(stage, destination);
    return { output: destination, batches: manifest.length, rows, references: [...reference.keys()], warnings };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

export function compactModelTsv(corpus, batch) {
  const byId = new Map(corpus.map(row => [row.id, row]));
  const escape = value => String(value ?? '').replaceAll('\\', '\\\\')
    .replaceAll('\t', '\\t').replaceAll('\r', '\\r').replaceAll('\n', '\\n');
  const lines = [columns.join('\t')];
  let previous;
  for (const id of batch.ids) {
    const row = byId.get(id);
    const context = String(rowContext(row) ?? '');
    const scene = context === previous ? '' : context ? escape(context) : '\\N';
    previous = context;
    lines.push([escape(id), scene, escape(row.speaker), escape(row.en), ''].join('\t'));
  }
  return lines.join('\n') + '\n';
}
