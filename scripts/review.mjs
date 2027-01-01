import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { audit, effectiveGlossary, renpyContext, table } from './language-review.mjs';
import { fail, json, readJson, readRows, write } from './project-files.mjs';
import { writeHandoff } from './handoff.mjs';
import { reviewPlan } from './spec.mjs';

export const reviewCommands = {
  glossary: '',
  'audit-terms': '', 'audit-relationships': '', 'audit-duplicates': '', 'audit-language': '',
  concordance: '<phrase>', 'review-context': '<renpy-game-dir>', 'review-start': '[baseline.json]',
  'review-record': '<decisions.jsonl>', 'review-status': '', 'review-diff': '[baseline.json]',
  'quality-report': '', 'review-findings': '', 'review-handoff': '<new-directory>',
};
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const statuses = ['reviewed', 'edited', 'flagged', 'verified', 'accepted'];
const references = ['STYLE_GUIDE.md', 'character_bible.md', 'relationships.md', 'glossary.tsv',
  'relationships.tsv', 'ENGINE.md', 'followups.md', 'research_story.md', 'qa.json'];
const lines = items => items.map(item => JSON.stringify(item) + '\n').join('');
const count = () => Object.fromEntries(['unreviewed', ...statuses].map(k => [k, 0]));

function progress(rows, decisions, hashes) {
  const counts = count();
  const groups = new Map();
  const states = new Map();
  let stale = 0;
  let next;
  for (const row of rows) {
    const { id, batch, file, scene } = row;
    const last = decisions.get(id);
    const valid = last && last.hash === hashes.get(id);
    const status = valid ? last.status : 'unreviewed';
    if (last && !valid) stale++;
    const key = JSON.stringify([batch, file, scene]);
    if (!groups.has(key)) groups.set(key, { batch, file, scene, ...count() });
    groups.get(key)[status]++;
    counts[status]++;
    states.set(id, status);
    if (!next && ['unreviewed', 'flagged'].includes(status)) next = { id, batch, file, scene };
  }
  return { total: rows.length, counts, stale, next: next ?? null, groups: [...groups.values()], states };
}

function compare(rows, baseline, issues, previous, states, history, terms) {
  const changed = [], unchanged = [], related = new Set();
  const touched = new Set();
  const sources = new Set();
  for (const row of rows) {
    if (baseline[row.id] === row.vi) unchanged.push(row.id);
    else {
      changed.push({ id: row.id, before: baseline[row.id], after: row.vi });
      touched.add(row.id);
      sources.add(row.en);
    }
  }
  const key = item => JSON.stringify([item.id, item.rule, item.detail?.source ?? item.detail?.condition]);
  const old = new Set(previous.map(key));
  const current = new Set(issues.map(key));
  const fixed = [], unresolved = [], exceptions = [], regression = [];
  for (const item of previous) {
    const status = states.get(item.id);
    if (status === 'accepted') exceptions.push(item);
    else if (!current.has(key(item)) && status === 'verified') fixed.push(item);
    else unresolved.push(item);
  }
  for (const item of issues) {
    if (old.has(key(item))) continue;
    if (states.get(item.id) === 'accepted') exceptions.push(item);
    else regression.push(item);
  }
  for (const entry of history.values()) {
    const status = states.get(entry.id);
    if (status === 'verified') fixed.push(entry);
    else if (status === 'accepted') exceptions.push(entry);
    else unresolved.push(entry);
  }
  const changedSources = [...sources].map(en => en.toLowerCase());
  const relevant = terms.filter(t => t.match !== 'label').flatMap(t => {
    const names = [t.source, ...(t.aliases || '').split('|')].map(s => s.trim().toLowerCase()).filter(Boolean);
    return names.some(s => changedSources.some(en => en.includes(s))) ? names : [];
  });
  for (const [i, row] of rows.entries()) {
    if (touched.has(row.id)) continue;
    if (sources.has(row.en) || relevant.some(term => row.en.toLowerCase().includes(term)) ||
        rows.slice(Math.max(0, i - 3), i + 4).some(r =>
      touched.has(r.id) && r.file === row.file && r.scene === row.scene)) related.add(row.id);
  }
  return { changed, unchanged, fixed, unresolved, regression, related: [...related], exceptions };
}

function csv(groups) {
  const keys = ['batch', 'file', 'scene', ...Object.keys(count())];
  const quote = v => '"' + String(v ?? '').replace(/^[=+@\-\t\r]/u, "'$&").replaceAll('"', '""') + '"';
  return '\uFEFF' + keys.join(',') + '\r\n' + groups.map(g => keys.map(k => quote(g[k])).join(',')).join('\r\n') + '\r\n';
}

export function review(work, result, command, arg, inheritVi = false) {
  const { corpus, manifest, translations, errors, warnings, total, translated } = result;
  const dir = path.join(work, 'review');
  const ledgerFile = path.join(dir, 'ledger.json');
  const file = name => path.join(work, name);
  const corpusHash = digest(corpus);
  if (command === 'review-context') {
    const context = renpyContext(corpus, arg);
    const matched = Object.keys(context).length;
    if (!matched) fail('No unique Ren’Py matches. Check the game directory.');
    write(file('review-context.json'), json({ corpusHash, context }), { replace: false });
    return { matched, unmatched: corpus.length - matched };
  }
  const data = fs.existsSync(file('review-context.json')) ? readJson(file('review-context.json')) : { corpusHash, context: {} };
  if (data.corpusHash !== corpusHash) fail('Stale review-context.json. Refresh it for this corpus.');
  const batches = new Map(manifest.flatMap(batch => batch.ids.map(id => [id, batch.name])));
  const rows = corpus.filter(r => batches.has(r.id)).map(r => {
    const hint = Object.hasOwn(data.context, r.id) ? data.context[r.id] : {};
    return { ...r, ...hint, id: r.id, en: r.en, vi: translations[r.id], batch: batches.get(r.id) };
  });
  const byId = new Map(rows.map(row => [row.id, row]));
  if (command === 'concordance') {
    if (!arg.trim()) fail('Enter a phrase.');
    return rows.filter(row => [row.en, row.vi, row.speaker, row.key, row.scene, row.id].some(s =>
      String(s ?? '').toLowerCase().includes(arg.toLowerCase())));
  }
  const terms = effectiveGlossary(work, corpus);
  if (command === 'glossary') return terms;
  const rules = table(work, 'relationships.tsv', ['speaker']);
  const checked = new Set();
  const run = (input, only) => audit(input, terms, rules, only, checked);
  if (command.startsWith('audit-')) return run(rows, command.slice(6)).map(item => ({ ...item, row: byId.get(item.id) }));
  const policy = digest([terms, rules, ...['STYLE_GUIDE.md', 'relationships.md', 'character_bible.md'].map(name =>
    fs.existsSync(file(name)) ? fs.readFileSync(file(name), 'utf8') : '')]);
  const plan = reviewPlan(work, corpus);
  const inputs = [rows, policy, readJson(file('qa.json')), inheritVi, translated];
  if (plan) inputs.push(fs.readFileSync(file('SPEC.md'), 'utf8'));
  const snapshot = digest(inputs);
  const hashes = new Map(rows.map((row, i) => {
    const neighbors = row.scene ? rows.slice(Math.max(0, i - 3), i + 4)
      .filter(r => r.file === row.file && r.scene === row.scene).map(r => r.vi) : [];
    return [row.id, digest([row, policy, neighbors])];
  }));
  const baselineFile = path.join(dir, 'baseline.json');
  function validate(base) {
    if (!base || Array.isArray(base) || Object.keys(base).length !== corpus.length ||
        corpus.some(r => !Object.hasOwn(base, r.id) || typeof base[r.id] !== 'string')) fail('Baseline IDs must match corpus.');
    return base;
  }
  if (command === 'review-start') {
    if (translated !== total) fail('Finish translations before starting review.');
    const baseline = arg ? validate(readJson(arg)) : translations;
    const ledger = { corpusHash, baselineHash: digest(baseline), inheritVi, entries: [] };
    fs.mkdirSync(dir);
    write(baselineFile, json(baseline), { replace: false });
    write(ledgerFile, json(ledger), { replace: false });
    return { total, snapshot, baselineHash: ledger.baselineHash };
  }
  const started = fs.existsSync(ledgerFile);
  const ledger = started ? readJson(ledgerFile) : { entries: [] };
  if (started && ledger.inheritVi !== inheritVi) fail('Match the --inherit-vi setting used at review-start.');
  if (started && ledger.corpusHash !== corpusHash) fail('Review corpus changed. Archive the review and start again.');
  const base = started ? validate(readJson(baselineFile)) : null;
  if (started && digest(base) !== ledger.baselineHash) fail('Review baseline changed.');
  if (!started && ['review-record', 'review-handoff'].includes(command)) fail('Run review-start first.');
  if (command === 'review-record') {
    const seen = new Set();
    const entries = readRows(arg);
    if (!entries.length) fail('No decisions supplied.');
    for (const input of entries) {
      const { id, vi, status, reason, layer } = input;
      const key = layer ? 'layer:' + layer : 'id:' + id;
      if (seen.has(key)) fail('Duplicate decision: ' + key);
      seen.add(key);
      const at = new Date().toISOString();
      if ((layer || ['flagged', 'accepted'].includes(status)) && (typeof reason !== 'string' || !reason.trim())) fail('Supply a reason.');
      if (layer) {
        if (!['package', 'runtime', 'semantic', 'editorial', ...(plan?.required ?? [])].includes(layer) || input.snapshot !== snapshot ||
            !['PASS', 'FAILED', 'NEEDS_REVIEW'].includes(status)) fail('Invalid layer or stale snapshot.');
        ledger.entries.push({ layer, snapshot, status, reason, at });
      } else {
        const row = byId.get(id);
        if (!row || !statuses.includes(status) || vi !== row.vi || translated !== total) fail('Invalid or stale review: ' + id);
        ledger.entries.push({ id, status, reason, at, hash: hashes.get(id) });
      }
    }
    write(ledgerFile, json(ledger));
    return { recorded: entries.length, snapshot };
  }
  const decisions = new Map(ledger.entries.filter(e => e.id).map(e => [e.id, e]));
  const flags = new Map(ledger.entries.filter(e => e.status === 'flagged').map(e => [e.id, e]));
  const { states, ...status } = progress(rows, decisions, hashes);
  if (command === 'review-status') return { started, snapshot, inheritVi, ...status };
  const issues = run(rows);
  if (command === 'review-diff') {
    const baseline = arg ? validate(readJson(arg)) : base;
    if (!baseline) fail('Supply baseline.json or run review-start.');
    return compare(rows, baseline, issues, run(rows.map(r => ({ ...r, vi: baseline[r.id] }))), states, flags, terms);
  }
  const open = issues.filter(i => !['accepted', 'verified'].includes(states.get(i.id)));
  for (const item of flags.values()) {
    if (!['accepted', 'verified'].includes(states.get(item.id))) open.push({ ...item, layer: 'manual' });
  }
  if (command === 'review-findings') return open.map(item => ({ ...item, row: byId.get(item.id) }));
  const layerStatus = (layer, configured) => !configured ? 'NOT_RUN' :
    open.some(i => i.layer === layer) ? 'NEEDS_REVIEW' : 'PASS';
  const evidence = Object.fromEntries(ledger.entries.filter(e => e.layer && e.snapshot === snapshot).map(e => [e.layer, e]));
  const complete = started && (plan?.level === 'basic' || !status.next) && translated === total && !open.some(i => i.layer === 'manual');
  const manual = layer => evidence[layer]?.status ?? (started ? 'NEEDS_REVIEW' : 'NOT_RUN');
  const layers = {
    coverage: translated === total ? 'PASS' : 'FAILED',
    technical: errors.length ? 'FAILED' : warnings.length ? 'NEEDS_REVIEW' : 'PASS',
    terminology: layerStatus('terms', checked.has('terms')),
    relationships: layerStatus('relationships', checked.has('relationships')),
    semantic: manual('semantic'), editorial: manual('editorial'),
    package: evidence.package?.status ?? 'NOT_RUN', runtime: evidence.runtime?.status ?? 'NOT_RUN',
  };
  for (const name of ['semantic', 'editorial']) {
    if (layers[name] === 'PASS' && (!complete || open.some(i => ['language', 'duplicates'].includes(i.layer)))) layers[name] = 'NEEDS_REVIEW';
  }
  const byLayer = Object.fromEntries(Object.entries(Object.groupBy(open, i => i.layer)).map(([k, v]) => [k, v.length]));
  const quality = { snapshot, inheritVi, layers, evidence, total, translated, errors: errors.length, warnings: warnings.length,
    firstErrors: errors.slice(0, 10), firstWarnings: warnings.slice(0, 10),
    counts: status.counts, stale: status.stale, next: status.next, automated: issues.length, open: open.length, byLayer };
  if (plan) {
    const pending = plan.required.filter(key => evidence[key]?.status !== 'PASS');
    const failed = plan.required.some(key => evidence[key]?.status === 'FAILED');
    const done = plan.approved && complete && !pending.length && !open.length &&
      layers.semantic === 'PASS' && layers.editorial === 'PASS';
    quality.reviewPlan = { ...plan, pending, status: failed ? 'FAILED' : done ? 'PASS' : 'NEEDS_REVIEW' };
  }
  if (command === 'quality-report') return quality;
  if (translated !== total) fail('Restore missing translations before review handoff.');
  const files = new Map();
  for (const name of [...references, 'review-context.json']) {
    if (fs.existsSync(file(name))) files.set(name, fs.readFileSync(file(name)));
  }
  files.set('baseline.json', json(base));
  files.set('ledger.json', json(ledger));
  files.set('progress.csv', csv(status.groups));
  files.set('quality.json', json(quality));
  files.set('findings.jsonl', lines(open));
  files.set('decisions.jsonl', lines(ledger.entries));
  files.set('RESUME.md', [
    '# Review handoff', '', 'Snapshot ' + snapshot, 'Baseline SHA-256 (JSON) ' + ledger.baselineHash,
    'Next unresolved occurrence: ' + JSON.stringify(status.next), '',
    'Use the matching project and verify review-status and quality-report against this snapshot. Check the ledger, findings and pending evidence.',
    'Read SPEC.md for approved scope. This export grants no playtest, installation or publishing permission.',
    inheritVi ? 'Append --inherit-vi to review commands. Use the inherited translation QA and writer in ENGINE.md.' :
      'Run node scripts/workflow.mjs --json check <project>, then build <project> or finalize <project> and the ENGINE.md writer.',
  ].join('\n'));
  return writeHandoff(work, path.resolve(arg), corpus, manifest, new Map(rows.map(r => [r.id, r.vi])), files);
}
