import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ROOT, initProject, extractFlatJson, buildBatches, appendBatch, inspectProject, finalize, rebuild, build, parseTable, validateTranslation } from '../scripts/workflow.mjs';
import { pruneBuilds } from '../scripts/preview-builds.mjs';

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/game/qa.json'), 'utf8'));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, value) => fs.writeFileSync(file, JSON.stringify(value));
const jsonl = rows => rows.map(row => JSON.stringify(row)).join('\n') + '\n';

function fixture(t, table = { greeting: 'Hello, {PLAYER}!', again: 'Hello, {PLAYER}!', blank: '' }, language = 'en') {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vilocalization-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const work = initProject('test-game', language, base);
  const input = path.join(base, 'source.json');
  const bytes = Buffer.isBuffer(table) ? table : Buffer.from(JSON.stringify(table));
  fs.writeFileSync(input, bytes);
  const extracted = extractFlatJson(work, input);
  const manifest = buildBatches(work);
  function edits(rows, revision = '01', batch = manifest[0].name) {
    const file = path.join(work, `E/${batch}.part${revision}.jsonl`);
    fs.writeFileSync(file, jsonl(rows));
    return file;
  }
  return { base, work, input, bytes, extracted, manifest, edits };
}

test('Japanese to Vietnamese completes the CLI-backed batch pipeline without changing the source', t => {
  const table = JSON.parse('{"menu":"はじめから","hello":"こんにちは、{PLAYER}！","__proto__":"秘密","blank":""}');
  const f = fixture(t, table, 'ja');
  assert.equal(read(path.join(f.work, 'project.json')).source_language, 'ja');
  assert.equal(f.extracted.identity, 'byte-identical');
  assert.equal(f.extracted.entries, 4);
  const target = JSON.parse('{"menu":"Chơi mới","hello":"Chào, {PLAYER}!","__proto__":"Bí mật","blank":""}');
  f.edits(Object.entries(target).filter(([id]) => id !== 'blank').map(([id, vi]) => ({ id, vi })));
  assert.deepEqual(finalize(f.work), { entries: 4, errors: 0 });
  assert.equal(fs.existsSync(path.join(f.work, 'dialogue.txt')), false);
  assert.deepEqual(read(rebuild(f.work)), target);
  assert.deepEqual(fs.readFileSync(f.input), f.bytes);
  assert.deepEqual(fs.readFileSync(path.join(f.work, 'original/strings.json')), f.bytes);
});

test('identity rebuild preserves BOM, CRLF and original formatting byte for byte', t => {
  const bytes = Buffer.from('\uFEFF{\r\n  "same": "Keep {VAR}",\r\n  "space": "  "\r\n}\r\n');
  const f = fixture(t, bytes);
  f.edits([{ id: 'same', vi: 'Keep {VAR}' }]);
  finalize(f.work);
  assert.deepEqual(fs.readFileSync(rebuild(f.work)), bytes);
});

test('QA preserves case, multiplicity, tag order, timing, printf, control codes and newlines', () => {
  const bad = [
    ['Hi {PLAYER}', 'Chào {player}'],
    ['{A} {A}', '{A}'],
    ['{0:N2}', '{0}'],
    ['${amount}', '{amount}'],
    ['<b><i>Hello</i></b>', '<i><b>Chào</b></i>'],
    ['<B>Hello</B>', 'Chào'],
    ['<B>Hello</B>', '<b>Chào</b>'],
    ['<color=RED>Hi</color>', '<color=red>Chào</color>'],
    ['[0.00-2.50]Hello', 'Chào[0.00-2.50]'],
    ['[0-1]Hello [1-2]again', '[1-2]Chào [0-1]lại'],
    ['Slot %02d', 'Ô %d'],
    ['Hello %1$s', 'Chào %s'],
    ['Hi [player]', 'Chào [Player]'],
    ['Hi $hero$', 'Chào $Hero$'],
    ['\\V[1] gold', '\\V[2] vàng'],
    ['\\C[1]Red\\C[0]', '\\C[0]Đỏ\\C[1]'],
    ['a\nb', 'a b'],
    ['a\r\nb', 'a\nb'],
    ['a\\nb', 'a b'],
    ['Hello', '   ']
  ];
  for (const [source, target] of bad) assert.ok(validateTranslation(source, target, config).length, JSON.stringify([source, target]));
  assert.deepEqual(validateTranslation('{A} before {B}', '{B} sau {A}', config), []);
  assert.deepEqual(validateTranslation('%1$s scored %2$d points', '%2$d điểm thuộc về %1$s', config), []);
  assert.deepEqual(validateTranslation('Literal %%s then %d', 'Chuỗi %%s rồi %d', config), []);
  assert.deepEqual(validateTranslation('[0-1]<b>Hi {PLAYER}</b>\nSlot %02d', '[0-1]<b>Chào {PLAYER}</b>\nÔ %02d', config), []);
});

test('unnumbered printf arguments retain runtime order while numbered arguments can move', () => {
  assert.ok(validateTranslation('%s scored %d points', '%d điểm thuộc về %s', config).length);
  assert.deepEqual(validateTranslation('%1$s scored %2$d points', '%2$d điểm thuộc về %1$s', config), []);
});

test('flat parser rejects duplicate or nested keys, non-strings and damaged UTF-8', () => {
  for (const text of ['{"a":"x","a":"y"}', '{"a":"x","\\u0061":"y"}', '{"a":{}}', '{"a":3}', '[]', 'null', '{"":"x"}', '{"line\\nbreak":"x"}']) {
    assert.throws(() => parseTable(Buffer.from(text)), undefined, text);
  }
  assert.throws(() => parseTable(Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d])), /UTF-8/);
  assert.deepEqual(parseTable(Buffer.from('{"a":"Text with \\"key\\": and comma, braces {}"}')), { a: 'Text with "key": and comma, braces {}' });
});

test('missing edits block finalization and return failure from the actual CLI', t => {
  const f = fixture(t);
  assert.equal(inspectProject(f.work).errors.length, 2);
  assert.throws(() => finalize(f.work), /missing translation/);
  assert.equal(fs.existsSync(path.join(f.work, 'final.json')), false);
  const cli = path.join(ROOT, 'scripts/workflow.mjs');
  const result = spawnSync(process.execPath, [cli, 'check', f.work], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing translation/);
  assert.equal(spawnSync(process.execPath, [cli, 'status', f.work]).status, 0);
});

test('malformed, duplicate, unknown or non-string edits cannot silently disappear', t => {
  const f = fixture(t);
  const file = f.edits([{ id: 'greeting', vi: 'Chào {PLAYER}!' }]);
  const invalid = [
    '{broken json\n',
    jsonl([{ id: 'greeting', vi: null }]),
    jsonl([{ id: 'unknown', vi: 'abc' }]),
    jsonl([{ id: 'greeting', vi: 'x' }, { id: 'greeting', vi: 'y' }])
  ];
  for (const value of invalid) {
    fs.writeFileSync(file, value);
    assert.throws(() => finalize(f.work));
  }
  fs.unlinkSync(file);
  fs.writeFileSync(path.join(f.work, 'E/unowned.part01.jsonl'), '{}\n');
  assert.throws(() => finalize(f.work), /no matching batch/);
});

test('damaged UTF-8 in edits or corpus cannot be exported as replacement characters', t => {
  const f = fixture(t, { greeting: 'Hello' });
  const file = f.edits([{ id: 'greeting', vi: 'Xin chào' }]);
  fs.writeFileSync(file, Buffer.concat([Buffer.from('{"id":"greeting","vi":"Xin '), Buffer.from([0xff]), Buffer.from('"}\n')]));
  assert.throws(() => finalize(f.work), /UTF-8/);
  assert.equal(fs.existsSync(path.join(f.work, 'final.json')), false);
  f.edits([{ id: 'greeting', vi: 'Xin chào' }]);
  const corpus = path.join(f.work, 'corpus.jsonl');
  fs.writeFileSync(corpus, Buffer.concat([Buffer.from('{"id":"greeting","key":"greeting","kind":"text","en":"Hello","vi":"'), Buffer.from([0xff]), Buffer.from('"}\n')]));
  assert.throws(() => inspectProject(f.work), /UTF-8/);
});

test('ordered revisions override earlier edits and stale final output is rejected', t => {
  const f = fixture(t);
  f.edits([{ id: 'greeting', vi: 'Chào {PLAYER}!' }, { id: 'again', vi: 'Chào {PLAYER}!' }]);
  finalize(f.work);
  const output = rebuild(f.work);
  const before = fs.readFileSync(output);
  f.edits([{ id: 'greeting', vi: 'Xin chào {PLAYER}!' }], '02');
  assert.throws(() => rebuild(f.work), /stale/);
  assert.deepEqual(fs.readFileSync(output), before);
  finalize(f.work);
  assert.equal(read(rebuild(f.work)).greeting, 'Xin chào {PLAYER}!');
  f.edits([{ id: 'greeting', vi: 'Sai biến {player}' }], '03');
  assert.throws(() => finalize(f.work), /protected token/);
  assert.throws(() => rebuild(f.work), /protected token/);
});

test('source file and corpus drift both stop export', t => {
  const f = fixture(t);
  const corpusFile = path.join(f.work, 'corpus.jsonl');
  const originalCorpus = fs.readFileSync(corpusFile, 'utf8');
  const rows = originalCorpus.trim().split('\n').map(JSON.parse);
  rows[0].en = 'An unreviewed game update';
  fs.writeFileSync(corpusFile, jsonl(rows));
  assert.throws(() => inspectProject(f.work), /source\/IDs changed/);
  fs.writeFileSync(corpusFile, originalCorpus);
  fs.appendFileSync(path.join(f.work, 'original/strings.json'), ' ');
  assert.throws(() => inspectProject(f.work), /hash changed/);
});

test('manifest cannot drop, duplicate or add a source occurrence', t => {
  const f = fixture(t);
  const file = path.join(f.work, 'B/manifest.json');
  for (const ids of [['greeting'], ['greeting', 'greeting'], ['greeting', 'again', 'extra']]) {
    save(file, [{ ...f.manifest[0], ids }]);
    assert.throws(() => inspectProject(f.work), /Manifest/);
  }
});

test('dialogue batching keeps occurrences distinct and sorts inside each scene', t => {
  const f = fixture(t);
  const file = path.join(f.work, 'corpus.jsonl');
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
  rows[0] = { ...rows[0], kind: 'dlg', scene: 'scene-a', order: 2, speaker: 'A' };
  rows[1] = { ...rows[1], kind: 'dlg', scene: 'scene-a', order: 1, speaker: 'B' };
  fs.writeFileSync(file, jsonl(rows));
  // Recreate the untouched fixture manifest before any translation exists.
  fs.unlinkSync(path.join(f.work, 'B/manifest.json'));
  const manifest = buildBatches(f.work);
  assert.deepEqual(manifest[0].ids, ['again', 'greeting']);
  assert.equal(manifest[0].lines, 2);
  assert.throws(() => buildBatches(f.work), /already exist/);
  f.edits([{ id: 'again', vi: 'Chào, {PLAYER}!' }, { id: 'greeting', vi: 'Xin chào, {PLAYER}!' }], '01', manifest[0].name);
  const { dialogue } = finalize(f.work);
  assert.match(fs.readFileSync(dialogue, 'utf8'), /@again \| B\nEN: Hello, \{PLAYER\}!\nVI: Chào, \{PLAYER\}!/);
});

test('finalize exports scene-ordered source, English references and current Vietnamese dialogue', t => {
  const f = fixture(t, { later: '後\n<color=red>あと</color>', earlier: '前', menu: '設定' }, 'ja');
  const corpus = path.join(f.work, 'corpus.jsonl');
  const rows = fs.readFileSync(corpus, 'utf8').trim().split('\n').map(JSON.parse);
  rows[0] = { ...rows[0], kind: 'dlg', scene: 'scene-a', order: 2, speaker: 'Mira' };
  rows[1] = { ...rows[1], kind: 'dlg', scene: 'scene-a', order: 1 };
  fs.writeFileSync(corpus, jsonl(rows));
  fs.unlinkSync(path.join(f.work, 'B/manifest.json'));
  const [dialogueBatch, textBatch] = buildBatches(f.work);
  const english = path.join(f.work, 'dialogue.en.json');
  save(english, { later: 'Later\n<color=red>next</color>' });
  const source = spawnSync(process.execPath, [path.join(ROOT, 'scripts/workflow.mjs'), 'export-dialogue', f.work], { encoding: 'utf8' });
  assert.equal(source.status, 0, source.stderr);
  assert.equal(fs.existsSync(path.join(f.work, 'final.json')), false);
  const sourceFile = path.join(f.work, 'dialogue.source.txt');
  f.edits([{ id: 'later', vi: 'Sau\n<color=red>tiếp</color>' }, { id: 'earlier', vi: 'Trước' }], '01', dialogueBatch.name);
  f.edits([{ id: 'earlier', vi: 'Lúc trước' }], '02', dialogueBatch.name);
  f.edits([{ id: 'menu', vi: 'Cài đặt' }], '01', textBatch.name);

  const { dialogue } = finalize(f.work);
  const expected = [
    '# Hội thoại', '', '## CẢNH scene-a', '',
    '@earlier', 'JA: 前', 'EN: [Không có]', 'VI: Lúc trước', '',
    '@later | Mira', 'JA: 後', '    <color=red>あと</color>',
    'EN: Later', '    <color=red>next</color>', 'VI: Sau', '    <color=red>tiếp</color>', '', '',
  ].join('\n');
  assert.equal(fs.readFileSync(dialogue, 'utf8'), expected);
  assert.equal(fs.readFileSync(sourceFile, 'utf8'), expected.replace('VI: Lúc trước', 'VI: ').replace('VI: Sau\n    <color=red>tiếp</color>', 'VI: '));
  const final = fs.readFileSync(path.join(f.work, 'final.json'), 'utf8');
  save(english, { menu: 'Settings' });
  assert.throws(() => finalize(f.work), /dialogue.en.json must map dialogue IDs/);
  assert.equal(fs.readFileSync(dialogue, 'utf8'), expected);
  assert.equal(fs.readFileSync(path.join(f.work, 'final.json'), 'utf8'), final);
});

test('per-row literal engine tokens are checked', t => {
  const f = fixture(t, { code: 'Press <IDLE NEUTRAL 1>' });
  const corpus = path.join(f.work, 'corpus.jsonl');
  const row = JSON.parse(fs.readFileSync(corpus, 'utf8'));
  fs.writeFileSync(corpus, jsonl([{ ...row, tokens: ['<IDLE NEUTRAL 1>'] }]));
  f.edits([{ id: 'code', vi: 'Nhấn <IDLE NEUTRAL 2>' }]);
  assert.throws(() => finalize(f.work), /literal token changed/);
});

test('failed output publish leaves no stale temporary file and can be retried', t => {
  const f = fixture(t, { id: 'Hello' });
  f.edits([{ id: 'id', vi: 'Xin chào' }]);
  const finalFile = path.join(f.work, 'final.json');
  fs.mkdirSync(finalFile);
  assert.throws(() => finalize(f.work));
  fs.rmdirSync(finalFile);
  finalize(f.work);
  assert.equal(read(finalFile).id, 'Xin chào');
  fs.unlinkSync(finalFile);
  fs.writeFileSync(finalFile + '.tmp', 'old temporary file');
  finalize(f.work);
  assert.equal(read(finalFile).id, 'Xin chào');
  assert.equal(fs.readFileSync(finalFile + '.tmp', 'utf8'), 'old temporary file');
});

test('duplicate JSONL keys fail with file, line and key instead of silently choosing one', t => {
  const f = fixture(t, { id: 'Hello' });
  const file = f.edits([{ id: 'id', vi: 'Xin chào' }]);
  const name = path.basename(file);
  for (const line of [
    '{"id":"id","vi":"Xin chào","vi":"Tạm biệt"}',
    '{"id":"id","id":"id","vi":"Xin chào"}',
    '{"id":"id","vi":"Xin chào","\\u0076i":"Tạm biệt"}'
  ]) {
    fs.writeFileSync(file, line + '\n');
    for (const command of ['check', 'finalize']) {
      const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/workflow.mjs'), command, f.work], { encoding: 'utf8' });
      assert.notEqual(result.status, 0, command);
      assert.match(result.stderr, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':1'));
      assert.match(result.stderr, /Duplicate JSON key/);
    }
    assert.equal(fs.existsSync(path.join(f.work, 'final.json')), false);
  }
});

test('a file-level BOM is accepted but a BOM on a later JSONL line is not', t => {
  const f = fixture(t, { first: 'One', second: 'Two' });
  const file = f.edits([{ id: 'first', vi: 'Một' }, { id: 'second', vi: 'Hai' }]);
  fs.writeFileSync(file, '\uFEFF' + fs.readFileSync(file, 'utf8'));
  assert.equal(inspectProject(f.work).errors.length, 0);
  fs.writeFileSync(file, jsonl([{ id: 'first', vi: 'Một' }]).replace('\n', '\n\uFEFF') + jsonl([{ id: 'second', vi: 'Hai' }]));
  assert.throws(() => inspectProject(f.work), new RegExp(path.basename(file) + ':2'));
});

test('printf validation can be limited to the fields the game formats', t => {
  const f = fixture(t, { plain: '100% done', formatted: 'Slot %02d' });
  f.edits([{ id: 'plain', vi: 'Đã xong 100%' }, { id: 'formatted', vi: 'Ô %02d' }]);
  const qaFile = path.join(f.work, 'qa.json');
  save(qaFile, { ...read(qaFile), printf_ids: ['formatted'] });
  assert.deepEqual(inspectProject(f.work).errors, []);
  assert.equal(finalize(f.work).errors, 0);
  f.edits([{ id: 'plain', vi: 'Đã xong 100%' }, { id: 'formatted', vi: 'Ô %d' }], '02');
  assert.throws(() => finalize(f.work), /printf/);
  for (const printf_ids of [['formatted', 'formatted'], ['formatted', 'missing'], [''], 'formatted']) {
    save(qaFile, { ...read(qaFile), printf_ids });
    assert.throws(() => finalize(f.work), /printf_ids/);
  }
});

test('batch builder accepts one UTF-8 BOM at the start of the corpus', t => {
  const f = fixture(t, { id: 'Hello' });
  const before = JSON.parse(JSON.stringify(f.manifest));
  fs.unlinkSync(path.join(f.work, 'B/manifest.json'));
  const corpus = path.join(f.work, 'corpus.jsonl');
  fs.writeFileSync(corpus, '\uFEFF' + fs.readFileSync(corpus, 'utf8'));
  assert.deepEqual(buildBatches(f.work), before);
});

test('batch readout distinguishes real newlines from literal escapes', t => {
  const table = { newline: 'a\nb', literal: 'a\\nb', crlf: 'a\r\nb', cr: 'a\rb' };
  const f = fixture(t, table);
  fs.unlinkSync(path.join(f.work, 'B/manifest.json'));
  const corpus = path.join(f.work, 'corpus.jsonl');
  const rows = fs.readFileSync(corpus, 'utf8').trim().split('\n').map(JSON.parse).map(row => ({ ...row, vi: row.en }));
  fs.writeFileSync(corpus, jsonl(rows));
  buildBatches(f.work);
  const readout = fs.readdirSync(path.join(f.work, 'B')).filter(name => name.endsWith('.txt'))
    .map(name => fs.readFileSync(path.join(f.work, 'B', name), 'utf8')).join('').split('\n');
  const expected = { newline: 'a\\nb', literal: 'a\\\\nb', crlf: 'a\\r\\nb', cr: 'a\\rb' };
  for (const [id, escaped] of Object.entries(expected)) {
    const start = readout.indexOf('@' + id);
    assert.ok(start >= 0, id);
    assert.equal(readout[start + 1], 'EN: ' + escaped);
    assert.equal(readout[start + 2], 'VI: ' + escaped);
  }
});

test('init preserves existing projects and rejects paths or Windows device names', t => {
  const f = fixture(t);
  assert.throws(() => initProject('test-game', 'en', f.base), /EEXIST/);
  for (const slug of ['../outside', 'CON', 'con', 'aux', 'a/b', 'a b', 'a--b']) {
    assert.throws(() => initProject(slug, 'en', f.base), /slug/);
  }
  assert.throws(() => initProject('valid', '../en', f.base), /source language/);
  assert.deepEqual(fs.readFileSync(f.input), f.bytes);
});

test('custom engine can use core QA but cannot invoke the flat JSON writer', t => {
  const f = fixture(t);
  const file = path.join(f.work, 'project.json');
  save(file, { ...read(file), adapter: null });
  f.edits([{ id: 'greeting', vi: 'Chào {PLAYER}!' }, { id: 'again', vi: 'Chào {PLAYER}!' }]);
  assert.equal(finalize(f.work).errors, 0);
  assert.throws(() => rebuild(f.work), /engine-specific/);
});

test('build CLI publishes current edits only after QA passes', t => {
  const f = fixture(t, { id: 'Hello {PLAYER}' });
  const cli = path.join(ROOT, 'scripts/workflow.mjs');
  const invoke = command => spawnSync(process.execPath, [cli, command, f.work], { encoding: 'utf8' });
  assert.match(invoke('status').stdout, /next_batch: \{ name: 'b001_text', missing: 1 \}/);
  assert.equal(invoke('build').status, 1);
  assert.equal(fs.existsSync(path.join(f.work, 'final.json')), false);
  f.edits([{ id: 'id', vi: 'Chào {PLAYER}' }]);
  const result = invoke('build');
  assert.equal(result.status, 0, result.stderr);
  const output = path.join(f.work, 'build/strings.vi.json');
  assert.deepEqual(read(output), { id: 'Chào {PLAYER}' });
  f.edits([{ id: 'id', vi: 'Chào {OTHER}' }], '02');
  assert.throws(() => build(f.work), /protected token changed/);
  assert.deepEqual(read(output), { id: 'Chào {PLAYER}' });
  assert.deepEqual(read(path.join(f.work, 'final.json')), { id: 'Chào {PLAYER}' });
});

test('append-batch resumes after corpus update and preserves earlier batch and edits', t => {
  const f = fixture(t, { old: 'Old' });
  const project = path.join(f.work, 'project.json');
  const manifest = path.join(f.work, 'B/manifest.json');
  const manifestBefore = fs.readFileSync(manifest);
  const corpus = path.join(f.work, 'corpus.jsonl');
  const corpusBefore = fs.readFileSync(corpus);
  const selection = path.join(f.base, 'b002_dialogue.jsonl');
  const row = { id: 'scene:4', kind: 'dlg', en: 'Hello\nthere', vi: '', speaker: 'NPC', scene: 'Scene 1' };
  fs.writeFileSync(selection, jsonl([row]));
  assert.throws(() => appendBatch(f.work, selection), /custom adapters/);
  save(project, { ...read(project), adapter: null });
  const existingEdit = f.edits([{ id: 'old', vi: 'Cũ' }]);
  const editBefore = fs.readFileSync(existingEdit);
  assert.deepEqual(appendBatch(f.work, selection), { name: 'b002_dialogue', lines: 1, appended: true });
  assert.deepEqual(fs.readFileSync(corpus).subarray(0, corpusBefore.length), corpusBefore);
  assert.match(fs.readFileSync(path.join(f.work, 'B/b002_dialogue.txt'), 'utf8'), /@scene:4 \| NPC\nEN: Hello\\nthere/);
  fs.writeFileSync(manifest, manifestBefore);
  assert.throws(() => inspectProject(f.work), /does not cover/);
  assert.equal(appendBatch(f.work, selection).appended, true);
  assert.equal(appendBatch(f.work, selection).appended, false);
  assert.deepEqual(read(manifest).map(batch => batch.ids), [['old'], ['scene:4']]);
  assert.deepEqual(inspectProject(f.work).nextBatch, { name: 'b002_dialogue', missing: 1 });
  assert.deepEqual(fs.readFileSync(existingEdit), editBefore);
  fs.writeFileSync(selection, jsonl([{ ...row, en: 'Different' }]));
  assert.throws(() => appendBatch(f.work, selection), /disagrees/);
});

function previewFixture(t) {
  const f = fixture(t);
  const root = path.join(f.work, 'build');
  const hex = bytes => createHash('sha256').update(bytes).digest('hex');
  function preview(revision, verified, legacy = false) {
    const dir = path.join(root, `preview-r${revision}`);
    fs.mkdirSync(dir);
    const name = legacy ? 'pilot.pck' : 'preview.zip';
    fs.writeFileSync(path.join(dir, name), 'payload');
    const artifacts = { [name]: hex('payload') };
    if (legacy) {
      fs.mkdirSync(path.join(dir, 'game'));
      fs.writeFileSync(path.join(dir, 'game/copy.exe'), 'game');
      save(path.join(dir, 'build-report.json'), { game: 'Z:\\old\\game\\copy.exe', game_sha256: hex('game'), pilot_pck_sha256: artifacts[name] });
    } else {
      save(path.join(dir, 'build-report.json'), { artifacts });
    }
    if (verified) save(path.join(dir, 'verification.json'), { artifacts });
    fs.writeFileSync(path.join(dir, 'build.log'), 'diagnostic');
    return dir;
  }
  return { ...f, root, preview };
}

test('prune lists only superseded payloads and preserves evidence and rollback when explicitly applied', async t => {
  const f = previewFixture(t);
  const old = f.preview(7, false, true);
  const pinned = f.preview(8, true);
  const rollback = f.preview(9, true);
  const latest = f.preview(10, true);
  const pending = f.preview(11, false);
  fs.writeFileSync(path.join(pinned, 'KEEP'), 'manual backup');
  const release = path.join(f.root, 'release.zip');
  fs.writeFileSync(release, 'release');
  const plan = { mode: 'dry-run', retained_verified: ['preview-r10', 'preview-r9'], candidates: ['preview-r7'], bytes: 11 };
  assert.deepEqual(await pruneBuilds(f.work), plan);
  assert.equal(fs.existsSync(path.join(old, 'pruned.json')), false);
  assert.deepEqual(await pruneBuilds(f.work, true), { ...plan, mode: 'apply' });
  assert.equal(fs.existsSync(path.join(old, 'pilot.pck')), false);
  assert.equal(fs.existsSync(path.join(old, 'game/copy.exe')), false);
  const note = read(path.join(old, 'pruned.json'));
  assert.deepEqual(note.artifacts.map(file => file.bytes), [4, 7]);
  assert.deepEqual(note.retained_verified, plan.retained_verified);
  assert.equal(fs.readFileSync(path.join(old, 'build.log'), 'utf8'), 'diagnostic');
  assert.ok(read(path.join(old, 'build-report.json')).game_sha256);
  for (const dir of [pinned, rollback, latest, pending]) assert.equal(fs.existsSync(path.join(dir, 'preview.zip')), true);
  assert.equal(fs.existsSync(release), true);
  assert.deepEqual((await pruneBuilds(f.work, true)).candidates, []);
  fs.writeFileSync(path.join(old, 'pilot.pck'), 'payload');
  assert.equal((await pruneBuilds(f.work, true)).bytes, 7);
  assert.deepEqual(read(path.join(old, 'pruned.json')), note);
});

test('prune uses a managed revision as rollback only after a passing playtest of its payload', async t => {
  const f = previewFixture(t);
  f.preview(1, false);
  f.preview(2, true);
  function managed(revision, verification) {
    const dir = f.preview(revision, false);
    const buildReport = path.join(dir, 'build-report.json');
    const report = read(buildReport);
    save(buildReport, { ...report, final_sha256: 'a'.repeat(64) });
    save(path.join(dir, 'verification.json'), { artifacts: report.artifacts, ...verification });
  }
  const passed = { result: 'pass', scope: 'Menu, dialogue and rollback on a game copy' };
  managed(3, passed);
  managed(4, { ...passed, result: 'fail' });
  managed(5, {});
  managed(6, { result: 'pass', scope: '  ' });
  managed(7, { ...passed, artifacts: { 'preview.zip': 'b'.repeat(64) } });

  const plan = { mode: 'dry-run', retained_verified: ['preview-r3', 'preview-r2'], candidates: ['preview-r1'], bytes: 7 };
  assert.deepEqual(await pruneBuilds(f.work), plan);
  assert.deepEqual(await pruneBuilds(f.work, true), { ...plan, mode: 'apply' });
  assert.equal(fs.existsSync(path.join(f.root, 'preview-r4/preview.zip')), true);
});

test('prune rejects drift and paths outside the preview before deleting payload', async t => {
  const f = previewFixture(t);
  const old = f.preview(1, false, true);
  const rollback = f.preview(2, true);
  assert.deepEqual((await pruneBuilds(f.work)).candidates, []);
  f.preview(3, true);
  const backup = path.join(rollback, 'preview.zip');
  fs.writeFileSync(backup, 'changed');
  await assert.rejects(pruneBuilds(f.work, true), /hash changed/);
  fs.writeFileSync(backup, 'payload');
  fs.writeFileSync(path.join(old, 'pilot.pck'), 'changed');
  await assert.rejects(pruneBuilds(f.work, true), /hash changed/);
  assert.equal(fs.existsSync(path.join(old, 'game/copy.exe')), true);
  assert.equal(fs.existsSync(path.join(old, 'pruned.json')), false);
  save(path.join(old, 'build-report.json'), { artifacts: { '../release.zip': 'a'.repeat(64) } });
  await assert.rejects(pruneBuilds(f.work, true), /Invalid preview artifact/);
  fs.unlinkSync(path.join(old, 'build-report.json'));
  fs.symlinkSync(rollback, path.join(f.root, 'preview-r4'), 'junction');
  await assert.rejects(pruneBuilds(f.work, true), /Expected a local directory/);
  assert.equal(fs.readFileSync(backup, 'utf8'), 'payload');
});
