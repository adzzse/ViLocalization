import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT, initProject } from '../scripts/workflow.mjs';
import { read as readUnity } from '../scripts/engines/unity.mjs';
import { fixturePathId, makeUnityFixture } from './fixtures/unity-textasset.mjs';

const upstream = process.env.VILOC_GAME_TRANSLATION_ROOT || path.join(ROOT, 'tools/game-translation-skill');
const venv = path.join(upstream, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
const python = process.env.VILOC_GAME_TRANSLATION_PYTHON ||
  (fs.existsSync(venv) ? venv : process.env.VILOC_UNITY_PYTHON || 'python');
const skip = fs.existsSync(path.join(upstream, 'run.py')) ? false : 'requires pinned Game-translation-skill checkout';
const hasUnrpyc = fs.existsSync(path.join(process.env.GAME_TRANSLATION_UNRPYC ||
  path.join(upstream, 'tools/renpy/vendor/unrpyc'), 'decompiler/renpycompat.py'));
const hasUnrpa = spawnSync(python, ['-I', '-c', 'import unrpa']).status === 0;
const hasUnity = spawnSync(python, ['-I', '-c', 'import UnityPy; assert UnityPy.__version__ == "1.25.4"']).status === 0;
const json = value => JSON.stringify(value, null, 2);
const read = file => fs.readFileSync(file, 'utf8');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'viloc-upstream-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const game = path.join(base, 'Game');
  fs.mkdirSync(game);
  const work = initProject('fixture', 'en', path.join(base, 'projects'));
  return {
    game, work,
    source(file, data) {
      const target = path.join(game, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
      return target;
    },
    cli(command, ...args) {
      return spawnSync(process.execPath, [path.join(ROOT, 'scripts/workflow.mjs'), command, work, ...args], { encoding: 'utf8' });
    },
    run(command, ...args) {
      const result = this.cli(command, ...args);
      assert.equal(result.status, 0, result.stderr || String(result.error));
    },
    select(predicate) {
      const selectionFile = path.join(work, 'unity-candidates.json');
      const candidates = spawnSync(python, ['-B', '-X', 'utf8', path.join(upstream, 'run.py'), 'candidates', game, selectionFile],
        { encoding: 'utf8' });
      assert.equal(candidates.status, 0, candidates.stderr);
      const selection = JSON.parse(read(selectionFile));
      selection.selected_groups = selection.groups.filter(predicate).map(group => group.id);
      fs.writeFileSync(selectionFile, json(selection));
      return selection.selected_groups;
    },
    translate(transform) {
      const rows = read(path.join(work, 'corpus.jsonl')).trim().split('\n').map(JSON.parse);
      const values = new Map(rows.map(row => [row.id, transform(row)]));
      for (const { name, ids } of JSON.parse(read(path.join(work, 'B/manifest.json')))) {
        fs.writeFileSync(path.join(work, 'E', name + '.part01.jsonl'),
          ids.map(id => JSON.stringify({ id, vi: values.get(id) })).join('\n') + '\n');
      }
      return rows;
    }
  };
}

function metadata(literals) {
  const blobs = literals.map(value => Buffer.from(value));
  const table = Buffer.alloc(blobs.length * 8);
  const header = Buffer.alloc(256);
  let size = 0;
  blobs.forEach((blob, index) => {
    table.writeUInt32LE(blob.length, index * 8);
    table.writeUInt32LE(size, index * 8 + 4);
    size += blob.length;
  });
  [0xfab11baf, 29, header.length, table.length, header.length + table.length, size]
    .forEach((value, index) => header.writeUInt32LE(value, index * 4));
  return Buffer.concat([header, table, ...blobs]);
}

test('unity-game builds selected table, TextAsset and IL2CPP occurrences', { skip: skip || !hasUnity }, t => {
  const f = fixture(t);
  const table = 'Demo_Data/StreamingAssets/menu.json';
  const code = 'Demo_Data/il2cpp_data/Metadata/global-metadata.dat';
  const asset = 'Demo_Data/resources.assets';
  const jsonSource = json({ label: 'Continue {player}' });
  const metadataSource = metadata(['New Game', 'Internal hidden value']);
  const tableFile = f.source(table, jsonSource);
  const codeFile = f.source(code, metadataSource);
  const assetBytes = makeUnityFixture();
  const assetFile = f.source(asset, assetBytes);
  f.source('unrelated.txt', 'Original unrelated file');
  const selection = f.select(group => group.file === table ||
    group.samples.some(sample => ['New Game', 'Start {player}'].includes(sample.text)));
  assert.equal(selection.length, 3);

  f.run('extract-engine', 'unity-game', f.game);
  f.run('batch');
  const translations = { 'Continue {player}': 'Tiếp tục {player}', 'New Game': 'Trò chơi mới', 'Start {player}': 'Bắt đầu {player}' };
  const rows = f.translate(row => translations[row.en] ?? row.en);
  assert.ok(Object.keys(translations).every(text => rows.some(row => row.en === text)));
  assert.ok(!rows.some(row => row.en === 'Internal hidden value' || row.en === 'Other menu'));
  f.run('build');
  const output = path.join(f.work, 'build/preview-r1');
  const patch = JSON.parse(read(path.join(output, 'patch-manifest.json')));
  assert.deepEqual(Object.keys(patch.files).sort(), [table, code, asset].sort());
  assert.equal(JSON.parse(read(path.join(output, table))).label, translations['Continue {player}']);
  const written = fs.readFileSync(path.join(output, code));
  const data = written.readUInt32LE(16);
  assert.equal(written.subarray(data, data + written.readUInt32LE(256)).toString(), translations['New Game']);
  const unchanged = data + written.readUInt32LE(268);
  assert.equal(written.subarray(unchanged, unchanged + written.readUInt32LE(264)).toString(), 'Internal hidden value');
  const assetPatch = fs.readFileSync(path.join(output, asset));
  assert.equal(readUnity(asset, assetPatch, { pathId: fixturePathId, keys: ['menu.start'] }).rows[0].current,
    translations['Start {player}']);
  assert.equal(readUnity(asset, assetPatch, { pathId: '42', keys: ['menu.start'] }).rows[0].current, 'Other menu');
  assert.deepEqual(fs.readFileSync(assetFile), assetBytes);
  assert.equal(read(tableFile), jsonSource);
  assert.deepEqual(fs.readFileSync(codeFile), metadataSource);
  fs.appendFileSync(tableFile, '\n');
  assert.notEqual(f.cli('rebuild').status, 0);
  assert.deepEqual(fs.readdirSync(path.join(f.work, 'build')), ['preview-r1']);
});

const mono = process.env.GAME_TRANSLATION_MONO_HELPER || path.join(upstream, 'tools/unity_mono/bin/UnityMono.exe');
const compiler = path.join(process.env.WINDIR || '', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
test('unity-game rewrites one selected Mono literal and preserves another in the DLL', {
  skip: skip || process.platform !== 'win32' || !fs.existsSync(mono) || !fs.existsSync(compiler)
}, t => {
  const f = fixture(t);
  const file = 'Demo_Data/Managed/Assembly-CSharp.dll';
  f.source('Demo_Data/StreamingAssets/menu.json', json({ label: 'Continue' }));
  const dll = path.join(f.game, file);
  fs.mkdirSync(path.dirname(dll), { recursive: true });
  const csharp = path.join(f.work, 'Menu.cs');
  fs.writeFileSync(csharp, 'public class Menu { public string Label() { return "Open"; } public string Key() { return "Internal"; } }');
  const compiled = spawnSync(compiler, ['/nologo', '/target:library', '/out:' + dll, csharp], { encoding: 'utf8' });
  assert.equal(compiled.status, 0, compiled.stderr || compiled.stdout);
  const original = fs.readFileSync(dll);
  assert.equal(f.select(group => group.file === file && group.samples.some(sample => sample.text === 'Open')).length, 1);
  f.run('extract-engine', 'unity-game', f.game);
  f.run('batch');
  assert.deepEqual(f.translate(() => 'Mở').map(row => row.en), ['Open']);
  f.run('build');

  const output = path.join(f.work, 'build/preview-r1');
  const patch = JSON.parse(read(path.join(output, 'patch-manifest.json')));
  assert.deepEqual(Object.keys(patch.files), [file]);
  const inspected = spawnSync(mono, [], { input: json({ operation: 'inspect', path: path.join(output, file) }), encoding: 'utf8' });
  assert.equal(inspected.status, 0, inspected.stderr);
  assert.deepEqual(JSON.parse(inspected.stdout.replace(/^\uFEFF/u, '')).literals.map(row => row.text).sort(), ['Internal', 'Mở']);
  assert.deepEqual(fs.readFileSync(dll), original);
});

test('renpy-game imports a native ID and emits only a vi overlay', { skip }, t => {
  const f = fixture(t);
  const source = 'define e = Character("Eileen")\nlabel start:\n    e "Hello [player]!"\n    return\n\n' +
    'translate None start_1234abcd:\n    e "Hello [player]!"\n\ntranslate None strings:\n    old "Continue"\n    new "Continue"\n';
  const script = f.source('game/script.rpy', source);
  f.source('renpy/__init__.py', '');
  f.run('extract-engine', 'renpy-game', f.game);
  f.run('batch');
  f.translate(row => ({ 'Hello [player]!': 'Chào [player]!', Continue: 'Tiếp tục' })[row.en] ?? row.en);
  f.run('build');
  const output = path.join(f.work, 'build/preview-r1');
  const patch = JSON.parse(read(path.join(output, 'patch-manifest.json')));
  assert.deepEqual(Object.keys(patch.files), ['game/tl/vi/game_translation.rpy']);
  assert.ok(patch.compatibility['game/script.rpy']);
  const overlay = read(path.join(output, 'game/tl/vi/game_translation.rpy'));
  assert.match(overlay, /translate vi start_1234abcd:/);
  assert.match(overlay, /e "Chào\\ \[player\]!"/);
  assert.match(overlay, /old "Continue"\s+new "Tiếp\\ tục"/);
  assert.equal(read(script), source);
  assert.equal(fs.existsSync(path.join(f.game, 'game/tl')), false);
  const added = f.source('game/added.rpy', 'define extra = 0\n');
  assert.match(f.cli('rebuild').stderr, /script or archive inventory changed/);
  fs.unlinkSync(added);
  f.source('game/tl/vi/existing.rpy', 'translate vi strings:\n    old "A"\n    new "B"\n');
  assert.match(f.cli('rebuild').stderr, /already has a vi locale/);
  assert.deepEqual(fs.readdirSync(path.join(f.work, 'build')), ['preview-r1']);
});

for (const mode of ['loose', 'archive']) {
  test('renpy-game recovers native IDs from ' + mode + ' RPYC', {
    skip: skip || !hasUnrpyc || (mode === 'archive' && !hasUnrpa)
  }, t => {
    const f = fixture(t);
    f.source('renpy/__init__.py', '');
    fs.mkdirSync(path.join(f.game, 'game'));
    const generated = spawnSync(python, [path.join(ROOT, 'tests/fixtures/renpy_packaged.py'), f.game, mode], { encoding: 'utf8' });
    assert.equal(generated.status, 0, generated.stderr);
    const file = mode === 'archive' ? 'game/archive.rpa' : 'game/script.rpyc';
    const original = fs.readFileSync(path.join(f.game, file));
    f.run('extract-engine', 'renpy-game', f.game);
    f.run('batch');
    const rows = f.translate(() => 'Chào mừng [name]!');
    assert.deepEqual(rows.map(row => row.context.native_id), ['start_compiled']);
    f.run('build');
    const output = path.join(f.work, 'build/preview-r1');
    const patch = JSON.parse(read(path.join(output, 'patch-manifest.json')));
    assert.deepEqual(Object.keys(patch.files), ['game/tl/vi/game_translation.rpy']);
    assert.ok(patch.compatibility[file]);
    const overlay = read(path.join(output, 'game/tl/vi/game_translation.rpy'));
    assert.match(overlay, /translate vi start_compiled:/);
    assert.match(overlay, /Chào\\ mừng\\ \[name\]!/);
    assert.deepEqual(fs.readFileSync(path.join(f.game, file)), original);
  });
}
