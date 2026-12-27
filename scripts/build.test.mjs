import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { build } from './build.mjs';
import { fixture, read, readJSON, skill, write } from './testutil.mjs';

const manifests = ['plugin.json', '.claude-plugin/plugin.json', '.cursor-plugin/plugin.json', 'gemini-extension.json'];

test('every manifest has the name and version of the config, and every server its URL', (t) => {
  const dir = fixture(t);
  const config = readJSON(dir, 'plugin.config.json');
  write(dir, 'plugin.config.json', JSON.stringify({ ...config, version: '9.8.7', serverUrl: 'https://example.com/' }));
  build(dir);

  for (const path of manifests) {
    const m = readJSON(dir, path);
    assert.equal(m.name, 'adgom', path);
    assert.equal(m.version, '9.8.7', path);
  }
  assert.equal(readJSON(dir, '.claude-plugin/marketplace.json').metadata.version, '9.8.7');
  for (const path of ['mcp.json', '.mcp.json', '.cursor-plugin/mcp.json']) {
    assert.equal(readJSON(dir, path).mcpServers.adgom.url, 'https://example.com/', path);
  }
  assert.equal(readJSON(dir, 'gemini-extension.json').mcpServers.adgom.httpUrl, 'https://example.com/');
});

test('each client gets the server in its own format', (t) => {
  const dir = fixture(t);
  build(dir);

  assert.equal(readJSON(dir, 'plugin.json').$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.equal(readJSON(dir, 'mcp.json').$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
  assert.equal(readJSON(dir, 'mcp.json').mcpServers.adgom.type, 'streamable-http');
  assert.equal(readJSON(dir, '.mcp.json').mcpServers.adgom.type, 'http');
  assert.equal(readJSON(dir, '.cursor-plugin/plugin.json').mcpServers, './.cursor-plugin/mcp.json');
  assert.deepEqual(Object.keys(readJSON(dir, '.cursor-plugin/mcp.json').mcpServers.adgom), ['url']);
  assert.equal(readJSON(dir, '.claude-plugin/marketplace.json').plugins[0].source, './');
});

test('the Claude manifest links the privacy policy and the terms', (t) => {
  const dir = fixture(t);
  build(dir);
  const m = readJSON(dir, '.claude-plugin/plugin.json');
  assert.equal(m.privacyPolicyUrl, 'https://adgom.co/en/privacy/');
  assert.equal(m.termsOfServiceUrl, 'https://adgom.co/en/terms/');
});

test('plugin.json holds only fields of Agent Plugins 1.0', (t) => {
  const dir = fixture(t);
  build(dir);
  const allowed = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];
  for (const key of Object.keys(readJSON(dir, 'plugin.json'))) assert.ok(allowed.includes(key), key);
});

test('copies the shared rules into every skill', (t) => {
  const dir = fixture(t);
  write(dir, 'skills/adgom-connect/SKILL.md', skill('adgom-connect'));
  write(dir, 'skills/adgom-insights/SKILL.md', skill('adgom-insights'));
  build(dir);

  const rules = read(dir, 'shared/rules.md').trim();
  assert.ok(read(dir, 'skills/adgom-connect/SKILL.md').includes(`<!-- rules:start -->\n${rules}\n<!-- rules:end -->`));
  assert.ok(read(dir, 'skills/adgom-insights/SKILL.md').includes(`<!-- rules:start -->\n${rules}\n<!-- rules:end -->`));
});

test('the shared rules have at most 25 lines and name the change codes', (t) => {
  const rules = read(fixture(t), 'shared/rules.md');
  assert.ok(rules.trim().split('\n').length <= 25);
  for (const code of [
    'outcome_unknown', 'not_allowed', 'confirmation_invalid', 'confirmation_stale', 'mixed_currencies',
    'rate_limited', 'subscription_required',
  ]) {
    assert.ok(rules.includes(code), code);
  }
});

test('a second build changes nothing', (t) => {
  const dir = fixture(t);
  write(dir, 'skills/adgom-connect/SKILL.md', skill('adgom-connect'));
  assert.ok(build(dir).length > 0);
  const before = statSync(join(dir, 'plugin.json')).mtimeMs;
  assert.deepEqual(build(dir), []);
  assert.equal(statSync(join(dir, 'plugin.json')).mtimeMs, before);
});
