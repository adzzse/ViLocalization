import * as fs from 'node:fs';
import path from 'node:path';
import { fail, readRows } from './project-files.mjs';

export function nextEditFile(work, batch) {
  const latest = fs.readdirSync(path.join(work, 'E'))
    .filter(file => file.startsWith(batch + '.') && file.endsWith('.jsonl')).sort().at(-1);
  const digits = latest?.slice(batch.length + 1).match(/^part(\d+)\.jsonl$/)?.[1];
  let part = digits ? (BigInt(digits) + 1n).toString().padStart(digits.length, '0') : '01';
  // At a width rollover, extending the previous number keeps the new file last under lexical sorting.
  if (digits && part.length > digits.length) part = digits + '0';
  const file = batch + '.part' + part + '.jsonl';
  if (latest && file <= latest) fail('Cannot append a revision after ' + latest + '. Use sortable partNN revision filenames.');
  return path.join(work, 'E', file);
}

export function loadEdits(work, manifest, history) {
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
      if (history) {
        if (!history.has(row.id)) history.set(row.id, []);
        history.get(row.id).push({ file, vi: row.vi });
      }
    }
  }
  return edits;
}
