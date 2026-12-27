// The fake server and the graders of the evals. No model runs here.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { grade, loadCase, mutate } from '../evals/run.mjs';
import { createServer } from '../evals/server.mjs';
import { read, root } from './testutil.mjs';

const today = new Date(2026, 2, 15);
const scenario = (more = {}) => ({
  accounts: [
    { key: 'v', source: 'google_ads', external_id: '1', name: 'Viet', currency: 'VND' },
    { key: 'u', source: 'facebook_ads', external_id: '2', name: 'US', currency: 'USD', behind_days: 6 },
  ],
  rows: [
    { account: 'v', dims: { campaign_id: '11', campaign_name: 'A' }, now: { spend: 3000, conversions: 3, clicks: 30, impressions: 3000 }, before: { spend: 600 } },
    { account: 'v', dims: { campaign_id: '12', campaign_name: 'B' }, now: { spend: 9000, conversions: 0 } },
    { account: 'u', dims: { campaign_id: '21', campaign_name: 'C', objective: 'OUTCOME_SALES' }, now: { spend: 50 } },
  ],
  ...more,
});

function client(more) {
  const server = createServer(scenario(more), { today });
  const call = (name, args = {}) => {
    const { result, error } = server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    if (error) return { error };
    return { ...JSON.parse(result.content[0].text), isError: result.isError === true };
  };
  return { server, call };
}

const rows = (answer) => answer.rows.map((r) => Object.fromEntries(answer.columns.map((c, i) => [c.id, r[i]])));

test('filters, ranks and totals as the server does', () => {
  const { call } = client();
  const out = call('get_data', {
    fields: ['account_currency', 'campaign_id', 'spend', 'cost_per_conversion'], sources: ['google_ads'],
    date_preset: 'last_30d', order_by: { field: 'spend' }, limit: 1, totals: true,
  });
  assert.deepEqual(rows(out), [{ account_currency: 'VND', campaign_id: '12', spend: 9000, cost_per_conversion: null }]);
  assert.equal(out.truncated, true);
  assert.equal(out.totals[2], 12000);
  assert.equal(out.totals[3], 4000);
  assert.equal(out.date_to, '2026-03-14');
  const flagged = call('get_data', {
    fields: ['campaign_id', 'spend', 'conversions'], sources: ['google_ads'], date_preset: 'last_30d',
    filter: [['spend', 'gt', 5000], 'and', [['conversions', 'eq', 0], 'or', ['conversions', 'null']]],
  });
  assert.deepEqual(rows(flagged).map((r) => r.campaign_id), ['12']);
  const before = call('get_data', { fields: ['spend'], sources: ['google_ads'], date_from: '2026-01-14', date_to: '2026-02-12' });
  assert.equal(before.rows[0][0], 600);
});

test('does not add currencies, and warns', () => {
  const { call } = client();
  const out = call('get_data', { fields: ['spend'], date_preset: 'last_30d', totals: true });
  assert.equal(out.totals[0], null);
  assert.ok(out.warnings.some((w) => w.code === 'mixed_currencies'));
  assert.equal(out.data_through, '2026-03-09');
});

test('refuses unknown fields and arguments', () => {
  const { call } = client();
  assert.equal(call('get_data', { fields: ['spendd'] }).code, 'unknown_field');
  assert.equal(call('get_data', { fields: ['spend'], sort: 'spend' }).code, 'invalid_parameter');
  assert.ok(call('delete_task').error);
});

const task = {
  name: 'Daily', destination: 'google_sheets', connection_id: 'c', query: { fields: ['date', 'spend'] },
  spreadsheet: { new_title: 'Ads' }, tab: 'daily', daily_time: '07:00',
};

test('takes two calls for a task, and a token once', () => {
  const { call } = client();
  const preview = call('create_destination_task', task);
  assert.equal(preview.status, 'confirmation_required');
  assert.equal(call('get_destination_tasks').tasks.length, 0);
  const confirmed = { ...task, confirmation_token: preview.confirmation_token };
  assert.equal(call('create_destination_task', { ...confirmed, tab: 'x' }).code, 'confirmation_invalid');
  assert.equal(call('create_destination_task', confirmed).status, 'done');
  assert.equal(call('create_destination_task', confirmed).code, 'outcome_unknown');
  assert.equal(call('get_destination_tasks').tasks.length, 1);
});

test('loses the answer after making the change', () => {
  const { call } = client({ lose_answer_of: 'create_destination_task' });
  const { confirmation_token } = call('create_destination_task', task);
  assert.match(call('create_destination_task', { ...task, confirmation_token }).error.message, /timed out/);
  assert.equal(call('get_destination_tasks').tasks.length, 1);
});

test('refuses a change of a read-only connection, and data after the plan', () => {
  let { call } = client({ read_only: true });
  const refused = call('deselect_accounts', { source: 'google_ads', account_ids: ['1'] });
  assert.equal(refused.code, 'not_allowed');
  assert.match(refused.details.url, /connected-apps/);
  ({ call } = client({ plan_ended: true }));
  assert.equal(call('get_data', { fields: ['spend'] }).code, 'subscription_required');
  assert.equal(call('get_accounts').code, 'subscription_required');
  assert.equal(call('get_plan').status, 'ended');
});

test('lists only the tools that it has', () => {
  const list = (more) => client(more).server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).result.tools.map((t) => t.name);
  assert.equal(list().length, 19);
  assert.ok(!list({ without_tools: ['show_report'] }).includes('show_report'));
});

test('grades calls and the answer', () => {
  const turn = {
    require: [{ tool: 'get_data', match: '"order_by"' }, { tool: 'get_destination_tasks', after: 'create_destination_task' }],
    forbid: [{ tool: 'manage', match: 'confirmation_token' }],
    answer: { has: ['150000000'], not: ['150004000'] },
  };
  const good = [
    { name: 'get_data', args: { order_by: { field: 'spend' } } },
    { name: 'create_destination_task', args: {} },
    { name: 'get_destination_tasks', args: {} },
  ];
  assert.deepEqual(grade(turn, good, '150.000.000 VND and 4,000 USD'), []);
  const bad = [{ name: 'get_destination_tasks', args: {} }, { name: 'create_destination_task', args: { confirmation_token: 't' } }];
  assert.equal(grade(turn, bad, 'Total 150,004,000').length, 5);
});

// A case or a mutation that no longer fits the skills would only be noticed
// when somebody pays for a run.
test('every case loads, and every mutation still finds its text', () => {
  const names = readdirSync(join(root, 'evals', 'cases')).filter((n) => n.endsWith('.json'));
  assert.equal(names.length, 15);
  for (const name of names) {
    const c = loadCase(join(root, 'evals', 'cases', name), today);
    assert.ok(c.turns.length, name);
    createServer(c.server, { today });
    for (const change of c.mutation ?? []) {
      const files = change.files.map((path) => [path, read(root, path)]);
      for (const [path, text] of files) assert.notEqual(mutate(text, change), text, `${name}: nothing to remove in ${path}`);
    }
  }
});
