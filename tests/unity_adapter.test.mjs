import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { accepts, list, read } from '../scripts/engines/unity.mjs';
import { fixturePathId, fixtureScript, makeUnityFixture, untouchedScript } from './fixtures/unity-textasset.mjs';

const relative = 'Test_Data/resources.assets';
const config = { pathId: fixturePathId, keys: ['menu.start', 'menu.exit'] };
const python = process.env.VILOC_UNITY_PYTHON || 'python';
const hasUnityPy = spawnSync(python, ['-I', '-c', 'import UnityPy; assert UnityPy.__version__ == "1.25.4"']).status === 0;
const optional = { skip: hasUnityPy ? false : 'requires optional UnityPy 1.25.4' };

test('Unity accepts .assets paths and requires an explicit signed path ID and keys', () => {
  assert.ok(accepts(relative));
  for (const path of ['resources.bundle', 'Test_Data/resources.assets.resS', '../resources.assets', 'C:/resources.assets']) {
    assert.equal(accepts(path), false);
  }
  assert.throws(() => read(relative, Buffer.alloc(0), { ...config, pathId: Number(fixturePathId) }), /pathId/);
  assert.throws(() => read(relative, Buffer.alloc(0), { ...config, pathId: '9223372036854775808' }), /pathId/);
  assert.throws(() => read(relative, Buffer.alloc(0), { ...config, keys: ['menu.exit', 'menu.exit'] }), /distinct/);
});

test('Unity inspects and rewrites only explicitly chosen TextAsset string values', optional, () => {
  const original = makeUnityFixture();
  assert.deepEqual(list(relative, original), [
    { pathId: fixturePathId, name: 'Main Menu', keys: ['menu.start', 'menu.exit', 'internal.id'] },
    { pathId: '42', name: 'Other Menu', keys: ['menu.start', 'internal.id'] },
  ]);
  const source = read(relative, original, config);
  const key = JSON.stringify([fixturePathId, 'm_Script', 'menu.start']);
  assert.deepEqual(source.rows[0], {
    key, en: 'Start {player}', current: 'Start {player}', kind: 'text', scene: 'Main Menu', order: 0,
  });
  assert.equal(source.render(new Map()), original);
  assert.equal(source.render(new Map([[key, 'Start {player}']])), original);
  assert.throws(() => source.render(new Map([['menu.start', 'wrong key']])), /Invalid Unity translation/);

  const target = 'Bắt đầu "trò chơi"\n{player} 🎮';
  const changed = source.render(new Map([[key, target]]));
  assert.deepEqual(original, makeUnityFixture());
  assert.ok(changed.includes(fixtureScript.replace('"Start {player}"', JSON.stringify(target))));
  assert.ok(changed.includes(untouchedScript));
  assert.deepEqual(read(relative, changed, config).rows.map(row => row.current), [target, 'Exit']);
  assert.equal(read(relative, changed, { pathId: '42', keys: ['menu.start'] }).rows[0].current, 'Other menu');
});

test('Unity rejects malformed or unselected payloads without rendering', optional, () => {
  assert.throws(() => read(relative, Buffer.from('UnityFS\0fake bundle'), config), /standalone Unity/);
  assert.throws(() => read(relative, makeUnityFixture(), { ...config, pathId: '43' }), /must identify a TextAsset/);
  assert.throws(() => read(relative, makeUnityFixture(), { ...config, keys: ['missing'] }), /key is missing/);
  assert.throws(() => read(relative, makeUnityFixture('{"key":"a","\\u006bey":"b"}'), config), /Duplicate/);
  assert.throws(() => read(relative, makeUnityFixture('{"key":["a"]}'), config), /flat JSON object/);
  assert.throws(() => read(relative, makeUnityFixture(Buffer.from([0xff])), config), /surrogates not allowed/);
});
