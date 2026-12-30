import * as fs from 'node:fs';
import path from 'node:path';
import { decodeUtf8, fail } from './project-files.mjs';

const columns = ['id', 'scene_or_group', 'speaker', 'source', 'vi'];
const specTemplate = new URL('../templates/game/SPEC.md', import.meta.url);

function tsvField(value) {
  const text = String(value ?? '');
  return /["\t\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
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

export function writeHandoff(work, output, corpus, manifest, edits) {
  assertNewDestination(output);
  const project = fs.realpathSync(work);
  assertOutsideSource(path.resolve(work), output);
  const destination = destinationPath(output);
  assertOutsideSource(project, destination);
  const spec = fs.readFileSync(path.join(project, 'SPEC.md'));
  const specText = decodeUtf8(spec);
  const placeholders = fs.readFileSync(specTemplate, 'utf8').match(/<[^<>\r\n]+>/g) ?? [];
  const warnings = [];
  if (!specText.trim() || placeholders.some(placeholder => specText.includes(placeholder))) {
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
    let rows = 0;
    for (const batch of manifest) {
      const lines = [columns.join('\t')];
      for (const id of batch.ids) {
        const row = byId.get(id);
        const context = row.kind === 'text'
          ? row.group || row.scene || String(row.key || row.id).replace(/^t:/, '').split(/[_/]/)[0]
          : row.scene;
        lines.push([id, context, row.speaker, row.en, edits.get(id) ?? ''].map(tsvField).join('\t'));
      }
      fs.writeFileSync(path.join(translation, batch.name + '.tsv'), '\uFEFF' + lines.join('\r\n') + '\r\n');
      rows += batch.ids.length;
    }
    if (reference.size) {
      const folder = path.join(stage, 'reference');
      fs.mkdirSync(folder);
      for (const [name, bytes] of reference) fs.writeFileSync(path.join(folder, name), bytes);
    }
    assertNewDestination(destination);
    fs.renameSync(stage, destination);
    return { output: destination, batches: manifest.length, rows, references: [...reference.keys()], warnings };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
