import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accepts, read } from '../scripts/engines/godot.mjs';

const scene = readFileSync(new URL('./fixtures/godot/screen.tscn', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

test('Godot scene round trip keeps byte layout, stable slots, and resource references', () => {
  const input = Buffer.from(scene.replaceAll('\n', '\r\n'));
  const { rows, render } = read('ui/screen.tscn', input);
  assert.deepEqual(rows.map(row => row.en), [
    '[b]Welcome {name}[/b]\r\nPlease press "Enter". C:\\Guide',
    'See; instructions',
    'Type a note',
    'Next',
    'Next',
  ]);
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
  assert.deepEqual(rows[0].tokens, ['[b]', '[/b]']);
  assert.deepEqual(render(new Map()), input);
  assert.deepEqual(render(new Map(rows.map(row => [row.key, row.en]))), input);

  const translated = '[b]Chào {name}[/b]\r\nNhấn "Enter" nhé. C:\\Hướng dẫn 🚀';
  const output = render(new Map([[rows[0].key, translated], [rows[4].key, '']]));
  const originalLiteral = String.raw`"[b]Welcome {name}[/b]` + '\r\n' + String.raw`Please press \"Enter\". C:\\Guide"`;
  const originalEnd = 'text = "Next"\r\n';
  const expected = input.toString().slice(0, -originalEnd.length).replace(originalLiteral, JSON.stringify(translated));
  assert.deepEqual(output, Buffer.from(expected + 'text = ""\r\n'));
  const rebuilt = read('ui/screen.tscn', output).rows;
  assert.deepEqual(rebuilt.map(row => row.key), rows.map(row => row.key));
  assert.deepEqual(rebuilt.map(row => row.current), [translated, 'See; instructions', 'Type a note', 'Next', '']);
  assert.throws(() => render(new Map([[rows[0].key, '[/b]Chào {name}[b]']])), /BBCode changed/);
  assert.throws(() => render(new Map([[rows[1].key, '\ud800']])), /invalid display string/);
});

test('Godot resource display strings use native escapes and ignore other values', () => {
  const input = Buffer.from(String.raw`[gd_resource type="Resource" format=4]

[sub_resource type="Resource" id="Resource_local"]
resource_name = "Keep this internal name"
tooltip_text = &"Skip StringName"

[resource]
metadata/text = "Keep this identifier"
metadata/dependency = SubResource("Resource_local")
text = "Caf\u00C3\u00A9\t\v\U000041"`);
  const { rows, render } = read('message.tres', input);
  assert.deepEqual(rows.map(row => row.en), ['Café\tvA']);
  const target = 'Tiếng Việt \u000b "\n\\';
  const output = render(new Map([[rows[0].key, target]]));
  assert.deepEqual(read('message.tres', output).rows.map(row => row.current), [target]);
  assert.ok(output.toString().endsWith('text = ' + JSON.stringify(target)));
});

test('Godot adapter rejects incompatible, malformed, or ambiguous resources', () => {
  assert.ok(accepts('ui/card.TSCN'));
  assert.ok(accepts('data/message.tres'));
  for (const unsupported of ['.godot/imported/screen.tscn', 'screen.scn', 'content.pck', 'title.gd']) {
    assert.equal(accepts(unsupported), false);
  }
  assert.throws(() => read('invalid.tscn', Buffer.from([0xe0, 0x00])), /valid UTF-8/);
  assert.throws(() => read('invalid.tscn', Buffer.from('\ufeff' + scene)), /without a BOM/);
  assert.throws(() => read('invalid.tscn', Buffer.from('[gd_scene format=2]')), /format 3 or 4/);
  assert.throws(() => read('invalid.tscn', Buffer.from('[gd_scene format=3]\ntext = "')), /unterminated string/);
  assert.throws(() => read('invalid.tscn', Buffer.from('[gd_scene format=3]\nmetadata/test = {]')), /unbalanced delimiter/);
  assert.throws(() => read('invalid.tscn', Buffer.from(scene + 'text = "Another assignment"')), /repeated property/);
});
