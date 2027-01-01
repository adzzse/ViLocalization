import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { decodeUtf8, fail, json, readJson, readRows, write } from './project-files.mjs';

const template = () => decodeUtf8(fs.readFileSync(new URL('../templates/game/SPEC.md', import.meta.url))).replaceAll('\r\n', '\n');
const levels = { basic: 'Cơ bản', standard: 'Tiêu chuẩn', deep: 'Chuyên sâu' };
const titles = {
  scope: 'Phạm vi Việt hóa', locale: 'Thêm tiếng Việt vào game bằng cách nào?', style: 'Định hướng bản dịch',
  source: 'Ngôn ngữ nguồn', existing: 'Bản Việt hóa hiện có', previous: 'Bản dịch phiên bản trước',
  names: 'Tên riêng và thuật ngữ', address: 'Xưng hô và vai tùy chỉnh', honorifics: 'Kính ngữ và hậu tố',
  tone: 'Sắc thái ngôn ngữ', media: 'Ảnh và video', replace: 'Ô ngôn ngữ bị thay thế',
  ui: 'Thêm tùy chọn Tiếng Việt vào giao diện', review: 'Mức hiệu đính',
  playtest: 'Playtest trên bản sao sau khi dịch đủ phạm vi?',
  install: 'Sao lưu và cài bản Việt hóa vào game?',
};
const automatic = ['review', 'playtest', 'install'];
const required = ['scope', 'locale', 'style'];
const computed = new Set(['inventory', 'total', 'characters', 'duplicates', 'tokens', 'speakers', 'coverage',
  'risks', 'level', 'status', 'questions']);
const slots = () => [...template().matchAll(/\{\{([\w.]+)\}\}/gu)].map(m => m[1]);
const hash = value => createHash('sha256').update(value).digest('hex');
const letters = 'abcdefghijklmnopqrstuvwxyz';
const empty = () => ({ reason: '', options: ['', ''], recommend: 'a' });

export function initSpec(work, language) {
  const fields = Object.fromEntries(slots().filter(k => !computed.has(k) && !k.startsWith('pref.')).map(k => [k, '']));
  fields.source = language;
  const preferences = readJson(new URL('../translation-preferences.json', import.meta.url));
  const questions = Object.fromEntries(Object.keys(titles).filter(k => !automatic.includes(k))
    .map(k => [k, required.includes(k) ? empty() : null]));
  const data = { fields, preferences, inventory: [], risks: [], questions, reviewReason: '', playtestReason: '', installReason: '' };
  write(path.join(work, 'spec.json'), json(data), { replace: false });
}

function text(value, key) {
  if (typeof value !== 'string' || !value.trim() || /[\r\n\0]|\{\{|\[recommend\]/iu.test(value) ||
      /^(?:TBD|TODO|\.\.\.|…|<[^>]+>)$/iu.test(value.trim())) fail('Fill one line in spec.json: ' + key);
  return value.trim().replaceAll('\\', '\\\\').replaceAll('|', '\\|').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function inventory(rows, extra) {
  if (!Array.isArray(extra)) fail('inventory must be an array.');
  const active = rows.filter(r => r.en.trim());
  const counts = { dlg: 0, choice: 0, text: 0 };
  const ids = new Set();
  for (const row of active) {
    if (!row.id || ids.has(row.id) || !Object.hasOwn(counts, row.kind)) fail('Invalid corpus ID or kind: ' + row.id);
    ids.add(row.id);
    counts[row.kind]++;
  }
  const total = active.length;
  if (!total) fail('Prepare corpus.jsonl before rendering the spec.');
  const labels = { dlg: 'Hội thoại và lời dẫn', choice: 'Lựa chọn', text: 'Văn bản khác' };
  const table = Object.entries(counts).map(([k, n]) => '| ' + labels[k] + ' | ' + n + ' | Theo corpus |');
  for (const [i, row] of extra.entries()) {
    if (!Array.isArray(row) || row.length !== 3 || !(row[1] === null || (Number.isSafeInteger(row[1]) && row[1] >= 0))) {
      fail('inventory[' + i + '] expects [group, count or null, status].');
    }
    table.push('| Chi tiết · ' + text(row[0], 'inventory') + ' | ' + (row[1] ?? 'Chưa rõ') + ' | ' + text(row[2], 'inventory') + ' |');
  }
  const distinct = key => new Set(active.map(r => r[key]).filter(Boolean)).size;
  const existing = active.filter(r => r.vi?.trim()).length;
  return { inventory: table.join('\n'), total, characters: active.reduce((n, r) => n + [...r.en].length, 0),
    duplicates: total - distinct('en'), tokens: active.filter(r => r.tokens?.length || /\[[^\]]+\]|\{[^}]+\}|<[^>]+>|%\d*\w/u.test(r.en)).length,
    speakers: distinct('speaker') + ' mã người nói, ' + distinct('scene') + ' cảnh', coverage: existing + ' / ' + (total - existing) };
}

function decisions(data) {
  const { questions, preferences } = data;
  if (!Object.hasOwn(levels, preferences.review)) fail('Use basic, standard or deep for preferences.review.');
  for (const k of Object.keys(questions)) {
    if (!Object.hasOwn(titles, k) || automatic.includes(k)) fail('Unknown question: ' + k);
  }
  const values = { ...questions,
    review: { options: Object.values(levels), recommend: letters[Object.keys(levels).indexOf(preferences.review)],
      reason: data.reviewReason || 'Mức đề xuất theo sở thích dịch thuật của dự án. Xem khối lượng từng mức ở mục 5.' },
    playtest: { options: ['Có, thử trên bản sao sau khi dịch đủ phạm vi.', 'Không, chỉ kiểm tra tĩnh và gói đầu ra.'],
      recommend: 'b', reason: data.playtestReason || 'Có thể kiểm tra gói mà không mở game. Các hành vi ở mục 3.1 sẽ còn chờ xác minh.' },
    install: { options: ['Có, sao lưu và xác minh bản gốc trước khi cài gói đã kiểm tra vào game.',
      'Không, chỉ bàn giao gói và hướng dẫn cài đặt.'],
      recommend: 'a', reason: data.installReason || 'Có thể dùng bản Việt hóa ngay và khôi phục các tệp gốc khi cần.' },
  };
  return Object.entries(titles).flatMap(([key, title]) => {
    const q = values[key];
    if (q == null && !required.includes(key)) return [];
    if (!Array.isArray(q?.options) || q.options.length < 2 || q.options.length > letters.length ||
        typeof q.recommend !== 'string' || q.recommend.length !== 1 || !letters.slice(0, q.options.length).includes(q.recommend)) {
      fail('Invalid options or recommendation: ' + key);
    }
    const options = q.options.map(v => text(v, key));
    if (new Set(options).size !== options.length) fail('Duplicate options: ' + key);
    if (key === 'ui') {
      if (options.length !== 2) fail('Supply the Yes and No outcomes for the UI change.');
      options[0] = 'Có. ' + options[0];
      options[1] = 'Không. ' + options[1];
    }
    return [{ key, title, options, reason: text(q.reason, key), recommend: q.recommend }];
  });
}

function choices(input, questions) {
  const result = {};
  for (const code of input.trim().toLowerCase().split(/[\s,]+/u)) {
    const m = /^([1-9]\d*)([a-z])$/u.exec(code);
    const q = m && questions[Number(m[1]) - 1];
    if (!q || !q.options[letters.indexOf(m[2])] || result[q.key]) fail('Invalid or repeated choice: ' + code);
    result[q.key] = m[2];
  }
  if (Object.keys(result).length !== questions.length) fail('Record exactly one user choice per question.');
  return result;
}

export function specCommand(work, command, argument, corpus) {
  const file = name => path.join(work, name);
  const data = readJson(file('spec.json'));
  const source = decodeUtf8(fs.readFileSync(file('SPEC.md'))).replaceAll('\r\n', '\n');
  const rows = corpus ?? readRows(file('corpus.jsonl'));
  const values = inventory(rows, data.inventory);
  for (const key of slots()) {
    if (computed.has(key)) continue;
    values[key] = text(key.startsWith('pref.') ? data.preferences[key.slice(5)] : data.fields[key], key);
  }
  if (!Array.isArray(data.risks)) fail('risks must be an array.');
  values.risks = data.risks.map(row => {
    if (!Array.isArray(row) || row.length !== 3) fail('Each risk needs a name, severity and mitigation.');
    return '| ' + row.map(v => text(v, 'risks')).join(' | ') + ' |';
  }).join('\n') || '| Chưa ghi nhận rủi ro riêng | — | Tiếp tục xác minh ở lô thử |';
  const questions = decisions(data);
  function render(approval) {
    const answers = approval?.answers ?? {};
    const level = answers.review ? questions.find(q => q.key === 'review').options[letters.indexOf(answers.review)] :
      levels[data.preferences.review] + ' (đề xuất)';
    const status = approval ? 'Đã duyệt ngày ' + approval.date : 'Chờ duyệt';
    const blocks = questions.map((q, i) => {
      const answer = answers[q.key];
      const options = q.options.map((label, j) => '- **' + letters[j] + '.** ' + label +
        (letters[j] === q.recommend ? ' `[recommend]`' : ''));
      return ['### 6.' + (i + 1) + '. ' + q.title, '', '**Lý do đề xuất** — ' + q.reason, '', ...options, '',
        '**Lựa chọn đã duyệt** — ' + (answer ? (i + 1) + answer + ' · ' + q.options[letters.indexOf(answer)] : 'Chờ duyệt')].join('\n');
    });
    const all = { ...values, level, status, questions: blocks.join('\n\n') };
    return template().replace(/\{\{([\w.]+)\}\}/gu, (_, k) => all[k]);
  }
  const fingerprint = hash(render(null) + JSON.stringify(rows));
  if (command !== 'spec-render' && data.renderedFor !== fingerprint) fail('Project inputs changed. Run spec-render before checking or approving.');
  let approval = data.approval?.fingerprint === fingerprint ? data.approval : null;
  if (approval) {
    const answers = choices(questions.map((q, i) => String(i + 1) + approval.answers[q.key]).join(' '), questions);
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(approval.date)) fail('Invalid approval date.');
    approval = { ...approval, answers };
  }
  const expected = render(approval);
  if (command !== 'spec-render' && source !== expected) {
    const lines = expected.split('\n');
    const at = source.split('\n').findIndex((line, i) => line !== lines[i]);
    fail('SPEC.md differs from the canonical template at line ' + (at < 0 ? source.split('\n').length + 1 : at + 1) + '. Run spec-render.');
  }
  if (command === 'spec-approve') {
    approval = { fingerprint, date: new Date().toLocaleDateString('sv-SE'), answers: choices(argument, questions) };
    data.approval = approval;
  }
  if (command === 'spec-check' && argument === '--approved' && !approval) fail('SPEC still awaits explicit user approval.');
  if (command !== 'spec-check') {
    const output = render(approval);
    if (source !== output && source !== template() && data.renderedHash !== hash(source)) {
      const backup = file('SPEC.manual-' + hash(source).slice(0, 12) + '.md');
      if (!fs.existsSync(backup) || decodeUtf8(fs.readFileSync(backup)) !== source) write(backup, source, { replace: false });
    }
    data.renderedHash = hash(output);
    data.renderedFor = fingerprint;
    write(file('spec.json'), json(data));
    write(file('SPEC.md'), output);
  }
  const presentation = ['**' + values.game + ' · ' + values.version + '**', '',
    '| Quyết định | Các lựa chọn | Đề xuất | Lý do |', '| --- | --- | --- | --- |',
    ...questions.map((q, i) => '| ' + (i + 1) + '. ' + q.title + ' | ' +
      q.options.map((v, j) => letters[j] + '. ' + v).join(' · ') + ' | **' + (i + 1) + q.recommend + '** | ' + q.reason + ' |'),
    '', 'Bạn có thể trả lời bằng mã từng câu hoặc duyệt các đề xuất và ghi rõ ngoại lệ.'].join('\n');
  return { total: values.total, approved: Boolean(approval), fingerprint,
    presentation: approval ? undefined : presentation,
    level: approval ? Object.keys(levels)[letters.indexOf(approval.answers.review)] : data.preferences.review,
    ui: approval?.answers.ui ? approval.answers.ui === 'a' : null,
    install: approval ? approval.answers.install === 'a' : null,
    playtest: approval ? approval.answers.playtest === 'a' : null, questions };
}

export function reviewPlan(work, corpus) {
  const file = path.join(work, 'spec.json');
  if (!fs.existsSync(file)) return null;
  const data = readJson(file);
  const spec = data.renderedHash ? specCommand(work, 'spec-check', undefined, corpus) :
    { approved: false, level: data.preferences.review };
  const required = {
    basic: [],
    standard: ['branches', 'regression', 'independent-risk'],
    deep: ['branches', 'regression', 'independent-full', 'editing'],
  }[spec.level];
  return { approved: spec.approved, level: spec.level, required };
}
