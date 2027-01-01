import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeUtf8, fail, readJson } from './project-files.mjs';

const fold = value => value.normalize('NFC').toLowerCase();
const list = value => (value ?? '').split('|').map(x => x.trim()).filter(Boolean);
function phrase(value, exactCase = false) {
  const escaped = value.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const unsegmented = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(value);
  return new RegExp(unsegmented ? escaped : '(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])', exactCase ? 'u' : 'iu');
}

export function table(work, name, required) {
  const file = path.join(work, name);
  if (!fs.existsSync(file)) return [];
  const [head, ...lines] = decodeUtf8(fs.readFileSync(file)).split(/\r?\n/);
  const keys = head.split('\t');
  if (new Set(keys).size !== keys.length || !required.every(k => keys.includes(k))) fail('Invalid columns in ' + name);
  return lines.flatMap((line, i) => {
    if (!line.trim()) return [];
    const values = line.split('\t');
    const row = Object.fromEntries(keys.map((k, j) => [k, values[j]?.trim() ?? '']));
    if (values.length > keys.length || !required.every(k => row[k])) fail(name + ':' + (i + 2) + ': invalid entry');
    return [row];
  });
}

const labelKey = value => fold(value.trim()).replace(/\s+/gu, ' ');
const sharedRoot = fileURLToPath(new URL('../glossaries/', import.meta.url));

export function effectiveGlossary(work, corpus) {
  const { adapter } = readJson(path.join(work, 'project.json'));
  const sources = ['ui', 'gameplay'];
  if (['renpy', 'renpy-game'].includes(adapter) || corpus.some(r => /\.rpyc?$/iu.test(r.file))) sources.push('renpy');
  const labels = new Map();
  const phrases = [];
  for (const origin of [...sources, 'project']) {
    const local = origin === 'project';
    const entries = table(local ? work : sharedRoot, local ? 'glossary.tsv' : origin + '.tsv', ['source', 'vi']);
    for (const entry of entries) {
      if (entry.match && !['label', 'phrase'].includes(entry.match)) fail('Invalid match: ' + entry.source);
      const variants = [entry.source, ...list(entry.aliases)];
      const isLabel = !local || ['ui', 'menu', 'settings', 'action'].includes(entry.category) ||
        variants.some(v => labels.has(labelKey(v)));
      const match = entry.match || (isLabel ? 'label' : 'phrase');
      const term = { ...entry, match, origin };
      if (match === 'phrase') phrases.push(term);
      for (const variant of variants) {
        const key = labelKey(variant);
        if (match === 'phrase') labels.delete(key);
        else labels.set(key, { ...term, source: variant, aliases: '' });
      }
    }
  }
  return [...phrases, ...labels.values()];
}

// Static hints only. Never evaluate game expressions or guess between repeated lines.
export function branchContext(rows, lines) {
  const quotes = new Map();
  const stack = [];
  let label = '';
  let previous;
  const conditions = new Map();
  for (const [index, line] of lines.entries()) {
    const code = line.trim();
    if (!code || code.startsWith('#')) continue;
    const depth = line.length - line.trimStart().length;
    while (stack.length && stack.at(-1).depth >= depth) stack.pop();
    const name = /^label\s+([\w.]+)/u.exec(code);
    if (name) {
      label = name[1];
      previous = undefined;
      conditions.clear();
      continue;
    }
    const block = /^(if|elif|else|menu)\b.*:\s*(?:#.*)?$/u.exec(code);
    if (block) {
      const kind = block[1];
      if (kind === 'if' || kind === 'menu') conditions.set(depth, code);
      const root = conditions.get(depth) ?? '';
      stack.push({ depth, text: code, root });
      if (previous && !previous.branch) previous.shared = root;
      continue;
    }
    const match = /^(?:(\w+)\s+)?("(?:\\.|[^"\\])*")\s*(:)?\s*(?:#.*)?$/u.exec(code);
    if (!match || /^(scene|show|play|voice|image|jump|call|return)$/u.test(match[1])) continue;
    let en;
    try { en = JSON.parse(match[2]); } catch { continue; }
    const branch = stack.map(s => s.text).join(' / ');
    const entry = { line: index + 1, label, branch, guard: stack.at(-1)?.root, speaker: match[1] ?? '' };
    if (!branch && previous?.branch) entry.shared = previous.guard || previous.branch;
    if (!quotes.has(en)) quotes.set(en, []);
    quotes.get(en).push(entry);
    previous = entry;
    if (match[3]) stack.push({ depth, text: code, root: stack.at(-1)?.root });
  }
  const context = new Map();
  for (const row of rows) {
    const candidates = (quotes.get(row.en) ?? []).filter(q => q.speaker === (row.speaker ?? ''));
    const exact = candidates.filter(q => q.label === row.scene);
    const hits = exact.length ? exact : candidates;
    if (hits.length === 1) context.set(row.id, hits[0]);
  }
  return Object.fromEntries(context);
}

function group(rows, key) {
  const result = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!value) continue;
    if (!result.has(value)) result.set(value, []);
    result.get(value).push(row);
  }
  return result;
}

export function renpyContext(rows, root) {
  const matches = new Map();
  const base = fs.realpathSync(root);
  for (const [file, entries] of group(rows, r => r.file).entries()) {
    if (!file.endsWith('.rpy')) continue;
    const relative = file.replace(/\\/gu, '/').replace(/^(?:game\/)?tl\/[^/]+\//u, '');
    const target = path.resolve(base, relative);
    const inside = p => p.startsWith(base + path.sep);
    if (!inside(target)) fail('Unsafe script path: ' + file);
    if (!fs.existsSync(target)) continue;
    if (!inside(fs.realpathSync(target))) fail('Script outside game directory: ' + file);
    const lines = decodeUtf8(fs.readFileSync(target)).split(/\r?\n/);
    for (const [id, item] of Object.entries(branchContext(entries, lines))) matches.set(id, { ...item, script: relative });
  }
  return Object.fromEntries(matches);
}

const normal = s => fold(s).replace(/[\p{P}\s]+/gu, ' ').trim();

function duplicateChecks(rows, add) {
  const seen = new Map();
  const near = new Map();
  for (const row of rows) {
    const words = normal(row.en).split(' ');
    if (words.length < 5 || words.length > 24) continue;
    for (let i = 0; i < words.length; i++) {
      const key = words.with(i, '*').join(' ');
      const first = seen.get(key);
      if (!first) seen.set(key, row);
      else if (normal(first.en) !== normal(row.en) && first.vi !== row.vi) {
        near.set(first.id, row.id);
        near.set(row.id, first.id);
      }
    }
  }
  for (const row of rows) if (near.has(row.id)) add(row, 'duplicates', 'near-source', near.get(row.id));
  for (const [rule, key, compare] of [
    ['source-variants', r => r.en, r => r.vi],
    ['near-source', r => normal(r.en), r => r.en],
    ['target-reuse', r => normal(r.vi), r => normal(r.en)],
  ]) {
    for (const set of group(rows, key).values()) {
      if (set.length < 2 || new Set(set.map(compare)).size < 2) continue;
      if (rule === 'near-source' && new Set(set.map(r => r.vi)).size < 2) continue;
      const other = set.find(r => compare(r) !== compare(set[0]));
      for (const r of set) add(r, 'duplicates', rule, compare(r) === compare(set[0]) ? other.id : set[0].id);
    }
  }
}

export function audit(rows, terms, relationships, only, checked = new Set()) {
  const issues = [];
  const add = (row, layer, rule, detail) => issues.push({ id: row.id, layer, rule, detail });
  if (!only || only === 'duplicates') duplicateChecks(rows, add);
  if (!only || only === 'terms') {
    const labels = group(rows, row => row.ui === true || (row.kind === 'text' && row.ui !== false && !row.speaker)
      ? labelKey(row.en) : null);
    for (const term of terms) {
      const label = term.match === 'label';
      const variants = [term.source, ...list(term.aliases)];
      const sources = variants.map(s => phrase(s));
      const exact = variants.map(s => phrase(s, true));
      const target = phrase(term.vi, term.policy === 'keep');
      const forbidden = list(term.forbidden).map(s => phrase(s));
      if (term.policy && !['keep', 'translate', 'context'].includes(term.policy)) fail('Invalid policy: ' + term.source);
      for (const row of label ? labels.get(labelKey(term.source)) ?? [] : rows) {
        const source = row.en.normalize('NFC');
        if (!label && !sources.some(re => re.test(source))) continue;
        checked.add('terms');
        const vi = row.vi.normalize('NFC');
        const bad = forbidden.some(re => re.test(vi));
        const missing = label ? labelKey(vi) !== labelKey(term.vi) || (term.policy === 'keep' && !target.test(vi)) : !target.test(vi);
        if (!bad && !missing) continue;
        const contextual = term.policy === 'context' || (!label && !exact.some(re => re.test(source)));
        const rule = contextual ? 'case-context' : bad ? 'forbidden' : 'term';
        add(row, 'terms', rule, { source: term.source, expected: term.vi, context: term.context || term.note, origin: term.origin,
          priority: !contextual && term.locked === 'yes' ? 'high' : 'review' });
      }
    }
  }
  if (!only || only === 'relationships') {
    for (const rule of relationships) {
      const forbidden = list(rule.forbidden).map(s => phrase(s));
      const allowed = [rule.self, rule.address].map(s => list(s).map(word => phrase(word)));
      if (!forbidden.length && !allowed.some(set => set.length)) fail('Missing address rule for ' + rule.speaker);
      for (const row of rows) {
        if (rule.speaker !== row.speaker || (rule.listener && rule.listener !== row.listener) ||
            (rule.guard && !(row.guard || row.shared || '').includes(rule.guard)) ||
            (rule.scene && rule.scene !== row.scene)) continue;
        const branch = rule.condition;
        if (branch && !(branch === 'shared' ? row.shared : row.branch?.includes(branch))) continue;
        checked.add('relationships');
        const vi = row.vi.normalize('NFC');
        if (forbidden.some(re => re.test(vi)) || allowed.some(set => set.length && !set.some(re => re.test(vi)))) {
          add(row, 'relationships', 'address', rule);
        }
      }
    }
  }
  if (!only || only === 'language') {
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const [index, row] of rows.entries()) {
      if (/có tâm đúng chỗ|đáng thời gian|một cách có thể nói|thực hiện một quyết định/iu.test(row.vi)) {
        add(row, 'language', 'idiom', row.vi);
      }
      const next = row.nextId ? byId.get(row.nextId) : rows[index + 1];
      if (row.kind === 'choice' && next && next.kind !== 'choice' &&
          (row.nextId || (next.scene === row.scene && next.file === row.file)) &&
          normal(row.en) === normal(next.en) && row.vi !== next.vi) {
        add(row, 'language', 'choice', next.id);
      }
    }
  }
  return issues;
}
