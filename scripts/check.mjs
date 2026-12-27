// Fails when the package is not what it should be: generated files out of date,
// a skill that names a tool or field that does not exist, a broken link, or a
// file that must not be published.
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { isCurrent, planned, RULES_END, RULES_HOME, RULES_START, skillNames } from './build.mjs';

const MAX_FILES = 512;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_SKILLS = 33;
const MAX_SKILL_LINES = 200;
const SECTIONS = ['## When to use', '## Steps', '## Answer', '## Limits'];

// The tools of the AdGom MCP server.
const TOOLS = new Set(`
  get_sources get_accounts get_fields get_data show_report get_saved_queries get_destination_tasks
  get_destinations preview_custom_field get_change_history get_plan get_connect_url create_custom_field
  create_destination_task run_destination_task pause_destination_task resume_destination_task
  select_accounts deselect_accounts`.trim().split(/\s+/));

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
  position status accounts_after max_custom_fields sync_interval_minutes max_accounts backfill_days
  max_tasks true false api_key format data json csv not_read agk_ adgom`.trim().split(/\s+/));

const DATE_PRESET = /^(last_(\d+|n)(d|dt|w|m)|this_(month|quarter|year)t?)$/i;
const TOOL_LIKE = /\b(?:get|show|create|run|pause|resume|select|deselect|preview|delete|update|list|set|add|remove|enable|disable)_[a-z0-9_]+/g;
const OPERATORS = 'eq|neq|gt|gte|lt|lte|in|contains|ncontains|null|notnull';

function walk(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === '.git' || e.name === 'node_modules') return [];
    const path = join(dir, e.name);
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

function checkSkills(root, report) {
  const names = skillNames(root);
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
    if (name === RULES_HOME) {
      if (!text.includes('\n## Rules\n')) report(path, 'lacks the section ## Rules');
    } else if (!text.includes(RULES_START) || text.indexOf(RULES_END) < text.indexOf(RULES_START)) {
      report(path, 'lacks the markers of the rules block');
    }
  }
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
  const catalog = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'));
  const sources = new Set(catalog.sources.map((s) => s.id));
  const fields = new Set(catalog.sources.flatMap((s) => s.fields.map((f) => f.id)));
  const skills = new Set(skillNames(root));

  // A field, a custom field or a field of one source.
  const isField = (id) => {
    const [first, second] = id.split('.');
    if (second !== undefined) return sources.has(first) && fields.has(second);
    return fields.has(id) || id.startsWith('cf_');
  };
  const isWord = (w) => TOOLS.has(w) || WORDS.has(w) || sources.has(w) || DATE_PRESET.test(w) || isField(w)
    // A key of an answer, such as details.reason.
    || (w.includes('.') && w.split('.').every((part) => WORDS.has(part)));

  for (const path of files.filter((f) => /^(skills|commands|agents|shared)\/.*\.md$/.test(f))) {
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
    for (const id of new Set(namedFields(text))) {
      if (!isField(id)) report(path, `names the unknown field ${id}`);
    }
    // Inline code that is one plain word; fenced blocks are read above.
    const prose = text.replace(/^```[\s\S]*?^```/gm, '');
    for (const [, word] of prose.matchAll(/`((?:[a-z_]+\.)?[a-z][a-z0-9_]*)`/g)) {
      if (!isWord(word) && !unknownTools.has(word)) report(path, `names the unknown name ${word}`);
    }
  }
}

// Returns the problems, one line each.
export function check(root) {
  const problems = [];
  const report = (path, what) => problems.push(`${path}: ${what}`);
  for (const [path, content] of planned(root)) {
    if (!isCurrent(root, path, content)) report(path, 'is out of date: run npm run build');
  }
  const files = walk(root);
  checkFiles(root, files, report);
  checkSkills(root, report);
  checkTexts(root, files, report);
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const problems = check(join(dirname(fileURLToPath(import.meta.url)), '..'));
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exit(1);
  console.log('ok');
}
