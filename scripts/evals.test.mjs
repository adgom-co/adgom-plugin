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

test('refuses money of several currencies without account_currency, as the server does', () => {
  const { call } = client();
  for (const args of [{ fields: ['spend'] }, { fields: ['campaign_id', 'clicks'], filter: ['spend', 'gt', 0] }]) {
    const out = call('get_data', { ...args, date_preset: 'last_30d' });
    assert.equal(out.code, 'incompatible_fields');
    assert.deepEqual(out.details, { field: 'spend', reason: 'mixed_currencies', add_field: 'account_currency' });
  }
  assert.equal(call('get_data', { fields: ['clicks'] }).isError, false);
});

test('keeps currencies apart, and warns only when it ranks their money', () => {
  const { call } = client();
  const out = call('get_data', { fields: ['account_currency', 'spend'], date_preset: 'last_30d', totals: true });
  assert.equal(out.totals[1], null);
  assert.deepEqual(out.warnings, []);
  assert.equal(out.data_through, '2026-03-09');
  const ranked = call('get_data', { fields: ['account_currency', 'spend'], order_by: { field: 'spend' } });
  assert.ok(ranked.warnings.some((w) => w.code === 'mixed_currencies'));
});

test('gives the plan statuses and sync times that the server has', () => {
  const { call } = client();
  assert.equal(call('get_plan').status, 'active');
  assert.equal(client({ plan_ended: true }).call('get_plan').status, 'expired');
  const synced = call('get_accounts').accounts.map((a) => a.last_synced_at).sort();
  assert.equal(call('get_data', { fields: ['account_currency', 'spend'] }).last_synced_at, synced[0]);
  assert.equal(call('get_data', { fields: ['spend'], sources: ['google_ads'] }).last_synced_at, synced[1]);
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
  assert.equal(call('get_plan').status, 'expired');
});

test('lists only the tools that it has', () => {
  const list = (more) => client(more).server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).result.tools.map((t) => t.name);
  assert.equal(list().length, 22);
  assert.ok(!list({ without_tools: ['show_report'] }).includes('show_report'));
});

const budget = (amount, more = {}) => ({ source: 'google_ads', account: '1', action: 'set_campaign_budget', params: { campaign_id: '11', amount, currency: 'VND', ...more } });
const ads = () => [{ account: 'v', type: 'campaign', id: '11', name: 'A', status: 'enabled', daily_budget: 100000 }];

test('previews a change of ads, makes it on the second call, and remembers it', () => {
  const { call } = client({ ads: ads() });
  const preview = call('execute_action', { changes: [budget(250000)] });
  assert.equal(preview.status, 'confirmation_required');
  assert.deepEqual(preview.preview.changes[0].values[0], { field: 'daily_budget', before: '100000', after: '250000', currency: 'VND', change_percent: 150 });
  assert.deepEqual(preview.preview.changes[0].warnings, ['large_increase']);
  assert.equal(call('get_action_history').changes.length, 0);
  const made = call('execute_action', { changes: [budget(250000)], confirmation_token: preview.confirmation_token });
  assert.equal(made.status, 'done');
  assert.deepEqual(call('get_action_history').changes[0].before, { daily_budget: '100000' });
  assert.equal(call('execute_action', { changes: [budget(250000)], confirmation_token: preview.confirmation_token }).code, 'outcome_unknown');
});

test('pauses at once, and reports what failed or is not known', () => {
  const pause = { source: 'google_ads', account: '1', action: 'pause_campaign', params: { campaign_id: '11' } };
  assert.equal(client({ ads: ads() }).call('execute_action', { changes: [pause] }).status, 'done');
  const { call } = client({ ads: ads(), change_outcome: { 11: 'unknown' } });
  const answer = call('execute_action', { changes: [pause] });
  assert.equal(answer.status, 'partial');
  assert.equal(answer.results[0].status, 'unknown');
});

test('refuses a change of ads as the server does', () => {
  const { call } = client({ ads: ads() });
  assert.equal(call('execute_action', { changes: [budget(2000000)] }).code, 'change_too_large');
  assert.equal(call('execute_action', { changes: [budget(5, { currency: 'USD' })] }).code, 'currency_mismatch');
  assert.equal(call('execute_action', { changes: [budget(5, { amount_micros: 5 })] }).code, 'invalid_parameter');
  const denied = client({ ads: ads(), ads_denied: 'not_allowed', read_only: false });
  assert.equal(denied.call('list_actions', { source: 'google_ads' }).actions[0].usable, false);
  assert.match(denied.call('execute_action', { changes: [budget(5)] }).details.url, /connected-apps/);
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

test('cases use the campaign types of the server', () => {
  for (const name of readdirSync(join(root, 'evals', 'cases'))) {
    for (const row of loadCase(join(root, 'evals', 'cases', name), today).server.rows) {
      const type = row.dims?.campaign_type;
      if (type !== undefined) assert.ok(['auction', 'gmv_max_product', 'gmv_max_live'].includes(type), `${name}: ${type}`);
    }
  }
});

// A case or a mutation that no longer fits the skills would only be noticed
// when somebody pays for a run.
test('every case loads, and every mutation still finds its text', () => {
  const names = readdirSync(join(root, 'evals', 'cases')).filter((n) => n.endsWith('.json'));
  assert.equal(names.length, 23);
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
