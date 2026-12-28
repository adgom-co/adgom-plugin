import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { writeDirectoryPackage } from './directory.mjs';

test('the directory package holds text and images only, and what its manifest names', (t) => {
  const out = mkdtempSync(join(tmpdir(), 'adgom-directory-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  writeDirectoryPackage(out);
  const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name);
  assert.deepEqual(files.filter((name) => !/(\.(md|json|png)|^LICENSE)$/.test(name)), []);
  assert.equal(files.includes('package.json'), false);
  const manifest = JSON.parse(readFileSync(join(out, '.claude-plugin/plugin.json'), 'utf8'));
  for (const path of [manifest.icon, ...manifest.agents]) assert.ok(existsSync(join(out, path)), path);
});
