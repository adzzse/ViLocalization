import * as fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolvePython } from './python-runtime.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function portablePath(name) {
  if (!name || name.split('/').some(part => !part || /[<>:"\\|?*\u0000-\u001f]|[. ]$/.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))) {
    throw new Error('Unsafe patch path: ' + name);
  }
  return name;
}

function hashFile(file) {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  const descriptor = fs.openSync(file, 'r');
  try {
    let count;
    while ((count = fs.readSync(descriptor, buffer)) > 0) hash.update(buffer.subarray(0, count));
  } finally {
    fs.closeSync(descriptor);
  }
  return hash.digest('hex');
}

function publishRevision(build, stage) {
  let latest = 0;
  for (const name of fs.readdirSync(build)) {
    const revision = Number(/^preview-r([1-9]\d*)$/.exec(name)?.[1]);
    if (Number.isSafeInteger(revision)) latest = Math.max(latest, revision);
  }
  for (let revision = latest + 1; Number.isSafeInteger(revision); revision++) {
    const output = path.join(build, 'preview-r' + revision);
    if (fs.lstatSync(output, { throwIfNoEntry: false })) continue;
    try {
      fs.renameSync(stage, output);
      return output;
    } catch (error) {
      // A concurrent publisher may have won this revision after the existence check.
      if (!fs.lstatSync(output, { throwIfNoEntry: false })) throw error;
    }
  }
  throw new Error('No free preview revision number.');
}

export function publishPatch(work, adapter, translations, write) {
  const build = path.join(fs.realpathSync(work), 'build');
  if (path.relative(build, fs.realpathSync(build))) throw new Error('build/ must be a local project directory.');
  const staging = fs.mkdtempSync(path.join(build, '.patch-'));
  try {
    const stage = path.join(staging, 'patch');
    const final = JSON.stringify(translations, null, 2) + '\n';
    const artifact = write(stage, final);
    const report = { adapter, final_sha256: sha256(final), artifacts: { 'patch.zip': hashFile(path.join(stage, 'patch.zip')) },
      readback: artifact.readback, playtest: 'not-run' };
    fs.writeFileSync(path.join(stage, 'final.json'), final, { flag: 'wx' });
    fs.writeFileSync(path.join(stage, 'build-report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    const output = publishRevision(build, stage);
    return { ...artifact, output, archive: path.join(output, 'patch.zip') };
  } finally {
    fs.rmSync(staging, { recursive: true });
  }
}

export function writePatch(output, { adapter, changed, compatibility, readback, instructions }) {
  fs.mkdirSync(output);
  const entries = [];
  for (const [file, content] of changed) {
    const target = path.join(output, portablePath(file));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (typeof content === 'string') fs.copyFileSync(content, target, fs.constants.COPYFILE_EXCL);
    else fs.writeFileSync(target, content, { flag: 'wx' });
    entries.push([file, { original_sha256: compatibility[file], sha256: hashFile(target) }]);
  }
  const manifest = { adapter, files: Object.fromEntries(entries), compatibility, readback, playtest: 'not-run' };
  fs.writeFileSync(path.join(output, 'patch-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  fs.writeFileSync(path.join(output, 'INSTALL.txt'), instructions + '\nBản dựng này chưa được thử trong game. Hãy giữ riêng các tệp lưu trò chơi.\n', { flag: 'wx' });
  const packer = fileURLToPath(new URL('./pack_patch.py', import.meta.url));
  const result = spawnSync(resolvePython(), ['-I', '-B', '-X', 'utf8', packer, output], { encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Patch archive verification failed: ' + result.stderr);
  return { changed_files: entries.length, readback: 'verified', playtest: 'not-run' };
}
