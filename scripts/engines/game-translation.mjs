import * as fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { portablePath, sha256, writePatch } from '../patch.mjs';
import { json, readJson, withExtractionLock } from '../project-files.mjs';
import { resolvePython } from '../python-runtime.mjs';
import { validate as validateRenpy } from './renpy.mjs';

const script = fileURLToPath(new URL('./game_translation.py', import.meta.url));
const checkout = fileURLToPath(new URL('../../tools/game-translation-skill/', import.meta.url));
const snapshot = 'original/game-translation';
const inventoryName = 'unity-candidates.json';
const fingerprint = rows => sha256(JSON.stringify(rows.map(({ vi, ...row }) => row)));

function inside(root, other) {
  const relative = path.relative(root, other);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
}

function command(args, input) {
  const venv = path.join(process.env.VILOC_GAME_TRANSLATION_ROOT || checkout,
    process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  const python = resolvePython(process.env.VILOC_GAME_TRANSLATION_PYTHON ||
    (fs.existsSync(venv) ? venv : process.env.VILOC_UNITY_PYTHON));
  const result = spawnSync(python, ['-I', '-B', '-X', 'utf8', script, ...args], {
    input, encoding: 'utf8', windowsHide: true,
    maxBuffer: 16 * 1024 * 1024 + 4 * Buffer.byteLength(input ?? ''),
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'Game-translation-skill command failed.');
  return JSON.parse(result.stdout);
}

function localPath(work, name) {
  const file = path.join(work, name);
  if (path.relative(file, fs.realpathSync(file))) throw new Error(name + ' must be local to the project.');
  return file;
}

export function extract(work, game, adapter) {
  work = fs.realpathSync(work);
  game = fs.realpathSync(game);
  if (inside(work, game) || inside(game, work)) throw new Error('Keep the game and project in separate directories.');
  localPath(work, 'original');
  return withExtractionLock(work, () => {
    const projectFile = localPath(work, 'project.json');
    const project = readJson(projectFile);
    const corpusFile = path.join(work, 'corpus.jsonl');
    const destination = path.join(work, snapshot);
    if (project.adapter !== null || [corpusFile, destination, path.join(work, 'B')].some(file => fs.existsSync(file)) ||
        fs.readdirSync(localPath(work, 'E')).some(file => file.endsWith('.jsonl'))) {
      throw new Error('Use a fresh project for engine extraction.');
    }
    if (adapter === 'unity-game' && !fs.existsSync(path.join(work, inventoryName))) {
      throw new Error('Review Unity candidate groups and save the report as ' + inventoryName + ' in the project root.');
    }
    const stage = fs.mkdtempSync(path.join(work, '.engine-extract-'));
    const published = [];
    try {
      const { resources, hashes, entries, warnings } = command(['extract', adapter, game, stage, work]);
      const rows = fs.readFileSync(path.join(stage, 'corpus.jsonl'), 'utf8').trimEnd().split('\n').map(JSON.parse);
      const manifest = json({ adapter, resources, hashes, corpus_sha256: fingerprint(rows) });
      fs.writeFileSync(path.join(stage, 'snapshot/manifest.json'), manifest, { flag: 'wx' });
      fs.writeFileSync(path.join(stage, 'project.json'), json({
        ...project, adapter, source_sha256: sha256(manifest), identity_roundtrip: 'indexed-source-readback',
      }), { flag: 'wx' });
      fs.renameSync(path.join(stage, 'snapshot'), destination);
      published.push(destination);
      fs.renameSync(path.join(stage, 'corpus.jsonl'), corpusFile);
      published.push(corpusFile);
      fs.renameSync(path.join(stage, 'project.json'), projectFile);
      return { adapter, entries, identity: 'indexed-source-readback', warnings };
    } catch (error) {
      for (const file of published.reverse()) fs.rmSync(file, { recursive: true });
      throw error;
    } finally {
      fs.rmSync(stage, { recursive: true });
    }
  });
}

export function load(work, project, rows) {
  const file = localPath(fs.realpathSync(work), snapshot + '/manifest.json');
  const bytes = fs.readFileSync(file);
  if (sha256(bytes) !== project.source_sha256) throw new Error('Game-translation-skill source manifest changed.');
  const manifest = JSON.parse(bytes.toString('utf8'));
  if (manifest.adapter !== project.adapter || manifest.corpus_sha256 !== fingerprint(rows)) {
    throw new Error('Game-translation-skill corpus source/IDs/locations changed.');
  }
}

export function reviewText(adapter, row, value) {
  if (!value.isWellFormed() || value.includes('\0')) return { errors: ['invalid engine text: unpaired surrogate or NUL'] };
  return adapter === 'renpy-game' ? { errors: validateRenpy(row.en, value) } : {};
}

export function write(work, adapter, output, final) {
  const staging = path.dirname(output);
  const index = localPath(fs.realpathSync(work), snapshot);
  const { files, compatibility } = command(['build', index, staging, work], final);
  const copy = path.join(staging, 'engine-output');
  const changed = files.map(file => [file, localPath(copy, portablePath(file))]);
  const instructions = adapter === 'renpy-game'
    ? 'Đối chiếu SHA-256 nguồn trong patch-manifest.json. Chép game/tl/vi/ vào bản sao đúng phiên bản và chọn locale vi. Gỡ bằng cách xóa overlay đã thêm và tệp .rpyc do Ren’Py biên dịch từ overlay.'
    : 'Đối chiếu SHA-256 nguồn trong patch-manifest.json. Sao lưu các tệp sẽ thay, chép bản vá vào bản sao game đúng phiên bản và giữ đường dẫn tương đối. Khôi phục tệp sao lưu để gỡ bản vá.';
  return writePatch(output, { adapter, changed, compatibility, readback: 'upstream-indexed-values', instructions });
}
