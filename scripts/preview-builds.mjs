import * as fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const sha256 = /^[a-f0-9]{64}$/i;

function localStat(root, relative, directory = false) {
  const file = path.join(root, relative);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && (!(directory ? stat.isDirectory() : stat.isFile()) || path.relative(file, fs.realpathSync.native(file)))) {
    throw new Error('Expected a local ' + (directory ? 'directory: ' : 'file: ') + file);
  }
  return stat;
}

function reportAt(dir, filename) {
  if (localStat(dir, filename)) return JSON.parse(fs.readFileSync(path.join(dir, filename), 'utf8').replace(/^\uFEFF/, ''));
}

const isPinned = dir => Boolean(fs.lstatSync(path.join(dir, 'KEEP'), { throwIfNoEntry: false }));

function previewAt(root, name, revision) {
  if (!localStat(root, name, true)) return;
  const dir = path.join(root, name);
  const report = reportAt(dir, 'build-report.json');
  if (!report) return;
  const legacy = typeof report.game === 'string' && report.game_sha256 && report.pilot_pck_sha256;
  const game = legacy ? 'game/' + path.win32.basename(report.game) : '';
  const artifacts = report.artifacts ?? (legacy ? { [game]: report.game_sha256, 'pilot.pck': report.pilot_pck_sha256 } : {});
  const entries = Object.entries(artifacts);
  if (!entries.length) return;
  const seen = new Set();
  const payload = entries.map(([file, hash]) => {
    const parts = file.split('/');
    if (parts.some(part => !part || /[\\:<>"|?*\x00-\x1f]|[. ]$/.test(part)) ||
        !/\.(exe|pck|zip|7z|asar)$/i.test(file) || typeof hash !== 'string' || !sha256.test(hash) || seen.has(file.toLowerCase())) {
      throw new Error('Invalid preview artifact in ' + name + ': ' + file);
    }
    seen.add(file.toLowerCase());
    return { file, sha256: hash.toLowerCase(), bytes: localStat(dir, file)?.size };
  });
  const verification = reportAt(dir, 'verification.json');
  const result = verification?.result;
  const passed = Object.hasOwn(report, 'final_sha256')
    ? result === 'pass' && typeof verification.scope === 'string' && verification.scope.trim().length > 0
    : result === undefined || result === 'pass';
  const verified = Boolean(verification && passed && payload.every(({ file, sha256: hash, bytes }) => {
    const digest = report.artifacts ? verification.artifacts?.[file]
      : file === game ? verification.game_sha256 : verification.pck_sha256;
    return bytes !== undefined && typeof digest === 'string' && digest.toLowerCase() === hash;
  }));
  return { name, revision, dir, payload, verified };
}

async function verifyArtifact(dir, { file, sha256: expected }) {
  const before = localStat(dir, file);
  if (!before) throw new Error('Preview artifact disappeared: ' + path.join(dir, file));
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(path.join(dir, file))) hash.update(chunk);
  if (hash.digest('hex') !== expected) throw new Error('Preview artifact hash changed: ' + path.join(dir, file));
  if (!unchanged(before, localStat(dir, file))) throw new Error('Preview artifact changed during hashing: ' + file);
  return before;
}

function unchanged(before, after) {
  return after && ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'].every(key => before[key] === after[key]);
}

export async function pruneBuilds(work, apply = false) {
  const root = fs.realpathSync.native(work);
  if (!localStat(root, 'project.json')) throw new Error('Expected a localization project: ' + root);
  const build = path.join(root, 'build');
  const revisions = [];
  if (localStat(root, 'build', true)) {
    for (const name of fs.readdirSync(build)) {
      const match = /^preview-r([1-9]\d*)$/.exec(name);
      if (!match || !Number.isSafeInteger(Number(match[1]))) continue;
      const preview = previewAt(build, name, Number(match[1]));
      if (preview) revisions.push(preview);
    }
  }
  revisions.sort((a, b) => b.revision - a.revision);
  const verified = revisions.filter(preview => preview.verified).slice(0, 2);
  const cutoff = verified.length === 2 ? verified[1].revision : 0;
  const candidates = revisions.filter(preview => preview.revision < cutoff && !isPinned(preview.dir) &&
    preview.payload.some(artifact => artifact.bytes !== undefined));
  const summary = { mode: apply ? 'apply' : 'dry-run',
    retained_verified: verified.map(preview => preview.name),
    candidates: candidates.map(preview => preview.name),
    bytes: candidates.flatMap(preview => preview.payload).reduce((sum, artifact) => sum + (artifact.bytes ?? 0), 0) };
  if (!apply || !candidates.length) return summary;

  for (const { dir, payload } of verified) {
    for (const artifact of payload) await verifyArtifact(dir, artifact);
  }
  for (const { dir, payload, name } of candidates) {
    const files = payload.filter(artifact => artifact.bytes !== undefined);
    const snapshots = [];
    for (const artifact of files) snapshots.push(await verifyArtifact(dir, artifact));
    if (isPinned(dir)) throw new Error('Preview was pinned during cleanup: ' + name);
    const note = reportAt(dir, 'pruned.json');
    if (!note) {
      const record = { revision: name, recorded_at: new Date().toISOString(), artifacts: files,
        retained_verified: summary.retained_verified, evidence: 'build-report.json and available verification/logs' };
      fs.writeFileSync(path.join(dir, 'pruned.json'), JSON.stringify(record, null, 2) + '\n', { flag: 'wx', flush: true });
    } else if (note.revision !== name || !files.every(artifact => note.artifacts?.some(item =>
      item.file === artifact.file && item.sha256 === artifact.sha256 && item.bytes === artifact.bytes))) {
      throw new Error('Preview differs from existing prune note: ' + name);
    }
    for (const [i, { file }] of files.entries()) {
      if (!unchanged(snapshots[i], localStat(dir, file))) throw new Error('Preview artifact changed during cleanup: ' + file);
      fs.unlinkSync(path.join(dir, file));
    }
  }
  return summary;
}
