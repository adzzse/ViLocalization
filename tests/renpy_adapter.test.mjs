import assert from 'node:assert/strict';
import test from 'node:test';
import { accepts, read, validate } from '../scripts/engines/renpy.mjs';

const relative = 'game/tl/vi/chapter/script.rpy';
const fromLines = lines => Buffer.from(lines.join('\n'), 'utf8');

test('Ren’Py accepts portable .rpy paths inside the vi locale', () => {
  assert(accepts(relative));
  for (const path of [
    'script.rpy', 'game/tl/en/script.rpy', 'game/tl/vi/script.rpyc', 'game/tl/vi/../script.rpy',
    'game/tl/vi//script.rpy', 'game\\tl\\vi\\script.rpy', '/game/tl/vi/script.rpy',
  ]) {
    assert.equal(accepts(path), false, path);
  }
});

test('Ren’Py edits only native text slots and reads the result back', () => {
  const input = Buffer.from([
    '\ufeff# game/chapter/script.rpy:27',
    'translate vi greet_a1b2c3d4:  # explanation',
    '',
    '    # voice "line #1.ogg"',
    '    # e happy @ calm "Hello, [friends[0]!q]!\\n{{literal}" nointeract id greeting (hint="a#b") with dissolve',
    '    # "Narrator" "You made it."',
    '    voice "line #1.ogg"',
    '    e happy @ calm "" nointeract id greeting (hint="a#b") with dissolve  # keep',
    '    "Narrator" "Bienvenue."',
    '',
    'translate vi strings:',
    '    # game/chapter/script.rpy:37',
    '    old "Start{#menu}"',
    "    new 'Start{#menu}'",
  ].join('\r\n'), 'utf8');
  const template = read(relative, input);
  const [line, quoted, string] = template.rows;
  assert.deepEqual(line, {
    key: 'say:greet_a1b2c3d4:1',
    kind: 'dlg',
    speaker: 'e',
    scene: 'greet',
    order: 8,
    en: 'Hello, [friends[0]!q]!\n{{literal}',
    current: '',
    tokens: ['{{', '[friends[0]!q]'],
  });
  assert.equal(quoted.speaker, 'Narrator');
  assert.equal(quoted.current, 'Bienvenue.');
  assert.equal(string.kind, 'text');
  assert.equal(string.en, 'Start{#menu}');
  assert.deepEqual(template.nativeKeys, ['dialogue:greet_a1b2c3d4', string.key]);
  assert.deepEqual(template.render(new Map()), input);
  assert.deepEqual(template.render(new Map([[string.key, string.current]])), input);

  const translation = 'Chào  [friends[0]!q]!\n{{literal} \\n "đẹp"';
  const start = "Bắt đầu 'ngay'{#menu}";
  const rendered = template.render(new Map([[string.key, start], [line.key, translation]]));
  const expected = input.toString('utf8')
    .replace('e happy @ calm ""', 'e happy @ calm "Chào \\ [friends[0]!q]!\\n{{literal} \\\\n \\"đẹp\\""')
    .replace("new 'Start{#menu}'", "new 'Bắt đầu \\'ngay\\'{#menu}'");
  assert.deepEqual(rendered, Buffer.from(expected, 'utf8'));
  const checked = read(relative, rendered);
  assert.deepEqual(checked.rows, [{ ...line, current: translation }, quoted, { ...string, current: start }]);
});

test('Ren’Py and Python literals use their respective escape rules', () => {
  const input = fromLines([
    'translate vi scene_id:',
    '    # "Xin   chào\\ \\!\\n\\t\\[x]\\{y}\\%\\u00E2" nointeract',
    '    "Xin   chào\\ \\!\\n\\t\\[x]\\{y}\\%\\u00E2" nointeract',
    'translate vi strings:',
    '    old "X   Y\\t\\n\\a\\141\\x21\\u00E2\\U0001F603"',
    '    new ""',
  ]);
  const template = read(relative, input);
  const [line, string] = template.rows;
  assert.equal(line.en, 'Xin chào !\nt[[x]{{y}%%â');
  assert.deepEqual(line.tokens, ['[[', '{{', '%%']);
  assert.equal(string.en, 'X   Y\t\n\x07a!â😃');
  const translated = 'A  B\\n\n\t\r\x07😃';
  const dialogue = translated + ' [[x]{{y}%%';
  const rendered = template.render(new Map([[line.key, dialogue], [string.key, translated]]));
  assert.deepEqual(read(relative, rendered).rows.map(row => row.current), [dialogue, translated]);
});

test('Ren’Py validates interpolation and ordered text markup in QA and render', () => {
  assert.deepEqual(validate('Hi [people["with ]"]!q]; [rank] [rank].', '[rank] [rank], chào [people["with ]"]!q].'), []);
  assert.deepEqual(validate('Hi [score:)>8]!', 'Chào [score:)>8]!'), []);
  assert.deepEqual(validate('A [[ [item] {{ %%', 'Loại [[ [item] {{ %%'), []);
  assert.deepEqual(validate('Literal [unfinished', 'Văn bản [unfinished'), []);
  assert.match(validate('Hi!', 'Chào [items[0]]!').join(), /interpolation changed/u);
  assert.match(validate('[item] [item]', '[item]').join(), /interpolation changed/u);
  assert.match(validate('{b}Hi{/b}', '{/b}Chào{b}').join(), /tag or escape sequence changed/u);
  assert.match(validate('A [[ {{', 'B {{ [[').join(), /tag or escape sequence changed/u);
  assert.match(validate('Hi', 'Chào [items[0]').join(), /Malformed Ren’Py/u);
  assert.match(validate('Hi', 'Chào [item(])').join(), /Malformed Ren’Py/u);
  assert.match(validate('Hi', 'Chào {b').join(), /Malformed Ren’Py/u);
  const template = read(relative, fromLines(['translate vi a:', '    # "Hello!"', '    ""']));
  assert.throws(() => template.render(new Map([['say:a:0', 'Chào [items[0]]!']])), /interpolation changed/u);
});

test('Ren’Py rejects ambiguous or unsupported templates with a file and line', () => {
  const cases = [
    [['translate en strings:', '    old "Start"', '    new ""'], /:1: expected a generated translate vi/u],
    [['translate vi python:', '    pass'], /:1: expected a generated translate vi/u],
    [['translate vi x:', '    e "Start"'], /:1: .* needs one source comment/u],
    [['translate vi x:', '    # e "Start"', '    another ""'], /:3: .* differs .* outside the text/u],
    [['translate vi x:', '    # voice "a.ogg"', '    voice "b.ogg"'], /:3: .* differs .* outside the text/u],
    [['translate vi x:', '    # play music "a.ogg"', '    play music "a.ogg"'], /:2: unsupported .* dialogue statement/u],
    [['translate vi x:', '    # "Hello"', '    """broken'], /:3: .*triple-quoted/u],
    [['translate vi x:', '    # "Hello"', '    "Hello" (', '        wait=True)'], /:4: unexpected indentation/u],
    [['translate vi strings:', '    old "Start"'], /:2: old string is missing its new string/u],
    [['translate vi strings:', '    new "Start"'], /:2: expected a single quoted old string/u],
    [['translate vi strings:', '    old"Start"', '    new ""'], /:2: expected a single quoted old string/u],
    [['translate vi strings:', '    old _("Start")', '    new ""'], /:2: expected a single quoted old string/u],
    [['translate vi strings:', '    old "Start"', '    new ""', 'translate vi strings:', '    old "Start"', '    new ""'],
      /:5: duplicate .* old string/u],
    [['translate vi a:', '    # nvl clear', '    nvl clear', 'translate vi a:', '    # "Start"', '    "Start"'],
      /:4: duplicate .* dialogue ID/u],
  ];
  for (const [lines, message] of cases) {
    assert.throws(() => read(relative, fromLines(lines)), error => {
      assert(error.message.startsWith(relative), error.message);
      assert.match(error.message, message);
      return true;
    }, lines.join('\n'));
  }
  assert.throws(() => read(relative, Buffer.from([0xff])), /invalid UTF-8/u);
  const template = read(relative, fromLines(['translate vi a:', '    # "Start"', '    ""']));
  assert.throws(() => template.render(new Map([['say:missing:0', 'Bắt đầu']])), /unknown .* translation slot/u);
  assert.throws(() => template.render(new Map([['say:a:0', '\ud800']])), /invalid .* translation/u);
});
