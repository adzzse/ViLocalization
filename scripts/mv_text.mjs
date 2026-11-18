import assert from 'node:assert/strict';
import { decode, jsonDocument as readJsonDocument, parseDocument } from './json-document.mjs';

export { decode };

export function jsonDocument(bytes, plugin = false) {
  if (!plugin) return readJsonDocument(bytes);
  const text = decode(bytes);
  const assignment = text.match(/^([\s\S]*?\bvar\s+\$plugins\s*=\s*)(\[[\s\S]*\])(\s*;?\s*)$/);
  if (!assignment) throw new Error('Expected plugins.js with a JSON array assigned to var $plugins.');
  return parseDocument(text, assignment[2], assignment[1].length);
}

export function renderDocument(doc, changes) {
  const edits = [...changes].map(([key, value]) => {
    const slot = doc.slots.get(key);
    if (!slot) throw new Error('Unknown source slot: ' + key);
    return { ...slot, replacement: slot.quoted ? JSON.stringify(value) : value };
  }).filter(edit => edit.replacement !== doc.text.slice(edit.start, edit.end)).sort((a, b) => a.start - b.start);
  const parts = [];
  const kept = [];
  let end = 0;
  let length = 0;
  for (const edit of edits) {
    assert.ok(edit.start >= end, 'Overlapping source edits');
    const source = doc.text.slice(end, edit.start);
    parts.push(source);
    kept.push([length, length + source.length, end, edit.start]);
    length += source.length;
    parts.push(edit.replacement);
    length += edit.replacement.length;
    end = edit.end;
  }
  const tail = doc.text.slice(end);
  parts.push(tail);
  kept.push([length, length + tail.length, end, doc.text.length]);
  const output = parts.join('');
  for (const [outStart, outEnd, srcStart, srcEnd] of kept) {
    assert.equal(output.slice(outStart, outEnd), doc.text.slice(srcStart, srcEnd), 'Bytes outside selected strings changed');
  }
  return Buffer.from(output, 'utf8');
}

function controls(text) {
  const tokens = [];
  const errors = [];
  const braces = [];
  const numeric = new Set(['C', 'I', 'V', 'N', 'P', 'FS', 'PX', 'PY', 'OC', 'OW', 'W', 'AN', 'AC', 'AP', 'PN', 'PC', 'PP']);
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\\') continue;
    // MV/Yanfly expand these fixed prefixes before the general escape parser.
    const match = text.slice(i + 1).match(/^(?:G|FB|FI|FR)/i) || text.slice(i + 1).match(/^[\$\.\|\^!><{}\\]|^[A-Za-z]+[1-5]?(?=<)|^[A-Za-z]+/);
    if (!match) { errors.push('invalid escape at ' + i); continue; }
    const name = match[0].toUpperCase();
    if (match[0] === '{' || match[0] === '}') braces.push(i, i + 1);
    let token = '\\' + name;
    i += match[0].length;
    const tail = text.slice(i + 1);
    if (tail[0] === '[' || tail[0] === '<') {
      const arg = tail.match(tail[0] === '[' ? /^\[[^\]\r\n\\]*\]/ : /^<[^>\r\n]*>/);
      if (!arg || (numeric.has(name) && (tail[0] === '[' ? !/^\[\d+\]$/.test(arg[0]) : name !== 'N'))) {
        errors.push('malformed ' + name + ' argument at ' + (i + 1));
      } else {
        token += arg[0];
        i += arg[0].length;
      }
    } else if (numeric.has(name)) errors.push('missing ' + name + ' argument at ' + (i + 1));
    tokens.push(token);
  }
  tokens.push(...(text.match(/%\d+|<\/?(?:br|line break|wordwrap|wrap|center|left|right)>/gi) || []).map(t => t.toUpperCase()));
  return { tokens, errors, braces };
}

export function mvBraceText(text) {
  if (!text.includes('\\{') && !text.includes('\\}')) return text;
  const braces = controls(text).braces;
  if (!braces.length) return text;
  const chars = text.split('');
  for (const index of braces) chars[index] = ' ';
  return chars.join('');
}

export function validateMv(source, target) {
  const before = controls(source);
  const after = controls(target);
  const style = token => /^\\(?:C|FS|OC|OW)\[|^\\[{}]$/.test(token);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const errors = source === target ? [] : [...after.errors];
  const warnings = source === target && after.errors.length ? ['source already contains malformed controls'] : [];
  if (!same(before.tokens.filter(t => !style(t)), after.tokens.filter(t => !style(t)))) errors.push('MV control sequence/arguments changed');
  if (!same(before.tokens.filter(style), after.tokens.filter(style))) warnings.push('MV color/font controls changed; review presentation');
  if (target.includes('\0')) errors.push('NUL is not allowed');
  return { errors, warnings };
}
