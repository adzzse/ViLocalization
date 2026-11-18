import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT, initProject } from '../scripts/workflow.mjs';
import { read as readUnity } from '../scripts/engines/unity.mjs';
import { fixturePathId, makeUnityFixture } from './fixtures/unity-textasset.mjs';

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const source = path.join(base, 'staging');
  fs.mkdirSync(source);
  const work = initProject('engine-test', 'en', path.join(base, 'projects'));
  return {
    work,
    source,
    stage(file, bytes) {
      const target = path.join(source, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    },
    cli(command, ...extra) {
      const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/workflow.mjs'), command, work, ...extra], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    },
    edit(transform) {
      const rows = fs.readFileSync(path.join(work, 'corpus.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
      const values = new Map(rows.map(row => [row.id, transform(row.en, row)]));
      const manifest = JSON.parse(fs.readFileSync(path.join(work, 'B/manifest.json'), 'utf8'));
      for (const { name, ids } of manifest) {
        const lines = ids.map(id => JSON.stringify({ id, vi: values.get(id) }));
        fs.writeFileSync(path.join(work, `E/${name}.part01.jsonl`), lines.join('\n') + '\n');
      }
    }
  };
}

function checkPatch(work, adapter, relative, revision = 1) {
  const output = path.join(work, 'build', 'preview-r' + revision);
  const manifest = JSON.parse(fs.readFileSync(path.join(output, 'patch-manifest.json'), 'utf8'));
  assert.equal(manifest.adapter, adapter);
  assert.deepEqual(Object.keys(manifest.files), [relative]);
  assert.equal(manifest.files[relative].original_sha256, manifest.compatibility[relative]);
  assert.equal(manifest.playtest, 'not-run');
  const report = JSON.parse(fs.readFileSync(path.join(output, 'build-report.json'), 'utf8'));
  const digest = file => createHash('sha256').update(fs.readFileSync(path.join(output, file))).digest('hex');
  assert.equal(report.final_sha256, digest('final.json'));
  assert.equal(report.artifacts['patch.zip'], digest('patch.zip'));
  assert.equal(report.playtest, 'not-run');
  return fs.readFileSync(path.join(output, relative));
}

test('Ren’Py CLI builds a localized template with blanks filled and native IDs intact', t => {
  const f = fixture(t);
  const file = 'game/tl/vi/script.rpy';
  const template = '# game/script.rpy:1\ntranslate vi start_1234abcd:\n    # e "Hello [player]!"\n    e ""\n\ntranslate vi strings:\n    old "Continue"\n    new ""\n';
  f.stage(file, template);
  f.cli('extract-engine', 'renpy', f.source);
  f.cli('batch');
  f.edit(en => en === 'Continue' ? 'Tiếp tục [items[0]]' : en);
  assert.throws(() => f.cli('check'), /interpolation/i);
  assert.throws(() => f.cli('build'), /interpolation/i);
  f.edit(en => en === 'Continue' ? 'Tiếp tục' : 'Chào [player]!');
  f.cli('build');
  assert.equal(checkPatch(f.work, 'renpy', file).toString('utf8'),
    template.replace('e ""', 'e "Chào [player]!"').replace('new ""', 'new "Tiếp tục"'));
  assert.equal(fs.readFileSync(path.join(f.source, file), 'utf8'), template);
});

test('Godot CLI aligns BBCode QA and preserves earlier verified ZIP revisions on build failure', t => {
  const f = fixture(t);
  const file = 'ui/menu.tscn';
  const scene = '[gd_scene format=3]\n[node name="Menu" type="RichTextLabel"]\ntext = "[b]Hello[/b] [i]{player}[/i]"\ntooltip_text = ""\n';
  f.stage(file, scene);
  f.stage('notes.txt', 'Out of scope');
  f.cli('extract-engine', 'godot', f.source);
  f.cli('batch');
  f.edit(() => '[i]{player}[/i] [b]Chào[/b]');
  assert.throws(() => f.cli('check'), /BBCode changed/);
  assert.throws(() => f.cli('build'), /BBCode changed/);
  const finalFile = path.join(f.work, 'final.json');
  assert.ok(!fs.existsSync(finalFile));
  f.edit(en => en.replace('Hello', 'Chào'));
  const corpus = path.join(f.work, 'corpus.jsonl');
  const rows = fs.readFileSync(corpus, 'utf8');
  fs.writeFileSync(corpus, rows.replace('Hello', 'Changed source'));
  assert.throws(() => f.cli('status'), /Engine corpus source\/IDs\/locations changed/);
  fs.writeFileSync(corpus, rows);
  fs.unlinkSync(path.join(f.source, file));
  const snapshot = path.join(f.work, 'original/engine/files', file);
  fs.appendFileSync(snapshot, '; drift\n');
  assert.throws(() => f.cli('build'), /Original engine source hash changed/);
  assert.ok(!fs.existsSync(finalFile));
  const build = path.join(f.work, 'build');
  assert.deepEqual(fs.readdirSync(build), []);
  fs.writeFileSync(snapshot, scene);
  f.cli('build');
  assert.equal(checkPatch(f.work, 'godot', file).toString('utf8'), scene.replace('Hello', 'Chào'));
  const first = path.join(build, 'preview-r1');
  const firstZip = fs.readFileSync(path.join(first, 'patch.zip'));
  const firstFinal = fs.readFileSync(path.join(first, 'final.json'));
  f.edit(en => en.replace('Hello', 'Xin chào'));
  f.cli('build');
  assert.equal(checkPatch(f.work, 'godot', file, 2).toString('utf8'), scene.replace('Hello', 'Xin chào'));
  const second = path.join(build, 'preview-r2');
  const secondZip = fs.readFileSync(path.join(second, 'patch.zip'));
  const secondFinal = fs.readFileSync(path.join(second, 'final.json'));
  assert.notDeepEqual(firstFinal, secondFinal);
  assert.deepEqual(fs.readFileSync(finalFile), secondFinal);

  f.edit(en => en.replace('Hello', 'Chào lại'));
  fs.appendFileSync(snapshot, '; drift\n');
  assert.throws(() => f.cli('build'), /Original engine source hash changed/);
  assert.deepEqual(fs.readdirSync(build).sort(), ['preview-r1', 'preview-r2']);
  assert.deepEqual(fs.readFileSync(path.join(first, 'patch.zip')), firstZip);
  assert.deepEqual(fs.readFileSync(path.join(second, 'patch.zip')), secondZip);
  assert.deepEqual(fs.readFileSync(finalFile), secondFinal);
});

test('Ren’Py rejects duplicate locale keys across files without publishing a project', t => {
  const f = fixture(t);
  const data = 'translate vi strings:\n    old "Continue"\n    new ""\n';
  f.stage('game/tl/vi/menu.rpy', data);
  f.stage('game/tl/vi/extra.rpy', data);
  assert.throws(() => f.cli('extract-engine', 'renpy', f.source), /Duplicate native translation key/);
  for (const name of ['original/engine', 'corpus.jsonl', '.engine-extract-lock']) {
    assert.ok(!fs.existsSync(path.join(f.work, name)), name);
  }
});

test('legacy and new extractors honor the same project extraction lock', t => {
  const f = fixture(t);
  const lock = path.join(f.work, '.engine-extract-lock');
  fs.mkdirSync(lock);
  f.stage('input.json', '{"label":"Start"}');
  assert.throws(() => f.cli('extract', path.join(f.source, 'input.json')), /already running or interrupted/);
  assert.throws(() => f.cli('extract-engine', 'renpy', f.source), /already running or interrupted/);
  assert.throws(() => f.cli('extract-mv', f.source), /already running or interrupted/);
  assert.throws(() => f.cli('extract-engine', 'wolf-rpg', f.source), /already running or interrupted/);
  fs.rmdirSync(lock);
  f.cli('extract', path.join(f.source, 'input.json'));
});

const unityPython = process.env.VILOC_UNITY_PYTHON || 'python';
const hasUnity = spawnSync(unityPython, ['-I', '-c', 'import UnityPy; assert UnityPy.__version__ == "1.25.4"']).status === 0;
test('Unity CLI patches a selected JSON TextAsset and preserves its relative install path', {
  skip: hasUnity ? false : 'requires optional UnityPy 1.25.4'
}, t => {
  const f = fixture(t);
  const file = 'Demo_Data/resources.assets';
  const binary = makeUnityFixture();
  const config = { pathId: fixturePathId, keys: ['menu.start'] };
  f.stage(file, binary);
  f.stage('unity-textassets.json', JSON.stringify({ [file]: config }));
  const inventory = spawnSync(process.execPath, [path.join(ROOT, 'scripts/workflow.mjs'),
    'inspect-unity', path.join(f.source, file)], { encoding: 'utf8' });
  assert.equal(inventory.status, 0, inventory.stderr);
  const [textAsset] = JSON.parse(inventory.stdout);
  assert.equal(textAsset.pathId, fixturePathId);
  assert.ok(textAsset.keys.includes('menu.start'));
  f.cli('extract-engine', 'unity', f.source);
  f.cli('batch');
  f.edit(en => en.replace('Start', 'Bắt đầu'));
  f.cli('build');
  assert.equal(readUnity(file, checkPatch(f.work, 'unity', file), config).rows[0].current, 'Bắt đầu {player}');
  assert.deepEqual(fs.readFileSync(path.join(f.source, file)), binary);
});
