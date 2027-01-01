// Fails when the package is not what it should be: generated files out of date,
// a skill that names a tool or field that does not exist, a broken link, or a
// file that must not be published.
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ACTIONS, READ_TOOLS } from '../evals/server.mjs';
import { AGENTS_DIR, agentFiles, isCurrent, planned, RULES_END, RULES_START, skillNames } from './build.mjs';

const MAX_FILES = 512;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_SKILLS = 34;
const MAX_SKILL_LINES = 200;
const SECTIONS = ['## When to use', '## Steps', '## Answer', '## Limits'];

// The skills that the package is made of: core, sources and workflows.
export const SKILLS = `
  get-started insights connect custom-fields export data-in-code change-ads
  facebook-ads google-ads tiktok-ads ga4 search-console facebook-page instagram instagram-public
  tiktok-organic youtube google-business
  campaign-report performance-review client-report wasted-spend search-terms keyword-quality
  creative-fatigue winning-ads budget-split pacing ads-vs-ga4 paid-vs-organic seo social-report
  account-review scheduled-reports`.trim().split(/\s+/).map((name) => `adgom-${name}`);

// The tools of the AdGom MCP server and their arguments, as docs/mcp.md of the
// server lists them. An object value names the keys inside that argument.
const QUERY = {
  fields: null, sources: null, accounts: null, date_preset: null, date_from: null, date_to: null, filter: null,
};
const DATA = { ...QUERY, limit: null, cursor: null, totals: null, order_by: { field: null, direction: null } };
const SOURCE = { source: null };
const INPUT = { id: null, source: null };
const DEFINITION = {
  mode: null, formula: null, otherwise: null, fields: INPUT,
  rules: { field: INPUT, op: null, value: null, then: null },
};
const DRAFT = { type: null, definition: DEFINITION, source: null };
const TASK = { task_id: null };
const SELECTION = { source: null, account_ids: null, confirmation_token: null };
const TOOL_ARGS = {
  get_sources: {},
  get_accounts: SOURCE,
  get_fields: SOURCE,
  get_data: DATA,
  show_report: { ...DATA, title: null, chart: null },
  get_saved_queries: {},
  get_destination_tasks: {},
  get_destinations: {},
  preview_custom_field: DRAFT,
  get_change_history: {},
  get_plan: {},
  get_connect_url: SOURCE,
  create_custom_field: { name: null, ...DRAFT },
  create_destination_task: {
    name: null, destination: null, connection_id: null, query: QUERY, spreadsheet: { id: null, new_title: null },
    tab: null, key_columns: null, daily_time: null, history_days: null, confirmation_token: null,
  },
  run_destination_task: TASK,
  pause_destination_task: TASK,
  resume_destination_task: TASK,
  select_accounts: SELECTION,
  deselect_accounts: SELECTION,
  list_actions: SOURCE,
  execute_action: { changes: { source: null, account: null, action: null, params: null }, confirmation_token: null },
  get_action_history: {},
};
const TOOLS = new Set(Object.keys(TOOL_ARGS));
// What the info string of a json block names, beside a tool: a custom field's
// definition, or an answer of the server, which is only parsed.
const DEFINITION_BLOCK = 'definition';
const ANSWER_BLOCK = 'answer';
// The tools that read data, and so need fields.
const QUERY_TOOLS = new Set(['get_data', 'show_report', 'create_destination_task']);
const CHARTS = ['line', 'bar', 'none'];
const DIRECTIONS = ['asc', 'desc'];
const MODES = ['formula', 'sum', 'first', 'rules'];

// Words that skills write as code and that are no tool and no field: inputs,
// answer keys, values, and error and warning codes of the server.
const WORDS = new Set(`
  accounts account_ids account_entry chart connection_id cursor daily_time date_from date_preset date_to
  definition destination direction filter history_days key_columns limit line bar none new_title
  order_by sources source spreadsheet tab task_id title totals type name query fields field id asc desc
  confirmation_token confirmation_required status done preview expires_at available selected
  selected_accounts selected_accounts_after max_accounts effect currency timezone external_id
  data_through last_synced_at columns rows row_count warnings next_cursor truncated datasets key
  custom_fields kind metric dimension aggregation formula sum first rules mode op value then otherwise
  url error_code note tasks destinations connections files schedule next_run_at last_run plan ends_at
  stops_at data_until past_due enforced next_plan limits usage code message details data params queries
  eq neq gt gte lt lte in contains ncontains null notnull and or
  retry_after_seconds reason requires add_field
  missing_parameter invalid_parameter unknown_field incompatible_fields mixed_currencies
  separate_accounts invalid_date_range result_too_large source_not_found account_not_found not_allowed
  confirmation_invalid confirmation_stale outcome_unknown invalid_custom_field custom_field_name_taken
  custom_field_limit_reached destination_not_found connection_not_found destination_task_not_found
  destination_task_limit_reached target_in_use target_not_usable connection_not_usable
  module_unavailable account_not_available plan_not_allowed subscription_required rate_limited
  retry_later internal_error unauthorized
  account_needs_reauth account_error backfilling small_audience conversion_definitions_differ
  click_definitions_differ
  today yesterday last_year this_month this_quarter this_year
  auction shorts video_on_demand live_stream yt_search subscriber
  position status accounts_after max_custom_fields sync_interval_minutes max_accounts backfill_days
  max_tasks true false api_key format data json csv not_read agk_ adgom
  changes account action amount apply_to_shared_budget target context also_affects usable
  unchanged failed unknown not_started partial change_too_large currency_mismatch
  write_permission_missing budget_shared budget_on_other_level before
  actions_not_available campaign_budget change started`.trim().split(/\s+/)
  .concat(Object.values(ACTIONS).flatMap((actions) => Object.keys(actions))));

// As written in prose, where N stands for a number.
const DATE_PRESET = /^(last_(\d+|n)(d|dt|w|m)|this_(month|quarter|year)t?)$/i;
// As the server takes one.
const PRESET_VALUE = /^(today|yesterday|last_year|this_(month|quarter|year)T?|last_[1-9]\d{0,3}(d|dT|w|m))$/;
const FORMULA_WORDS = new Set('and or not in is null case when then else end true false'.split(' '));
const TOOL_LIKE = /\b(?:get|show|create|run|pause|resume|select|deselect|preview|delete|update|list|set|add|remove|enable|disable)_[a-z0-9_]+/g;
const OPERATORS = 'eq|neq|gt|gte|lt|lte|in|contains|ncontains|null|notnull';

function walk(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === '.git' || e.name === 'node_modules') return [];
    const path = join(dir, e.name);
    // What an eval run wrote is ignored by git.
    if (relative(root, path) === join('evals', 'results')) return [];
    return e.isDirectory() ? walk(root, path) : [relative(root, path)];
  });
}

function checkFiles(root, files, report) {
  if (files.length > MAX_FILES) report('package', `has ${files.length} files, at most ${MAX_FILES}`);
  for (const path of files) {
    const stat = lstatSync(join(root, path));
    if (stat.isSymbolicLink()) {
      report(path, 'is a symlink');
      continue;
    }
    if (stat.mode & 0o111) report(path, 'is executable');
    if (stat.size >= MAX_FILE_BYTES) report(path, 'is not under 256 KiB');
    if (path.endsWith('.png') || stat.size >= MAX_FILE_BYTES) continue;
    const text = readFileSync(join(root, path), 'utf8');
    if (/[\w.+-]{1,64}@[\w-]{1,63}(\.[\w-]{1,63}){0,8}\.[A-Za-z]{2,}/.test(text)) report(path, 'holds an e-mail address');
    if (/\ba[dg][gk]_[A-Za-z0-9_-]{16,}/.test(text)) report(path, 'holds an API key');
  }
}

function frontmatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) return null;
  const out = {};
  for (const line of match[1].split('\n')) {
    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    if (!pair) return null;
    let value = pair[2];
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value);
      } catch {
        return null;
      }
    } else if (/: | #/.test(value)) {
      return null; // not plain YAML: quote it
    }
    out[pair[1]] = value;
  }
  return out;
}

function checkSkills(root, required, report) {
  const names = skillNames(root);
  for (const name of required.filter((n) => !names.includes(n))) report(`skills/${name}`, 'is missing');
  if (names.length > MAX_SKILLS) report('skills', `has ${names.length} skills, at most ${MAX_SKILLS}`);
  for (const name of names) {
    const path = `skills/${name}/SKILL.md`;
    if (!existsSync(join(root, path))) {
      report(path, 'is missing');
      continue;
    }
    const text = readFileSync(join(root, path), 'utf8');
    const meta = frontmatter(text);
    if (!meta) {
      report(path, 'has no readable frontmatter');
      continue;
    }
    if (meta.name !== name) report(path, `name is not the folder name ${name}`);
    if (!/^adgom(-[a-z0-9]+)+$/.test(name) || name.length > 64) report(path, 'name is not adgom-… of at most 64 characters');
    const length = [...(meta.description ?? '')].length;
    if (length < 1 || length > 300) report(path, `description has ${length} characters, 1 to 300 are allowed`);
    if (text.split('\n').length > MAX_SKILL_LINES + 1) report(path, `has over ${MAX_SKILL_LINES} lines: move text to references/`);
    for (const section of SECTIONS) {
      if (!text.includes(`\n${section}\n`)) report(path, `lacks the section ${section}`);
    }
    if (!text.includes(RULES_START) || text.indexOf(RULES_END) < text.indexOf(RULES_START)) {
      report(path, 'lacks the markers of the rules block');
    }
  }
}

// The READMEs say how many skills there are.
function checkSkillCount(root, report) {
  const count = skillNames(root).length;
  for (const path of ['README.md', 'shared/directory-readme.md']) {
    if (!existsSync(join(root, path))) continue;
    for (const [said, number] of readFileSync(join(root, path), 'utf8').matchAll(/\b(\d+) skills\b/g)) {
      if (Number(number) !== count) report(path, `says ${said}, there are ${count}`);
    }
  }
}

// What an agent may use: the server's read-only tools, under the plugin's server
// and under one that the user added, and loading a skill.
const AGENT_TOOLS = new Set(['Skill', 'Read',
  ...['mcp__adgom__', 'mcp__plugin_adgom_adgom__'].flatMap((prefix) => READ_TOOLS.map((tool) => prefix + tool))]);

// The .md files of a folder, as paths.
const markdownIn = (root, folder) => (existsSync(join(root, folder))
  ? readdirSync(join(root, folder)).filter((name) => name.endsWith('.md')).map((name) => `${folder}/${name}`)
  : []);

// Commands and agents only point at skills: their rules are those of the skills.
function checkPointers(root, report) {
  for (const path of markdownIn(root, 'agents')) report(path, `is read by Gemini CLI: put it in ${AGENTS_DIR}`);
  for (const path of [...markdownIn(root, 'commands'), ...agentFiles(root)]) {
    const text = readFileSync(join(root, path), 'utf8');
    const meta = frontmatter(text);
    if (!meta) {
      report(path, 'has no readable frontmatter');
      continue;
    }
    if (!meta.description) report(path, 'has no description');
    const body = text.slice(text.indexOf('\n---\n', 3) + 5).trim();
    if (body.includes('\n')) report(path, 'has a body of more than one line');
    if (!/\badgom-[a-z]/.test(body)) report(path, 'names no skill');
    if (path.startsWith('commands/')) {
      // Without it the model sees each workflow twice.
      if (meta['disable-model-invocation'] !== 'true') report(path, 'lacks disable-model-invocation: true');
      continue;
    }
    if (`${AGENTS_DIR}/${meta.name}.md` !== path) report(path, 'name is not the file name');
    if (!meta.tools) report(path, 'has no tools, and so inherits every tool');
    for (const tool of (meta.tools ?? '').split(',').map((t) => t.trim()).filter(Boolean)) {
      if (!AGENT_TOOLS.has(tool)) report(path, `has the tool ${tool}, which is not a read tool`);
    }
  }
}

// The catalog as the checks need it.
function readCatalog(root) {
  const catalog = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'));
  const sources = new Map(catalog.sources.map((s) => [s.id, new Set(s.fields.map((f) => f.id))]));
  const fields = new Set([...sources.values()].flatMap((ids) => [...ids]));
  // A custom field, a field of one source, or a field of one of within (any
  // source when within is empty).
  const hasField = (id, within = []) => {
    if (typeof id !== 'string') return false;
    const [first, second] = id.split('.');
    if (second !== undefined) return sources.get(first)?.has(second) ?? false;
    if (id.startsWith('cf_')) return true;
    return within.length ? within.some((source) => sources.get(source)?.has(id)) : fields.has(id);
  };
  const kinds = new Map(catalog.sources.flatMap((s) => s.fields.map((f) => [f.id, f.kind])));
  const kindOf = (id) => kinds.get(id);
  return { sources, hasField, kindOf };
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function checkArguments(tool, value, spec, prefix, report) {
  for (const [key, inner] of Object.entries(value)) {
    if (!Object.hasOwn(spec, key)) {
      report(`${tool} has no argument ${prefix}${key}`);
      continue;
    }
    if (!spec[key]) continue;
    for (const item of [inner].flat()) {
      if (isObject(item)) checkArguments(tool, item, spec[key], `${prefix}${key}.`, report);
    }
  }
}

function filterFields(filter) {
  if (!Array.isArray(filter)) return [];
  const [first, operator] = filter;
  if (typeof first === 'string' && new RegExp(`^(${OPERATORS})$`).test(operator)) return [first];
  return filter.flatMap(filterFields);
}

// A condition is [field, operator, value?]; a group joins conditions or groups
// with "and" or "or", one of the two throughout. "or" cannot join a dimension
// with a metric. Returns the kinds of field that the filter holds.
function checkFilter(filter, kindOf, report) {
  const none = new Set();
  if (!Array.isArray(filter) || !filter.length) {
    report('has a filter that is not a JSON array (not a string)');
    return none;
  }
  const [first, operator, value] = filter;
  if (typeof first === 'string') {
    if (!new RegExp(`^(${OPERATORS})$`).test(operator)) {
      report(`has a filter with the unknown operator ${operator}`);
    } else if (operator === 'null' || operator === 'notnull') {
      if (filter.length > 2) report(`has ${operator} with a value`);
    } else if (filter.length !== 3) {
      report(`has a condition on ${first} without a value, or with more than one`);
    } else if (operator === 'in' && !(Array.isArray(value) && value.length)) {
      report('has in without a list');
    }
    return new Set([kindOf(first)]);
  }
  if (filter.length % 2 === 0) report('has a filter group that ends in a joiner');
  const joiners = new Set();
  const kinds = new Set();
  filter.forEach((item, i) => {
    if (i % 2 === 0) {
      for (const kind of checkFilter(item, kindOf, report)) kinds.add(kind);
    } else if (item === 'and' || item === 'or') joiners.add(item);
    else report(`has a filter group joined by ${JSON.stringify(item)}`);
  });
  if (joiners.size > 1) report('has a filter group that mixes and with or');
  if (joiners.has('or') && kinds.has('dimension') && kinds.has('metric')) {
    report('has a filter that joins a dimension with a metric by or');
  }
  return kinds;
}

const isDate = (text) => typeof text === 'string' && /^\d{4}-\d\d-\d\d$/.test(text)
  && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);

// What the server refuses in a query, apart from unknown names.
function checkShape(query, catalog, report) {
  const { fields, accounts, date_from: from, date_to: to, sources, filter, limit, cursor, order_by: order, date_preset: preset } = query;
  if (sources !== undefined && !Array.isArray(sources)) report('has sources that are not a list');
  if (accounts !== undefined && !Array.isArray(accounts)) report('has accounts that are not a list');
  if (Array.isArray(fields)) {
    for (const id of new Set(fields.filter((f, i) => fields.indexOf(f) !== i))) report(`repeats the field ${id}`);
  }
  if ((from === undefined) !== (to === undefined)) report('has only one of date_from and date_to');
  for (const date of [from, to]) {
    if (date !== undefined && !isDate(date)) report(`has the invalid date ${date}`);
  }
  if (isDate(from) && isDate(to) && from > to) report('has a date_from after date_to');
  if (filter !== undefined) checkFilter(filter, catalog.kindOf, report);
  if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= 1000)) {
    report(`has the limit ${limit}, which is not 1 to 1000`);
  }
  if (order !== undefined && !isObject(order)) report('has an order_by that is not an object');
  if (isObject(order) && order.field === undefined) report('has an order_by without a field');
  if (order?.direction !== undefined && !DIRECTIONS.includes(order.direction)) {
    report(`has the unknown direction ${order.direction}`);
  }
  if (cursor !== undefined && order !== undefined) report('has a cursor together with order_by');
  if (preset !== undefined && (from !== undefined || to !== undefined)) {
    report('has a date_preset together with dates');
  }
}

// The sources, date preset and fields of a query.
function checkQuery(query, catalog, report) {
  const named = [query.sources ?? []].flat();
  for (const source of named) {
    if (!catalog.sources.has(source)) report(`names the unknown source ${source}`);
  }
  const preset = query.date_preset;
  if (preset !== undefined && !PRESET_VALUE.test(preset)) report(`names the unknown date preset ${preset}`);
  const within = named.filter((source) => catalog.sources.has(source));
  const used = [...(query.fields ?? []), ...(query.key_columns ?? []), ...filterFields(query.filter)];
  const order = query.order_by?.field;
  for (const id of new Set([...used, ...(order === undefined ? [] : [order])])) {
    if (typeof id === 'string' && id.includes('.')) {
      report(`has a source prefix, which only a formula takes: ${id}`);
    } else if (used.includes(id) && !catalog.hasField(id, within)) {
      report(`names the unknown field ${id}${within.length ? ` for ${within.join(', ')}` : ''}`);
    }
  }
  if (order !== undefined && query.fields && !query.fields.includes(order)) {
    report(`has an order_by on ${order}, which is not in fields`);
  }
}

// The inputs of a definition, each in its source or in that of the whole field.
function checkDefinition(definition, source, catalog, report) {
  if (definition.mode !== undefined && !MODES.includes(definition.mode)) {
    report(`has the unknown definition mode ${definition.mode}`);
  }
  const inputs = [...(definition.fields ?? []), ...(definition.rules ?? []).map((rule) => rule.field)];
  for (const input of inputs.filter(isObject)) {
    const only = input.source ?? source;
    const id = only ? `${only}.${input.id}` : input.id;
    if (!catalog.hasField(id)) report(`names the unknown field ${id}`);
  }
  // Names in a formula: not inside quotes, not a function and not a keyword.
  const formula = (definition.formula ?? '').replace(/"[^"]*"|'[^']*'/g, ' ');
  for (const [, name, call] of formula.matchAll(/\b([A-Za-z_][\w.]*)(\s*\()?/g)) {
    if (call || FORMULA_WORDS.has(name.toLowerCase())) continue;
    const id = source && !name.includes('.') ? `${source}.${name}` : name;
    if (!catalog.hasField(id)) report(`names the unknown field ${id}`);
  }
}

// The objects of a json block: one, or one on each line.
function jsonObjects(body) {
  const parse = (text) => {
    const value = JSON.parse(text);
    if (!isObject(value)) throw new SyntaxError('not an object');
    return value;
  };
  try {
    return [parse(body)];
  } catch {
    return body.split('\n').filter((line) => line.trim()).map(parse);
  }
}

// Every json block names, after "json", the tool whose arguments it holds.
function checkBlock(tool, body, catalog, report) {
  if (tool === ANSWER_BLOCK) {
    try {
      jsonObjects(body);
    } catch {
      report('has invalid JSON in an answer block');
    }
    return;
  }
  if (tool !== DEFINITION_BLOCK && !TOOLS.has(tool)) {
    report(`has a json block that names no tool: write "json <tool>" or "json ${DEFINITION_BLOCK}"`);
    return;
  }
  let objects;
  try {
    objects = jsonObjects(body);
  } catch {
    report(`has invalid JSON in a block of ${tool}`);
    return;
  }
  for (const value of objects) {
    checkArguments(tool, value, tool === DEFINITION_BLOCK ? DEFINITION : TOOL_ARGS[tool], '', report);
    if (tool === DEFINITION_BLOCK) {
      checkDefinition(value, undefined, catalog, report);
      continue;
    }
    if (value.source !== undefined && !catalog.sources.has(value.source)) {
      report(`names the unknown source ${value.source}`);
    }
    if (isObject(value.definition)) checkDefinition(value.definition, value.source, catalog, report);
    const query = isObject(value.query) ? value.query : value;
    if (QUERY_TOOLS.has(tool) && !query.fields?.length) report(`has a ${tool} query with no fields`);
    if (value.chart !== undefined && !CHARTS.includes(value.chart)) report(`has the unknown chart ${value.chart}`);
    checkShape(query, catalog, report);
    // A task has key_columns beside its query.
    checkQuery(query === value ? query : { ...query, key_columns: value.key_columns }, catalog, report);
  }
}

// The queries that code builds, as in url.searchParams.set("fields", "a,b") or
// ?fields=a,b. A parameter that comes again starts the next query.
function codeQueries(body) {
  const names = 'fields|sources|date_preset';
  const parameter = new RegExp(`(?:["'](${names})["']\\s*,\\s*["']|[?&\\s'"](${names})=)([\\w.,]+)`, 'g');
  const queries = [{}];
  for (const [, set, inUrl, value] of body.matchAll(parameter)) {
    const name = set ?? inUrl;
    if (queries.at(-1)[name] !== undefined) queries.push({});
    queries.at(-1)[name] = name === 'date_preset' ? value : value.split(',');
  }
  return queries;
}

// The field ids that a text names in arguments, filters and query strings.
function namedFields(text) {
  const out = [];
  for (const [, list] of text.matchAll(/"(?:fields|key_columns)"\s*:\s*\[([^\]{}]*)\]/g)) {
    out.push(...[...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  }
  out.push(...[...text.matchAll(/"field"\s*:\s*"([^"]+)"/g)].map((m) => m[1]));
  const condition = new RegExp(`\\[\\s*"([\\w.]+)"\\s*,\\s*"(?:${OPERATORS})"`, 'g');
  out.push(...[...text.matchAll(condition)].map((m) => m[1]));
  for (const [, list] of text.matchAll(/[?&\s'"]fields=([\w.,]+)/g)) out.push(...list.split(','));
  return out;
}

function checkTexts(root, files, report) {
  const catalog = readCatalog(root);
  const { sources, hasField: isField } = catalog;
  const skills = new Set(skillNames(root));

  const isWord = (w) => TOOLS.has(w) || WORDS.has(w) || sources.has(w) || DATE_PRESET.test(w) || isField(w)
    // A key of an answer, such as details.reason.
    || (w.includes('.') && w.split('.').every((part) => WORDS.has(part)));

  for (const path of files.filter((f) => /^(skills|commands|agents|claude|shared)\/.*\.md$/.test(f))) {
    const text = readFileSync(join(root, path), 'utf8');
    for (const [, name] of text.matchAll(/(?<![\w/-])(adgom-[a-z0-9-]*[a-z0-9])(?![\w-])/g)) {
      if (name !== 'adgom-plugin' && !skills.has(name)) report(path, `names the missing skill ${name}`);
    }
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:|^#/.test(target)) continue;
      if (!existsSync(join(root, dirname(path), target.split('#')[0]))) report(path, `has a broken link to ${target}`);
    }
    const unknownTools = new Set();
    for (const [word] of text.matchAll(TOOL_LIKE)) {
      if (!isWord(word)) unknownTools.add(word);
    }
    for (const word of unknownTools) report(path, `names the unknown tool ${word}`);
    const found = new Set(namedFields(text).filter((id) => !isField(id)).map((id) => `names the unknown field ${id}`));
    // A fence may be indented, as under a list item.
    if (/^[ \t]*~~~/m.test(text)) found.add('has a block fenced with ~~~: use ```');
    for (const [, language, info, body] of text.matchAll(/^[ \t]*```(\w*)[ \t]*([^\n]*)\n([\s\S]*?)^[ \t]*```/gm)) {
      // A block that only looks like a call would not be checked.
      if (language !== 'json' && /^json/i.test(language)) found.add(`has a ${language} block: write the block as \`json <tool>\``);
      if (!language && !info.trim() && /^\s*[[{]/.test(body)) found.add('has an untagged block of JSON: write `json <tool>`');
      if (language === 'json') checkBlock(info.trim(), body, catalog, (what) => found.add(what));
      else for (const query of codeQueries(body)) checkQuery(query, catalog, (what) => found.add(what));
    }
    for (const what of found) report(path, what);
    // Inline code that is one plain word; fenced blocks are read above.
    const prose = text.replace(/^[ \t]*```[\s\S]*?^[ \t]*```/gm, '');
    for (const [, word] of prose.matchAll(/`((?:[a-z_]+\.)?[a-z][a-z0-9_]*)`/g)) {
      if (!isWord(word) && !unknownTools.has(word)) report(path, `names the unknown name ${word}`);
    }
  }
}

// Returns the problems, one line each. The skills of required must be there.
export function check(root, required = []) {
  const problems = [];
  const report = (path, what) => problems.push(`${path}: ${what}`);
  for (const [path, content] of planned(root)) {
    if (!isCurrent(root, path, content)) report(path, 'is out of date: run npm run build');
  }
  const files = walk(root);
  checkFiles(root, files, report);
  checkSkills(root, required, report);
  // Only the whole package: a test builds one of a few skills beside the READMEs.
  if (required.length) checkSkillCount(root, report);
  checkPointers(root, report);
  checkTexts(root, files, report);
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const problems = check(join(dirname(fileURLToPath(import.meta.url)), '..'), SKILLS);
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exit(1);
  console.log('ok');
}
