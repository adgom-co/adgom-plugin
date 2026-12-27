import assert from 'node:assert/strict';
import { chmodSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { build } from './build.mjs';
import { check } from './check.mjs';
import { fixture, read, readJSON, skill, write } from './testutil.mjs';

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

test('fails for a changed manifest', (t) => {
  const dir = pkg(t);
  write(dir, '.mcp.json', JSON.stringify({ ...readJSON(dir, '.mcp.json'), mcpServers: {} }));
  fails(dir, /\.mcp\.json.*out of date/);
});

test('fails for a wrong field id, wherever it is named', (t) => {
  for (const body of [
    'Ask for `spendd`.',
    '`{"fields": ["campaign_name", "spendd"]}`',
    '```json\n{"order_by": {"field": "spendd"}}\n```',
    '```json\n{"filter": [["spendd", "gt", 0]]}\n```',
    'Read `facebook_ads.spendd`.',
    '```sh\ncurl "https://api.adgom.co/v1/query?fields=date,spendd"\n```',
  ]) {
    fails(pkg(t, body), /unknown (field|name).*spendd/);
  }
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
