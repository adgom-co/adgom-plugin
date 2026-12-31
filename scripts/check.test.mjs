import assert from 'node:assert/strict';
import { chmodSync, readdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { build } from './build.mjs';
import { check, SKILLS } from './check.mjs';
import { fixture, read, readJSON, root, skill, write } from './testutil.mjs';

// A built package with one good skill.
function pkg(t, body = 'Call `get_data` with `spend`.') {
  const dir = fixture(t);
  write(dir, 'skills/adgom-connect/SKILL.md', skill('adgom-connect', body));
  build(dir);
  return dir;
}

function fails(dir, pattern) {
  const problems = check(dir);
  assert.ok(problems.some((p) => pattern.test(p)), `no problem matches ${pattern}: ${JSON.stringify(problems)}`);
}

test('passes a built package', (t) => {
  assert.deepEqual(check(pkg(t)), []);
});

test('fails for a wrong count of skills in a README', (t) => {
  for (const path of ['README.md', 'shared/directory-readme.md']) {
    const dir = pkg(t);
    write(dir, 'shared/directory-readme.md', 'No count.');
    write(dir, path, 'It holds 1 skills.');
    assert.deepEqual(check(dir, ['adgom-connect']), [], path);
    write(dir, path, 'It holds 2 skills.');
    assert.ok(check(dir, ['adgom-connect']).includes(`${path}: says 2 skills, there are 1`), path);
  }
});

test('fails for a changed manifest', (t) => {
  const dir = pkg(t);
  write(dir, '.mcp.json', JSON.stringify({ ...readJSON(dir, '.mcp.json'), mcpServers: {} }));
  fails(dir, /\.mcp\.json.*out of date/);
});

test('fails for a wrong field id, wherever it is named', (t) => {
  for (const body of [
    'Ask for `spendd`.',
    '`{"fields": ["campaign_name", "spendd"]}`',
    '```json get_data\n{"fields": ["spend"], "order_by": {"field": "spendd"}}\n```',
    '```json get_data\n{"filter": [["spendd", "gt", 0]]}\n```',
    'Read `facebook_ads.spendd`.',
    '```sh\ncurl "https://api.adgom.co/v1/query?fields=date,spendd"\n```',
  ]) {
    fails(pkg(t, body), /unknown (field|name).*spendd/);
  }
});

const block = (tool, body) => `\`\`\`json ${tool}\n${body}\n\`\`\``;
const call = (tool, args) => block(tool, JSON.stringify(args));

test('passes good calls and definitions', (t) => {
  const body = [
    call('get_data', {
      fields: ['date', 'source', 'account_currency', 'spend', 'quality_score'],
      sources: ['google_ads', 'facebook_ads'],
      date_preset: 'last_30dT',
      filter: [['campaign_id', 'in', ['1']], 'and', ['spend', 'gt', 0]],
      order_by: { field: 'spend', direction: 'asc' },
    }),
    call('create_destination_task', {
      name: 'n', destination: 'd', connection_id: 'c', tab: 't', daily_time: '07:00',
      query: { fields: ['date', 'spend'], sources: ['tiktok_ads'], date_preset: 'last_7d' },
      spreadsheet: { new_title: 's' },
    }),
    block('definition', '{"mode": "formula", "formula": "SAFE_DIVIDE(facebook_ads.spend, IF(source = \'x.y\', 1, leads))"}\n{"mode": "sum", "fields": [{"id": "leads", "source": "facebook_ads"}]}'),
  ].join('\n\n');
  assert.deepEqual(check(pkg(t, body)), []);
});

for (const [what, body, pattern] of [
  ['a field that the source in front of it lacks', 'Read `google_ads.leads`.', /google_ads\.leads/],
  ['the same in a definition', block('definition', '{"mode": "formula", "formula": "google_ads.leads + 1"}'), /google_ads\.leads/],
  ['the same in an input of a definition', block('definition', '{"mode": "sum", "fields": [{"id": "leads", "source": "google_ads"}]}'), /google_ads\.leads/],
  ['an unknown source', call('get_data', { fields: ['spend'], sources: ['facebookads'] }), /unknown source facebookads/],
  ['an unknown argument', call('get_data', { fields: ['spend'], sort_by: 'spend' }), /get_data.*argument sort_by/],
  ['an unknown nested argument', call('create_destination_task', { conn: 'c' }), /create_destination_task.*argument conn/],
  ['an unknown argument of the query', call('create_destination_task', { query: { fields: ['spend'], limit: 1 } }), /argument query\.limit/],
  ['an unknown argument of order_by', call('get_data', { fields: ['spend'], order_by: { by: 'spend' } }), /argument order_by\.by/],
  ['an unknown date preset', call('get_data', { fields: ['spend'], date_preset: 'past_month' }), /date preset past_month/],
  ['invalid JSON', block('get_data', '{"fields": ["spend"],}'), /invalid JSON/],
  ['a block that names no tool', '```json\n{"fields": ["spend"]}\n```', /names no tool/],
  ['a field that none of the named sources has', call('get_data', { fields: ['sessions'], sources: ['facebook_ads', 'google_ads'] }), /sessions.*facebook_ads, google_ads/],
  ['the same in a filter', call('get_data', { fields: ['spend'], sources: ['facebook_ads'], filter: ['sessions', 'gt', 0] }), /sessions.*facebook_ads/],
  ['the same in code', '```ts\nurl.searchParams.set("fields", "date,sessions");\nurl.searchParams.set("sources", "facebook_ads");\n```', /sessions.*facebook_ads/],
  ['an order_by outside fields', call('get_data', { fields: ['spend'], order_by: { field: 'clicks' } }), /order_by.*clicks/],
]) {
  test(`fails for ${what}`, (t) => fails(pkg(t, body), pattern));
}

const query = (args) => call('get_data', { fields: ['spend'], ...args });
const indented = (tool, body) => `1. Call it:\n\n   \`\`\`json ${tool}\n   ${body}\n   \`\`\``;

for (const [what, body, pattern] of [
  ['a source prefix in fields', query({ fields: ['google_ads.quality_score'] }), /source prefix.*google_ads\.quality_score/],
  ['a source prefix in a filter', query({ filter: ['facebook_ads.spend', 'gt', 0] }), /source prefix.*facebook_ads\.spend/],
  ['a source prefix in key_columns', call('create_destination_task', { query: { fields: ['date'] }, key_columns: ['ga4.date'] }), /source prefix.*ga4\.date/],
  ['a source prefix in order_by', query({ order_by: { field: 'ga4.sessions' } }), /source prefix.*ga4\.sessions/],
  ['a source prefix in code', '```sh\ncurl "https://api.adgom.co/v1/query?fields=date,ga4.sessions"\n```', /source prefix.*ga4\.sessions/],
  ['an indented block', indented('get_data', '{"fields": ["spend"], "sort_by": "spend"}'), /argument sort_by/],
  ['an indented block with no tool', '   ```json\n   {"fields": ["spend"]}\n   ```', /names no tool/],
  ['an answer that is not JSON', block('answer', '{"rows": [}'), /invalid JSON/],
  ['a filter as a string', query({ filter: '["spend","gt",0]' }), /filter.*not a string/],
  ['an unknown filter operator', query({ filter: ['spend', 'above', 0] }), /operator above/],
  ['an unknown operator in a group', query({ filter: [['spend', 'gt', 0], 'and', ['spend', '>', 1]] }), /operator >/],
  ['sources as a string', query({ sources: 'ga4' }), /sources.*list/],
  ['order_by as a string', query({ order_by: 'spend' }), /order_by.*object/],
  ['a limit of 0', query({ limit: 0 }), /limit/],
  ['a limit over 1000', query({ limit: 5000 }), /limit/],
  ['an unknown chart', call('show_report', { fields: ['spend'], chart: 'pie' }), /chart pie/],
  ['an unknown direction', query({ order_by: { field: 'spend', direction: 'down' } }), /direction down/],
  ['an unknown definition mode', block('definition', '{"mode": "avg", "fields": [{"id": "leads"}]}'), /mode avg/],
  ['a cursor with order_by', query({ cursor: 'c', order_by: { field: 'spend' } }), /cursor.*order_by/],
  ['a preset together with dates', query({ date_preset: 'last_7d', date_from: '2026-01-01', date_to: '2026-01-07' }), /date_preset.*date/],
  ['a query without fields', call('get_data', { sources: ['ga4'] }), /no fields/],
  ['a task query without fields', call('create_destination_task', { query: { sources: ['ga4'] } }), /no fields/],
  ['and mixed with or', query({ filter: [['spend', 'gt', 0], 'and', ['clicks', 'gt', 0], 'or', ['ctr', 'gt', 0]] }), /mixes and with or/],
  ['or between a dimension and a metric', query({ filter: [['campaign_id', 'eq', '1'], 'or', ['spend', 'gt', 0]] }), /dimension.*metric/],
  ['the same through a nested group', query({ filter: [['campaign_id', 'eq', '1'], 'or', [['spend', 'gt', 0], 'and', ['clicks', 'gt', 0]]] }), /dimension.*metric/],
  ['a group that ends in a joiner', query({ filter: [['spend', 'gt', 0], 'and'] }), /ends in a joiner/],
  ['in with a string', query({ filter: ['campaign_id', 'in', '1'] }), /in without a list/],
  ['notnull with a value', query({ filter: ['spend', 'notnull', 0] }), /notnull with a value/],
  ['a condition without a value', query({ filter: ['spend', 'gt'] }), /without a value/],
  ['date_from alone', query({ date_from: '2026-01-01' }), /only one of date_from and date_to/],
  ['date_to alone', query({ date_to: '2026-01-01' }), /only one of date_from and date_to/],
  ['an impossible date', query({ date_from: '2026-02-30', date_to: '2026-03-01' }), /invalid date 2026-02-30/],
  ['a date in another form', query({ date_from: '2026-01-01', date_to: '1/2/2026' }), /invalid date/],
  ['a repeated field', query({ fields: ['spend', 'spend'] }), /repeats the field spend/],
  ['accounts as a string', query({ accounts: '1' }), /accounts.*list/],
  ['order_by without a field', query({ order_by: { direction: 'asc' } }), /order_by without a field/],
  ['a block tagged JSON', '```JSON\n{"fields": ["spend"]}\n```', /write the block as/],
  ['a jsonc block', '```jsonc get_data\n{"fields": ["spend"]}\n```', /write the block as/],
  ['a block fenced with tildes', '~~~json get_data\n{"fields": ["spend"]}\n~~~', /~~~/],
  ['an untagged block of JSON', '```\n{"fields": ["spend"]}\n```', /untagged.*JSON/],
  ['the second query of a code block', '```sh\ncurl "https://x.test/q?fields=spend"\ncurl "https://x.test/q?fields=sessions&sources=facebook_ads"\n```', /sessions.*facebook_ads/],
  ['the second query in code that sets parameters', '```ts\na.set("sources", "ga4");\na.set("fields", "sessions");\nb.set("sources", "ga4");\nb.set("fields", "spend");\n```', /spend for ga4/],
]) {
  test(`fails for ${what}`, (t) => fails(pkg(t, body), pattern));
}

test('passes groups, lists and untagged text that the server takes', (t) => {
  const body = [
    query({ filter: [['campaign_id', 'eq', '1'], 'and', [['spend', 'gt', 0], 'or', ['clicks', 'null']]], accounts: ['1'] }),
    query({ filter: [['campaign_id', 'in', ['1']], 'or', ['campaign_name', 'notnull']], date_from: '2026-02-28', date_to: '2026-03-01' }),
    '```\nA prompt to paste.\n```\n\nText.\n\n```sh\nls\n```',
  ].join('\n\n');
  assert.deepEqual(check(pkg(t, body)), []);
});

test('passes an answer block and an indented good call', (t) => {
  const body = [block('answer', '{"status": "done", "nothing_to_check": 1}'), indented('get_data', '{"fields": ["spend"]}')].join('\n\n');
  assert.deepEqual(check(pkg(t, body)), []);
});

test('fails for an unknown tool', (t) => {
  fails(pkg(t, 'Call `get_reports`.'), /unknown tool.*get_reports/);
  fails(pkg(t, 'Then call delete_destination_task.'), /unknown tool.*delete_destination_task/);
});

test('fails for a link to a missing skill or file', (t) => {
  fails(pkg(t, 'Follow the skill adgom-nothing.'), /missing skill.*adgom-nothing/);
  fails(pkg(t, 'See [more](references/nothing.md).'), /broken link.*references\/nothing\.md/);
});

test('fails for a name unlike its folder, or a description that is too long', (t) => {
  const dir = pkg(t);
  write(dir, 'skills/adgom-export/SKILL.md', skill('adgom-exports'));
  build(dir);
  fails(dir, /adgom-export\/SKILL\.md: name/);
  write(dir, 'skills/adgom-export/SKILL.md', skill('adgom-export', '', 'x'.repeat(301)));
  build(dir);
  fails(dir, /description/);
});

test('fails for a changed copy of the rules, or a skill without it', (t) => {
  const dir = pkg(t);
  const path = 'skills/adgom-connect/SKILL.md';
  write(dir, path, read(dir, path).replace('<!-- rules:end -->', 'One more rule.\n<!-- rules:end -->'));
  fails(dir, /adgom-connect\/SKILL\.md.*out of date/);
  write(dir, path, read(dir, path).replace('<!-- rules:start -->', ''));
  fails(dir, /rules block/);
});

test('fails for an e-mail address or an API key', (t) => {
  // Built from parts: the check reads this file too.
  for (const secret of [['someone', 'example.com'].join('@'), 'agk_' + 'A'.repeat(43), 'adg_' + 'A'.repeat(43)]) {
    const dir = pkg(t);
    write(dir, 'README.md', `Text ${secret} text`);
    fails(dir, /README\.md.*(e-mail|API key)/);
  }
});

test('fails for a symlink, an executable or a large file', (t) => {
  let dir = pkg(t);
  symlinkSync('plugin.json', join(dir, 'link.json'));
  fails(dir, /link\.json.*symlink/);
  dir = pkg(t);
  chmodSync(join(dir, 'plugin.json'), 0o755);
  fails(dir, /plugin\.json.*executable/);
  dir = pkg(t);
  write(dir, 'big.txt', 'x'.repeat(256 * 1024));
  fails(dir, /big\.txt.*256 KiB/);
});

// Each core skill, the tools it must name, and a Vietnamese phrase of its
// description with and without accents.
const core = {
  'adgom-get-started': { tools: ['get_sources', 'get_accounts', 'get_connect_url', 'get_data'], vi: ['bắt đầu', 'bat dau'] },
  'adgom-insights': { tools: ['get_fields', 'get_data', 'order_by', 'show_report'], vi: ['chi phí quảng cáo', 'chi phi quang cao'] },
  'adgom-connect': { tools: ['get_connect_url', 'select_accounts', 'deselect_accounts'], vi: ['kết nối', 'ket noi'] },
  'adgom-custom-fields': { tools: ['preview_custom_field', 'create_custom_field'], vi: ['trường tùy chỉnh', 'truong tuy chinh'] },
  'adgom-export': {
    tools: ['get_destinations', 'create_destination_task', 'run_destination_task', 'pause_destination_task', 'resume_destination_task'],
    vi: ['xuất dữ liệu', 'xuat du lieu'],
  },
  'adgom-data-in-code': { tools: ['get_data'], vi: ['lấy dữ liệu', 'lay du lieu'] },
  'adgom-change-ads': {
    tools: ['list_actions', 'execute_action', 'get_action_history'],
    vi: ['đổi ngân sách', 'tắt chiến dịch', 'bật lại quảng cáo', 'doi ngan sach', 'tat chien dich', 'bat lai quang cao'],
  },
};

test('the package passes its own check', () => {
  assert.deepEqual(check(root), []);
});

for (const [name, want] of Object.entries(core)) {
  test(`${name} has its sections, tools and phrases`, () => {
    const text = read(root, `skills/${name}/SKILL.md`);
    const sections = ['## When to use', '## Steps', '## Answer', '## Limits', '## Rules', '<!-- rules:start -->'];
    for (const section of sections) assert.ok(text.includes(`\n${section}\n`), `lacks ${section}`);
    for (const tool of want.tools) assert.match(text, new RegExp(`\\b${tool}\\b`));
    const description = /^description: (.*)$/m.exec(text)[1];
    for (const phrase of want.vi) assert.ok(description.includes(phrase), `description lacks "${phrase}"`);
  });
}

test('adgom-data-in-code keeps the API key in an environment variable', () => {
  const text = read(root, 'skills/adgom-data-in-code/SKILL.md');
  assert.match(text, /environment variable/);
  assert.match(text, /never in the chat or the repository/i);
  assert.match(text, /ADGOM_API_KEY/);
});

test('every skill has the rules that stop a blind change', () => {
  for (const name of Object.keys(core)) {
    const text = read(root, `skills/${name}/SKILL.md`);
    for (const code of ['outcome_unknown', 'not_allowed', 'confirmation_invalid', 'confirmation_stale']) {
      assert.ok(text.includes(code), `${name} lacks ${code}`);
    }
  }
});

// Each source skill and a Vietnamese phrase of its description with and without accents.
const sources = {
  'facebook-ads': ['quảng cáo Facebook', 'quang cao Facebook'],
  'google-ads': ['số liệu Google Ads', 'so lieu Google Ads'],
  'tiktok-ads': ['quảng cáo TikTok', 'quang cao TikTok'],
  ga4: ['lượt truy cập', 'luot truy cap'],
  'search-console': ['từ khóa tự nhiên', 'tu khoa tu nhien'],
  'facebook-page': ['Fanpage', 'Fanpage'],
  instagram: ['Instagram của mình', 'Instagram cua minh'],
  'instagram-public': ['đối thủ', 'doi thu'],
  'tiktok-organic': ['kênh TikTok', 'kenh TikTok'],
  youtube: ['kênh YouTube', 'kenh YouTube'],
  'google-business': ['đánh giá cửa hàng', 'danh gia cua hang'],
};

for (const [source, vi] of Object.entries(sources)) {
  test(`adgom-${source} names its source and holds its phrases`, () => {
    const text = read(root, `skills/adgom-${source}/SKILL.md`);
    const id = source.replaceAll('-', '_');
    assert.ok(text.includes('`' + id + '`'), `does not name ${id}`);
    assert.match(text, /\bget_fields\b/);
    assert.match(text, /^```json get_data$/m);
    const description = /^description: (.*)$/m.exec(text)[1];
    for (const phrase of vi) assert.ok(description.includes(phrase), `description lacks "${phrase}"`);
  });
}

// Each workflow skill, what it must say of its rule, and a phrase of its
// description with and without accents.
const workflows = {
  'campaign-report': [/previous|before/, 'báo cáo chiến dịch', 'bao cao chien dich', 'so sanh chien dich'],
  'performance-review': [/previous|before/, 'đánh giá tổng thể', 'danh gia tong the'],
  'client-report': [/last 7 complete days/, 'gửi khách hàng', 'gui khach hang'],
  'wasted-spend': [/2 × A/, 'lãng phí', 'lang phi'],
  'search-terms': [/"EXCLUDED"[\s\S]*one term a line/, 'từ khóa phủ định', 'tu khoa phu dinh'],
  'keyword-quality': [/1–4 low, 5–6 middle, 7–10 good/, 'điểm chất lượng', 'diem chat luong', 'ty le hien thi bi mat'],
  'creative-fatigue': [/at least 20%[\s\S]*at least 20%/, 'bị nhàm', 'bi nham'],
  'winning-ads': [/at least 10 results[\s\S]*0\.8 × A/, 'hiệu quả nhất', 'hieu qua nhat', 'nen tang ngan sach cho dau'],
  'budget-split': [/never add or convert currencies/i, 'chia ngân sách', 'chia ngan sach'],
  pacing: [/each `budget_id` once[\s\S]*n under 3: no forecast/, 'tiến độ chi tiêu', 'tien do chi tieu'],
  'ads-vs-ga4': [/session_campaign_name/, 'đối chiếu', 'doi chieu', 'nhap chuot khong thanh truy cap'],
  'paid-vs-organic': [/test, not to stop/, 'trùng nhau', 'trung nhau', 'tra tien cho tu khoa da co thu hang'],
  seo: [/4 to under 7, 7 to under 11, 11 to 15/, 'cơ hội SEO', 'co hoi SEO'],
  'social-report': [/totals since publishing/, 'mạng xã hội', 'mang xa hoi'],
  'account-review': [/Flags/, 'rà soát', 'ra soat', 'khach hang nao co van de'],
  'scheduled-reports': [/Read only: change nothing/, 'tự động hàng tuần', 'tu dong hang tuan', 'lich canh bao chi phi'],
};

for (const [name, [rule, ...vi]] of Object.entries(workflows)) {
  test(`adgom-${name} states its rule and holds its phrases`, () => {
    const text = read(root, `skills/adgom-${name}/SKILL.md`);
    assert.match(text, rule);
    const description = /^description: (.*)$/m.exec(text)[1];
    for (const phrase of vi) assert.ok(description.includes(phrase), `description lacks "${phrase}"`);
  });
}

test('the package has exactly the 34 skills', () => {
  const want = [...Object.keys(core), ...[...Object.keys(sources), ...Object.keys(workflows)].map((n) => `adgom-${n}`)];
  assert.equal(want.length, 34);
  assert.deepEqual([...SKILLS].sort(), want.sort());
  assert.deepEqual(check(root, SKILLS), []);
});

test('fails for a skill that is required and missing', (t) => {
  assert.ok(check(pkg(t), ['adgom-connect', 'adgom-pacing']).some((p) => /adgom-pacing.*missing/.test(p)));
});

// Commands and agents: pointers to skills, with no tool that changes anything.
const command = (body, head = 'description: "Run it."\ndisable-model-invocation: true') => `---\n${head}\n---\n\n${body}\n`;
const agent = (tools, name = 'analyst') => `---\nname: ${name}\ndescription: "Analyses."\ntools: ${tools}\n---\n\nFollow the skill adgom-connect.\n`;

function withFile(t, path, text) {
  const dir = pkg(t);
  write(dir, path, text);
  build(dir);
  return dir;
}

test('passes a command and an agent that reads', (t) => {
  const dir = withFile(t, 'commands/setup.md', command('Follow the skill adgom-connect.'));
  write(dir, 'claude/agents/analyst.md', agent('Skill, mcp__plugin_adgom_adgom__get_data, mcp__adgom__get_data'));
  build(dir);
  assert.deepEqual(check(dir), []);
  assert.deepEqual(readJSON(dir, '.claude-plugin/plugin.json').agents, ['./claude/agents/analyst.md']);
});

for (const [what, path, text, pattern] of [
  ['a command of two lines', 'commands/a.md', command('Follow the skill adgom-connect.\nNever add currencies.'), /a\.md.*one line/],
  ['a command that names no skill', 'commands/a.md', command('Do a report.'), /a\.md.*names no skill/],
  ['a command without a description', 'commands/a.md', command('Follow the skill adgom-connect.', 'disable-model-invocation: true'), /a\.md.*description/],
  ['a command that the model can call', 'commands/a.md', command('Follow the skill adgom-connect.', 'description: "Run."'), /a\.md.*disable-model-invocation/],
  ['an agent with a tool that changes', 'claude/agents/analyst.md', agent('Skill, mcp__adgom__select_accounts'), /analyst\.md.*select_accounts.*read/],
  ['an agent with a tool of another kind', 'claude/agents/analyst.md', agent('Bash'), /analyst\.md.*Bash/],
  ['an agent with every tool of the server', 'claude/agents/analyst.md', agent('mcp__adgom__*'), /analyst\.md.*read/],
  ['an agent that inherits every tool', 'claude/agents/analyst.md', agent('').replace('tools: \n', ''), /analyst\.md.*tools/],
  ['an agent named unlike its file', 'claude/agents/analyst.md', agent('Skill', 'other'), /analyst\.md.*name/],
  ['an agent where Gemini CLI reads', 'agents/analyst.md', agent('Skill'), /agents\/analyst\.md.*claude\/agents/],
]) {
  test(`fails for ${what}`, (t) => fails(withFile(t, path, text), pattern));
}

test('has a command for setup, sources and each workflow', () => {
  const want = ['setup', 'sources', ...Object.keys(workflows)].map((n) => `${n}.md`).sort();
  assert.deepEqual(readdirSync(join(root, 'commands')).sort(), want);
  for (const name of Object.keys(workflows)) {
    assert.match(read(root, `commands/${name}.md`), new RegExp(`\\badgom-${name}\\b`));
  }
});

test('has the three agents', () => {
  assert.deepEqual(readdirSync(join(root, 'claude/agents')).sort(),
    ['marketing-analyst.md', 'portfolio-analyst.md', 'social-media-analyst.md']);
});

test('leaves the results of eval runs alone: they are not published', (t) => {
  const dir = pkg(t);
  write(dir, 'evals/results/run.jsonl', 'x'.repeat(256 * 1024));
  assert.deepEqual(check(dir), []);
});
