import * as fs from 'node:fs';
import path from 'node:path';
import { fail, readRows } from './project-files.mjs';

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
