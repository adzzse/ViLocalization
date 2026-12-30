import { fail } from './project-files.mjs';

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const matches = (text, regex) => text.match(regex) || [];
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const defaultBracePattern = String.raw`\$?\{[^{}\r\n]+\}`;
const printfRegex = /%%|%(?:[1-9][0-9]*\$)?[-+ #0]*(?:[0-9]+|\*)?(?:\.[0-9*]+)?[sdifuxXoegGc]/g;
const compiledQaCache = new WeakMap();

function compilePattern(pattern, label) {
  if (typeof pattern !== 'string' || !pattern) fail(`qa.json ${label} must contain non-empty strings.`);
  try { return new RegExp(pattern, 'g'); }
  catch (error) { fail(`qa.json invalid ${label} regex ${JSON.stringify(pattern)}: ${error.message}`); }
}

export function compileQaConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) fail('qa.json must be a JSON object.');
  const cached = compiledQaCache.get(config);
  if (cached) return cached;
  for (const field of ['tag_names', 'protected_patterns', 'ordered_patterns']) {
    if (!Array.isArray(config[field]) || config[field].some(item => typeof item !== 'string')) {
      fail(`qa.json ${field} must be an array of strings.`);
    }
  }
  if (config.preserve_newlines !== undefined && typeof config.preserve_newlines !== 'boolean') {
    fail('qa.json preserve_newlines must be a boolean.');
  }
  const tags = config.tag_names.length
    ? new RegExp('<\\/?(?:' + config.tag_names.map(escapeRegex).join('|') + ')(?:[\\s=][^>]*)?\\/?>', 'gi')
    : null;
  const protectedRules = config.protected_patterns.map(pattern => ({
    pattern,
    regex: compilePattern(pattern, 'protected_patterns'),
  }));
  const orderedRules = config.ordered_patterns.map(pattern => ({
    pattern,
    regex: compilePattern(pattern, 'ordered_patterns'),
    atStart: new RegExp('^(?:' + pattern + ')'),
  }));
  const compiled = { tags, protectedRules, orderedRules, preserveNewlines: Boolean(config.preserve_newlines) };
  compiledQaCache.set(config, compiled);
  return compiled;
}

export function validateTranslation(source, target, config, options = {}) {
  const compiled = compileQaConfig(config);
  const errors = [];
  if (!target.trim() && source.trim()) errors.push('empty translation');
  if (compiled.tags && !equal(matches(source, compiled.tags), matches(target, compiled.tags))) {
    errors.push('tag sequence/attributes changed');
  }
  if (options.printf !== false) {
    const sourceArgs = matches(source, printfRegex);
    const targetArgs = matches(target, printfRegex);
    if (!equal([...sourceArgs].sort(), [...targetArgs].sort())) errors.push('printf tokens changed');
    const unnumbered = args => args.filter(token => token !== '%%' && !/^%[1-9][0-9]*\$/.test(token));
    if (!equal(unnumbered(sourceArgs), unnumbered(targetArgs))) errors.push('unnumbered printf argument order changed');
  }
  for (const { pattern, regex } of compiled.protectedRules) {
    const masked = options.braceTexts && pattern === defaultBracePattern;
    if (!equal(matches(masked ? options.braceTexts.source : source, regex).sort(),
               matches(masked ? options.braceTexts.target : target, regex).sort())) errors.push('protected token changed: ' + pattern);
  }
  for (const { pattern, regex, atStart } of compiled.orderedRules) {
    if (!equal(matches(source, regex), matches(target, regex))) errors.push('ordered token changed: ' + pattern);
    if (atStart.test(source) && !atStart.test(target)) errors.push('leading control/timing mark moved');
  }
  if (compiled.preserveNewlines && !equal(matches(source, /\r?\n/g), matches(target, /\r?\n/g))) errors.push('newlines changed');
  return errors;
}

export function normalizationWarning(value) {
  if (value !== value.normalize('NFC')) return 'translation is not Unicode NFC normalized';
}

export function validateLiteralTokens(row, value) {
  const errors = [];
  for (const token of row.tokens || []) {
    const regex = new RegExp(escapeRegex(token), 'g');
    if (matches(row.en, regex).length !== matches(value, regex).length) errors.push('literal token changed: ' + token);
  }
  return errors;
}
