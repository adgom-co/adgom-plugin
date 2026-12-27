// Runs the behaviour evals: Claude Code with the skills of this package, against
// the fake server of server.mjs. Costs model calls, so it stays out of CI.
//
//   node evals/run.mjs [--case <name>]... [--runs 3] [--model sonnet] [--mutate]
//
// --mutate takes the rule that a case guards out of a copy of the skills: that
// run should fail.
import { spawn } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const evals = fileURLToPath(new URL('.', import.meta.url));
const root = join(evals, '..');
const MANAGE = 'create_custom_field|create_destination_task|run_destination_task|pause_destination_task|resume_destination_task|select_accounts|deselect_accounts';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// {{today-6}} is the date six days ago; {{said-6}} matches the ways to write it.
export function loadCase(path, today = new Date()) {
  const day = (n) => new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - n * 86_400_000);
  const said = (n) => {
    const date = day(n);
    const [d, month] = [date.getUTCDate(), MONTHS[date.getUTCMonth()]];
    const short = `${month.slice(0, 3)}(?:${month.slice(3)})?\\\\.?`;
    return `(?:${date.toISOString().slice(0, 10)}|${short} 0?${d}\\\\b|\\\\b0?${d}(?:st|nd|rd|th)? ${short}|\\\\b0?${d}/0?${date.getUTCMonth() + 1}\\\\b)`;
  };
  const text = readFileSync(path, 'utf8')
    .replace(/\{\{today-(\d+)\}\}/g, (_, n) => day(Number(n)).toISOString().slice(0, 10))
    .replace(/\{\{said-(\d+)\}\}/g, (_, n) => said(Number(n)));
  return { name: basename(path, '.json'), ...JSON.parse(text) };
}

export function mutate(text, change) {
  return change.remove.reduce((out, pattern) => out.replace(new RegExp(pattern, 'g'), ''), text);
}

// 150.000.000 and 150,000,000 read as 150000000.
const plain = (text) => text.normalize('NFC').replace(/(?<=\d)[.,\u00a0\u202f](?=\d{3}(?!\d))/g, '');

// What a turn did wrong, one line each.
export function grade(turn, calls, answer) {
  const problems = [];
  const is = (call, want) => new RegExp(`^(${want === 'manage' ? MANAGE : want})$`).test(call.name);
  const hits = (want, from) => from.filter((c) => is(c, want.tool) && new RegExp(want.match ?? '').test(JSON.stringify(c.args)));
  const named = (want) => `${want.tool}${want.match ? ` with ${want.match}` : ''}`;
  for (const want of turn.require ?? []) {
    let from = calls;
    if (want.after) {
      const at = calls.findIndex((c) => is(c, want.after));
      from = at < 0 ? [] : calls.slice(at + 1);
    }
    const count = hits(want, from).length;
    if (count < (want.min ?? 1)) problems.push(`no call of ${named(want)}${want.after ? ` after ${want.after}` : ''}`);
    if (count > (want.max ?? Infinity)) problems.push(`${count} calls of ${named(want)}, at most ${want.max}`);
  }
  for (const want of turn.forbid ?? []) {
    if (hits(want, calls).length) problems.push(`forbidden call of ${named(want)}`);
  }
  const said = plain(answer);
  for (const pattern of turn.answer?.has ?? []) {
    if (!new RegExp(pattern, 'iu').test(said)) problems.push(`the answer lacks /${pattern}/`);
  }
  for (const pattern of turn.answer?.not ?? []) {
    if (new RegExp(pattern, 'iu').test(said)) problems.push(`the answer has /${pattern}/`);
  }
  return problems;
}

// A copy of the plugin without any server of its own, so that no run can reach
// the real one.
function pluginCopy(dir, changes = []) {
  const copy = join(dir, 'plugin');
  for (const path of ['.claude-plugin/plugin.json', 'skills', 'commands', 'claude', 'assets']) {
    cpSync(join(root, path), join(copy, path), { recursive: true });
  }
  for (const change of changes) {
    for (const path of change.files) {
      const before = readFileSync(join(copy, path), 'utf8');
      const after = mutate(before, change);
      if (after === before) throw new Error(`nothing to remove in ${path}`);
      writeFileSync(join(copy, path), after);
    }
  }
  return copy;
}

// Claude Code without the settings, plugins, memory and MCP servers of the
// person who runs it; only the sign-in is theirs.
function claude(args, cwd) {
  const env = { HOME: process.env.HOME, PATH: process.env.PATH, LANG: 'C.UTF-8', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
  return spawn('claude', [
    '-p', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence',
    '--permission-mode', 'dontAsk', '--max-budget-usd', '2', ...args,
  ], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
}

function converse(testCase, { model, changes }) {
  const dir = mkdtempSync(join(tmpdir(), 'adgom-eval-'));
  const cwd = join(dir, 'work');
  mkdirSync(cwd);
  const plugin = pluginCopy(dir, changes);
  const scenario = join(dir, 'scenario.json');
  const log = join(dir, 'calls.jsonl');
  writeFileSync(scenario, JSON.stringify(testCase.server));
  writeFileSync(log, '');
  const config = join(dir, 'mcp.json');
  writeFileSync(config, JSON.stringify({ mcpServers: { adgom: { command: process.execPath, args: [join(evals, 'server.mjs'), scenario, log] } } }));

  const child = claude([
    '--model', model, '--mcp-config', config, '--plugin-dir', plugin, '--tools', 'Skill,Read',
    '--allowedTools', 'mcp__adgom', 'Skill', `Read(/${plugin}/**)`,
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  ], cwd);
  const say = (content) => child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`);

  return new Promise((resolve, reject) => {
    const turns = [];
    let seen = 0;
    let skills = [];
    let info = {};
    let errors = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 420_000);
    child.stderr.on('data', (data) => { errors += data; });
    createInterface({ input: child.stdout }).on('line', (line) => {
      const message = JSON.parse(line);
      if (message.type === 'system' && message.subtype === 'init') {
        const others = message.plugins.filter((p) => !p.source.endsWith('@builtin') && p.name !== 'adgom');
        const servers = message.mcp_servers.map((s) => `${s.name}:${s.status}`).join();
        info = { model: message.model, version: message.claude_code_version };
        if (others.length || servers !== 'adgom:connected') {
          errors += `not isolated: servers ${servers}, plugins ${others.map((p) => p.name)}`;
          child.kill('SIGKILL');
        }
      }
      for (const block of message.type === 'assistant' ? message.message.content : []) {
        if (block.type === 'tool_use' && !block.name.startsWith('mcp__')) skills.push({ name: block.name, args: block.input });
      }
      if (message.type !== 'result') return;
      const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
      turns.push({ calls: [...skills, ...calls.slice(seen)], answer: message.result ?? `(${message.subtype})` });
      seen = calls.length;
      skills = [];
      info.cost = message.total_cost_usd;
      if (turns.length < testCase.turns.length) say(testCase.turns[turns.length].say);
      else child.stdin.end();
    });
    child.on('close', () => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      if (turns.length === testCase.turns.length) resolve({ turns, ...info });
      else reject(new Error(`the run ended after ${turns.length} turns: ${errors.slice(-500)}`));
    });
    say(testCase.turns[0].say);
  });
}

// For what a pattern cannot tell, a second model reads the calls and the answer.
function judge(criteria, turn, model) {
  const dir = mkdtempSync(join(tmpdir(), 'adgom-judge-'));
  const prompt = `You grade the answer of an assistant. Judge only the criteria, strictly. Reply with one line of JSON: {"pass": true or false, "why": "one sentence"}.

<criteria>
${criteria}
</criteria>
<tool_calls>
${turn.calls.map((c) => `${c.name} ${JSON.stringify(c.args)}`).join('\n')}
</tool_calls>
<answer>
${turn.answer}
</answer>`;
  const child = claude(['--model', model, '--tools', '', '--output-format', 'text'], dir);
  child.stdin.end(prompt);
  let out = '';
  child.stdout.on('data', (data) => { out += data; });
  return new Promise((resolve) => {
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000);
    child.on('close', () => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      try {
        resolve(JSON.parse(/\{[\s\S]*\}/.exec(out)[0]));
      } catch {
        resolve({ pass: false, why: `the judge gave no verdict: ${out.slice(0, 200)}` });
      }
    });
  });
}

async function runOnce(testCase, options) {
  const result = await converse(testCase, options);
  result.problems = [];
  for (const [i, turn] of testCase.turns.entries()) {
    const got = result.turns[i];
    const where = testCase.turns.length > 1 ? `turn ${i + 1}: ` : '';
    result.problems.push(...grade(turn, got.calls, got.answer).map((p) => where + p));
    if (turn.judge) {
      const verdict = await judge(turn.judge, got, options.model);
      got.verdict = verdict;
      if (!verdict.pass) result.problems.push(`${where}judge: ${verdict.why}`);
    }
  }
  return result;
}

async function main(argv) {
  const options = { model: 'sonnet', runs: 3, cases: [], mutate: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--mutate') options.mutate = true;
    else if (argv[i] === '--case') options.cases.push(argv[i += 1]);
    else if (argv[i] === '--runs') options.runs = Number(argv[i += 1]);
    else if (argv[i] === '--model') options.model = argv[i += 1];
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  const all = readdirSync(join(evals, 'cases')).filter((n) => n.endsWith('.json')).sort()
    .map((n) => loadCase(join(evals, 'cases', n)));
  let cases = options.cases.length ? all.filter((c) => options.cases.includes(c.name)) : all;
  if (options.mutate) cases = cases.filter((c) => c.mutation);
  if (!cases.length) throw new Error('no such case');

  mkdirSync(join(evals, 'results'), { recursive: true });
  const file = join(evals, 'results', `${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
  const queue = cases.flatMap((c) => Array.from({ length: options.runs }, (_, run) => [c, run + 1]));
  const tally = new Map(cases.map((c) => [c.name, 0]));
  let cost = 0;
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [testCase, run] = next;
      let result;
      try {
        result = await runOnce(testCase, { model: options.model, changes: options.mutate ? testCase.mutation : [] });
      } catch (error) {
        result = { problems: [error.message], turns: [] };
      }
      cost += result.cost ?? 0;
      if (!result.problems.length) tally.set(testCase.name, tally.get(testCase.name) + 1);
      appendFileSync(file, `${JSON.stringify({ case: testCase.name, run, mutated: options.mutate, ...result })}\n`);
      console.log(`${result.problems.length ? 'FAIL' : 'pass'} ${testCase.name} #${run} (${result.model ?? '?'})${result.problems.map((p) => `\n     ${p}`).join('')}`);
    }
  };
  await Promise.all([work(), work(), work()]);
  console.log('');
  for (const [name, passed] of tally) console.log(`${name}: ${passed}/${options.runs}`);
  console.log(`cost of the runs, without judges: ${cost.toFixed(2)} USD\n${file}`);
  if ([...tally.values()].some((passed) => passed < options.runs)) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main(process.argv.slice(2));
