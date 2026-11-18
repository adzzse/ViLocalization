import { createHash } from 'node:crypto';

const header = /^translate[ \t]+(\w+)[ \t]+([\w.]+)[ \t]*:[ \t]*(?:#.*)?$/u;
const lexemes = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|[#()\[\]{}'"`\\]/gu;
const interpolationParts = /"""(?:\\.|(?!""").)*"""|'''(?:\\.|(?!''').)*'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[[\](){}'":!]/gsu;
const textMarkers = /\[\[|\{\{|〖〖|%%|\[|\{/gu;
const closing = { '(': ')', '[': ']', '{': '}' };
const attributes = /^(?:[ \t]+(?:-?[\p{L}\p{M}\p{N}_.]+|@))*[ \t]*$/u;
const character = /^[\p{L}_][\p{L}\p{M}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{M}\p{N}_]*)*/u;
const qualifier = /^(?:[ \t]+(?:id\b|nointeract\b|with\b)|[ \t]*\()/u;
const nonDialogue = /^(?:voice(?:[ \t]|$)|nvl[ \t]+clear$)/u;
const statements = /^(?:call|camera|default|define|hide|if|image|init|jump|label|menu|nvl|old|new|pass|pause|play|python|queue|return|scene|screen|show|stop|style|translate|while|window|with)\b/u;
const pythonEscapes = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
const sayEscapes = { '{': '{{', '[': '[[', '%': '%%', n: '\n' };

export function accepts(relative) {
  if (typeof relative !== 'string' || !relative.startsWith('game/tl/vi/') || !relative.endsWith('.rpy')) return false;
  return relative.split('/').every(part => part && part !== '.' && part !== '..' && !/[\\:\0]/u.test(part));
}

function unsupported(line, message) {
  throw new Error(`${line.where}: ${message}`);
}

function lex(line) {
  const quotes = [];
  const stack = [];
  let end = line.code.length;
  for (const match of line.code.matchAll(lexemes)) {
    const [token, quoted] = match;
    if (quoted) {
      if (line.code.startsWith(quoted[0].repeat(3), match.index)) {
        unsupported(line, 'triple-quoted Ren’Py templates are unsupported');
      }
      if (!stack.length) quotes.push({ start: match.index, end: match.index + token.length, quoted });
    } else if (token === '#' && !stack.length) {
      end = match.index;
      break;
    } else if (closing[token]) {
      stack.push(closing[token]);
    } else if (!')]}'.includes(token) || stack.pop() !== token) {
      unsupported(line, 'expected a complete single-line Ren’Py statement');
    }
  }
  if (stack.length) unsupported(line, 'expected a complete single-line Ren’Py statement');
  return { code: line.code.slice(0, end).trimEnd(), quotes };
}

function decodeString(quoted, mode, line) {
  const value = quoted.slice(1, -1);
  if (mode === 'say') {
    return value.replace(/ +/gu, ' ').replace(/\\(u([\da-fA-F]{1,4})|.)/gu, (_, escape, hex) => {
      if (hex) return String.fromCharCode(parseInt(hex, 16));
      if (escape === 'u') unsupported(line, 'invalid Ren’Py Unicode escape');
      return sayEscapes[escape] ?? escape;
    });
  }
  return value.replace(/\\(x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8}|[0-7]{1,3}|.)/gu, (literal, escape) => {
    if (/^[xuU]/u.test(escape) && escape.length > 1) {
      const codepoint = parseInt(escape.slice(1), 16);
      if (codepoint > 0x10ffff) unsupported(line, 'invalid Python Unicode escape');
      return String.fromCodePoint(codepoint);
    }
    if (/^[0-7]/u.test(escape)) return String.fromCharCode(parseInt(escape, 8));
    if (/^[xuUN]$/u.test(escape)) unsupported(line, 'unsupported or invalid Python string escape');
    return pythonEscapes[escape] ?? ('\\\'"'.includes(escape) ? escape : literal);
  });
}

function encodeString(value, mode, quote) {
  const escaped = value.replace(/[\x00-\x1f\x7f\\'"]/gu, char => {
    if (char === '\\' || char === quote) return '\\' + char;
    if (char === '\n') return '\\n';
    if (char === "'" || char === '"') return char;
    return '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0');
  });
  return mode === 'say' ? escaped.replace(/(?<= ) /gu, '\\ ') : escaped;
}

function parseSay(line) {
  const { code, quotes } = lex(line);
  if (nonDialogue.test(code)) return { command: code };
  const [first, second] = quotes;
  if (!first || statements.test(code)) unsupported(line, 'unsupported Ren’Py dialogue statement');
  const before = code.slice(0, first.start);
  let text = first;
  let speaker;
  if (!before) {
    const gap = second && code.slice(first.end, second.start);
    if (second && gap && !qualifier.test(gap) && attributes.test(gap)) {
      speaker = decodeString(first.quoted, 'string', line);
      text = second;
    }
  } else {
    const name = character.exec(before)?.[0];
    if (!name || !attributes.test(before.slice(name.length)) || !/[ \t]$/u.test(before)) {
      unsupported(line, 'unsupported Ren’Py speaker expression');
    }
    speaker = name;
  }
  const suffix = code.slice(text.end);
  if (suffix && !qualifier.test(suffix)) unsupported(line, 'unsupported Ren’Py dialogue qualifiers');
  return {
    ...text,
    value: decodeString(text.quoted, 'say', line),
    prefix: code.slice(0, text.start).trimEnd(),
    suffix: suffix.trimStart(),
    speaker,
  };
}

function parsePairLine(line, keyword) {
  const { code, quotes } = lex(line);
  const [quoted] = quotes;
  const prefix = quoted && code.slice(0, quoted.start);
  if (quotes.length !== 1 || prefix.trimEnd() !== keyword || prefix.length === keyword.length || code.length !== quoted.end) {
    unsupported(line, `expected a single quoted ${keyword} string`);
  }
  return { ...quoted, value: decodeString(quoted.quoted, 'string', line) };
}

function interpolationEnd(value, start) {
  const parts = new RegExp(interpolationParts);
  parts.lastIndex = start + 1;
  const stack = [']'];
  for (let part = parts.exec(value); part; part = parts.exec(value)) {
    const token = part[0];
    if (token.length !== 1) continue;
    if (token === ':' || token === '!') {
      if (stack.length === 1 && (token === ':' || value[parts.lastIndex] !== '=')) {
        return value.indexOf(']', parts.lastIndex);
      }
    } else if (closing[token]) {
      stack.push(closing[token]);
    } else {
      if (stack.pop() !== token) return -1;
      if (!stack.length) return part.index;
    }
  }
  return -1;
}

function textStructure(value) {
  const interpolation = [];
  const ordered = [];
  const escapes = [];
  const malformed = [];
  const markers = new RegExp(textMarkers);
  for (let marker = markers.exec(value); marker; marker = markers.exec(value)) {
    const token = marker[0];
    if (token.length === 2) {
      ordered.push(token);
      escapes.push(token);
      continue;
    }
    const start = marker.index;
    const end = token === '[' ? interpolationEnd(value, start) : value.indexOf('}', start + 1);
    if (end === -1) {
      malformed.push(value.slice(start));
      break;
    }
    const complete = value.slice(start, end + 1);
    (token === '[' ? interpolation : ordered).push(complete);
    markers.lastIndex = end + 1;
  }
  return { interpolation, ordered, escapes, malformed };
}

export function validate(source, target) {
  const before = textStructure(source);
  const after = textStructure(target);
  const errors = [];
  if (JSON.stringify(before.interpolation.sort()) !== JSON.stringify(after.interpolation.sort())) {
    errors.push('Ren’Py interpolation changed');
  }
  if (JSON.stringify(before.ordered) !== JSON.stringify(after.ordered)) {
    errors.push('Ren’Py text tag or escape sequence changed');
  }
  if (after.malformed.some(token => !before.malformed.includes(token))) {
    errors.push('Malformed Ren’Py tag or interpolation introduced');
  }
  return errors;
}

export function read(relative, bytes) {
  if (!accepts(relative)) throw new Error(`Invalid Ren’Py locale path: ${relative}`);
  let source;
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    throw new Error(`${relative}: invalid UTF-8`, { cause: error });
  }
  const rows = [];
  const spans = new Map();
  const nativeKeys = new Set();
  function addNativeKey(key, line) {
    if (nativeKeys.has(key)) unsupported(line, `duplicate Ren’Py ${key.startsWith('dialogue:') ? 'dialogue ID' : 'old string'}`);
    nativeKeys.add(key);
  }
  function addRow(metadata, en, current, line, mode) {
    if (!en.isWellFormed() || !current.value.isWellFormed()) unsupported(line, 'invalid Unicode scalar in Ren’Py string');
    const { interpolation, escapes } = textStructure(en);
    const tokens = [...new Set([...escapes, ...interpolation])];
    rows.push({ ...metadata, en, current: current.value, order: line.number, ...(tokens.length ? { tokens } : {}) });
    spans.set(metadata.key, {
      start: line.start + current.start + 1,
      end: line.start + current.end - 1,
      quote: current.quoted[0],
      value: current.value,
      source: en,
      mode,
    });
  }
  function readBlock(block) {
    if (!block) return;
    const { id, where, lines, comments } = block;
    if (!lines.length) unsupported(block, 'empty Ren’Py translation block');
    if (id === 'strings') {
      for (let i = 0; i < lines.length; i += 2) {
        const old = parsePairLine(lines[i], 'old');
        const next = lines[i + 1];
        if (!next) unsupported(lines[i], 'old string is missing its new string');
        const current = parsePairLine(next, 'new');
        const key = 'string:' + createHash('sha256').update(old.value).digest('hex');
        addNativeKey(key, lines[i]);
        addRow({ key, kind: 'text' }, old.value, current, next, 'string');
      }
      return;
    }
    addNativeKey('dialogue:' + id, block);
    if (comments.length !== lines.length) {
      throw new Error(`${where}: Ren’Py dialogue ${id} needs one source comment per statement`);
    }
    const scene = /^(.+)_[0-9a-f]{8}(?:_\d+)?$/u.exec(id)?.[1];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const previous = parseSay(comments[i]);
      const current = parseSay(line);
      if (previous.command !== current.command || previous.prefix !== current.prefix || previous.suffix !== current.suffix) {
        unsupported(line, 'Ren’Py dialogue statement differs from its source outside the text');
      }
      if (current.command) continue;
      const key = `say:${id}:${i}`;
      addRow({ key, kind: 'dlg', speaker: previous.speaker, scene }, previous.value, current, line, 'say');
    }
  }

  // shortcut: handle generated flat translation blocks, use native Ren’Py for custom locale scripts.
  let block;
  let number = 0;
  for (const match of source.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/gu)) {
    number++;
    const raw = match[0].replace(/[\r\n]+$/u, '');
    const bom = match.index === 0 && raw[0] === '\ufeff' ? 1 : 0;
    const indent = /^[ \t]*/u.exec(raw.slice(bom))[0];
    const offset = bom + indent.length;
    const code = raw.slice(offset).trimEnd();
    const line = { code, number, start: match.index + offset, where: `${relative}:${number}` };
    if (raw.includes('\0')) unsupported(line, 'unexpected NUL in Ren’Py template');
    if (!code) continue;
    if (code.startsWith('#')) {
      if (indent && block && block.id !== 'strings' && /^#[ \t]+\S/u.test(code)) {
        const original = code.slice(1).trimStart();
        block.comments.push({ ...line, code: original });
      }
      continue;
    }
    if (!indent) {
      readBlock(block);
      const heading = header.exec(code);
      if (!heading || heading[1] !== 'vi' || ['python', 'style'].includes(heading[2])) {
        unsupported(line, 'expected a generated translate vi dialogue or strings block');
      }
      block = { ...line, id: heading[2], lines: [], comments: [] };
    } else {
      if (!block || (block.indent && block.indent !== indent)) {
        unsupported(line, 'unexpected indentation in Ren’Py translation template');
      }
      block.indent = indent;
      block.lines.push(line);
    }
  }
  readBlock(block);

  return {
    rows,
    nativeKeys: [...nativeKeys],
    render(edits) {
      for (const [key, value] of edits) {
        if (!spans.has(key)) throw new Error(`${relative}: unknown Ren’Py translation slot ${key}`);
        if (typeof value !== 'string' || !value.isWellFormed()) {
          throw new Error(`${relative}: invalid Ren’Py translation for ${key}`);
        }
      }
      const pieces = [];
      let cursor = 0;
      for (const [key, span] of spans) {
        const value = edits.get(key);
        if (value === undefined || value === span.value) continue;
        const errors = validate(span.source, value);
        if (errors.length) throw new Error(relative + ': ' + key + ': ' + errors.join(', '));
        pieces.push(source.slice(cursor, span.start), encodeString(value, span.mode, span.quote));
        cursor = span.end;
      }
      if (!pieces.length) return Buffer.from(bytes);
      pieces.push(source.slice(cursor));
      return Buffer.from(pieces.join(''), 'utf8');
    },
  };
}
