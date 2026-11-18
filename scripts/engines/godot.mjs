const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const quoted = String.raw`"(?:[^"\\]|\\[\s\S])*"`;
const lexemes = new RegExp(String.raw`${quoted}|;[^\r\n]*|[\[\](){}]|\r?\n|"`, 'g');
const literal = new RegExp(String.raw`^\s*(${quoted})[ \t]*(?:;[^\r\n]*)?$`, 'd');
const assignment = /^\s*(text|tooltip_text|placeholder_text|"text"|"tooltip_text"|"placeholder_text")[ \t]*=/;
const closing = { '[': ']', '(': ')', '{': '}' };
const escapes = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r' };
const bbcode = /\[img(?:[ =][^\]\r\n]*)?\][\s\S]*?\[\/img\]|\[url\][\s\S]*?\[\/url\]|\[\/?[a-z][\w]*(?:[ =][^\]\r\n]*)?\]/g;

export function accepts(relative) {
  return /\.t(?:scn|res)$/i.test(relative) && !relative.split('/').includes('.godot');
}

function isRichText(row) {
  return row.key.endsWith(':text') && /\stype\s*=\s*"RichTextLabel"/.test(row.scene);
}

export function validate(row, value) {
  if (typeof value !== 'string' || !value.isWellFormed() || value.includes('\0')) return ['invalid display string'];
  if (isRichText(row) && JSON.stringify(value.match(bbcode) ?? []) !== JSON.stringify(row.tokens ?? [])) return ['BBCode changed'];
  return [];
}

// shortcut: Godot's saver emits one assignment per logical line, extend the lexer if hand-written layouts need support.
function* statements(source, fail) {
  const stack = [];
  let start = 0;
  for (const { 0: token, index } of source.matchAll(lexemes)) {
    if (token === '"') fail('unterminated string');
    if (Object.hasOwn(closing, token)) {
      stack.push(closing[token]);
    } else if (/^[\])}]$/.test(token)) {
      if (stack.pop() !== token) fail('unbalanced delimiter');
    } else if (token.endsWith('\n') && !stack.length) {
      yield [source.slice(start, index), start];
      start = index + token.length;
    }
  }
  if (stack.length) fail('unbalanced delimiter');
  yield [source.slice(start), start];
}

function displayString(value, fail) {
  // The native resource parser interprets escapes on bytes before decoding UTF-8.
  const bytes = Buffer.from(value.slice(1, -1), 'utf8').toString('latin1');
  const unescaped = bytes.replace(/\\(u[\da-fA-F]{4}|U[\da-fA-F]{6}|[\s\S])/g, (_, code) => {
    if (code[0] !== 'u' && code[0] !== 'U') return escapes[code] ?? code;
    const byte = Number.parseInt(code.slice(1), 16);
    if (!(byte > 0 && byte <= 255)) fail('invalid Unicode escape in display string');
    return String.fromCharCode(byte);
  });
  try { return utf8.decode(Buffer.from(unescaped, 'latin1')); }
  catch { return fail('display string escapes must decode to valid UTF-8'); }
}

export function read(relative, bytes) {
  const fail = message => { throw new Error(`${relative}: ${message}`); };
  let source;
  try { source = utf8.decode(bytes); }
  catch { fail('Godot text resources must be valid UTF-8'); }
  if (source.startsWith('\ufeff')) fail('Godot text resources require UTF-8 without a BOM');
  if (source.includes('\0')) fail('unexpected NUL byte');

  const sceneFile = /\.tscn$/i.test(relative);
  const expected = sceneFile ? 'gd_scene' : 'gd_resource';
  const slots = [];
  const seen = new Set();
  let checked = false;
  let section;
  let sectionIndex = 0;
  for (const [statement, offset] of statements(source, fail)) {
    const heading = statement.trimStart();
    if (!heading || heading.startsWith(';')) continue;
    const tag = /^\[([a-z_]+)(?=[\s\]])/.exec(heading)?.[1];
    if (!checked) {
      const fields = heading.replace(new RegExp(`${quoted}|;[^\\r\\n]*`, 'g'), '');
      if (tag !== expected || !/\sformat\s*=\s*[34](?=[\s\]])/.test(fields)) fail(`expected a Godot 4 [${expected}] header (format 3 or 4)`);
      checked = true;
      continue;
    }
    if (tag) {
      section = tag === 'sub_resource' || tag === (sceneFile ? 'node' : 'resource') ? { tag, heading, index: ++sectionIndex } : undefined;
      continue;
    }
    if (!section) continue;

    const property = assignment.exec(statement);
    if (!property) continue;
    const name = property[1].replaceAll('"', '');
    const key = `${section.tag}:${section.index}:${name}`;
    if (seen.has(key)) fail(`repeated property ${key}`);
    seen.add(key);
    const match = literal.exec(statement.slice(property[0].length));
    if (!match) continue;
    const current = displayString(match[1], fail);
    const row = { key, en: current, current, scene: section.heading, kind: 'text' };
    const tokens = isRichText(row) ? current.match(bbcode) ?? [] : [];
    if (tokens.length) row.tokens = tokens;
    const valueOffset = offset + property[0].length;
    const [start, end] = match.indices[1];
    slots.push({ row, start: valueOffset + start, end: valueOffset + end });
  }
  if (!checked) fail(`expected a Godot 4 [${expected}] header (format 3 or 4)`);

  return {
    rows: slots.map(({ row }) => row),
    render(edits) {
      const pieces = [];
      let cursor = 0;
      for (const { row, start, end } of slots) {
        if (!edits.has(row.key)) continue;
        const value = edits.get(row.key);
        if (value === row.current) continue;
        const errors = validate(row, value);
        if (errors.length) fail(`${errors[0]} for ${row.key}`);
        pieces.push(source.slice(cursor, start), JSON.stringify(value));
        cursor = end;
      }
      return pieces.length ? Buffer.from(pieces.join('') + source.slice(cursor)) : bytes;
    },
  };
}
