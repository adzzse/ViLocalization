import * as fs from 'node:fs';
import path from 'node:path';
import { jsonDocument } from './json-document.mjs';

export const readJson = file => JSON.parse(decodeUtf8(fs.readFileSync(file)));
export const fail = message => { throw new Error(message); };
export const json = value => JSON.stringify(value, null, 2) + '\n';

export function decodeUtf8(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return fail('Input must be valid UTF-8. Convert a copy explicitly before extraction/editing.'); }
}

export function readRows(file) {
  const text = decodeUtf8(fs.readFileSync(file)).replace(/^\uFEFF/, '');
  return text.split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim()) return [];
    if (line.startsWith('\uFEFF')) return fail(`${file}:${i + 1}: invalid JSON`);
    try { return [jsonDocument(Buffer.from(line, 'utf8')).value]; }
    catch (error) { return fail(`${file}:${i + 1}: ${error.message}`); }
  });
}

const sleepBuffer = new Int32Array(new SharedArrayBuffer(4));

function renameWithRetry(source, target) {
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(source, target);
      return;
    } catch (error) {
      if (attempt >= 3 || (error.code !== 'EPERM' && error.code !== 'EBUSY')) throw error;
      Atomics.wait(sleepBuffer, 0, 0, 25 * (attempt + 1));
    }
  }
}

export function write(file, value, { replace = true } = {}) {
  const staging = fs.mkdtempSync(path.join(path.dirname(file), '.write-'));
  let failure;
  try {
    const temp = path.join(staging, path.basename(file));
    fs.writeFileSync(temp, value, { flag: 'wx' });
    if (replace) renameWithRetry(temp, file);
    else fs.linkSync(temp, file);
  } catch (error) {
    failure = error;
  }
  try { fs.rmSync(staging, { recursive: true, force: true }); }
  catch (cleanup) {
    if (failure) throw new Error(`${failure.message}; staging directory not removed: ${staging}; cleanup: ${cleanup.message}`);
    throw cleanup;
  }
  if (failure) throw failure;
}

export function withExtractionLock(work, extract) {
  const lock = path.join(work, '.engine-extract-lock');
  try { fs.mkdirSync(lock); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('Source extraction already running or interrupted, or a corpus/edit import holds the lock. See docs/workflow.md.');
    throw error;
  }
  try { return extract(); }
  finally { fs.rmdirSync(lock); }
}
