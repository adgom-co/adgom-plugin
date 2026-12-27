// Copies the package to a temporary folder, so that a test can change it.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function fixture(t, { skills = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'adgom-plugin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of ['plugin.config.json', 'catalog.json', 'shared']) {
    cpSync(join(root, path), join(dir, path), { recursive: true });
  }
  if (skills && existsSync(join(root, 'skills'))) {
    cpSync(join(root, 'skills'), join(dir, 'skills'), { recursive: true });
  }
  return dir;
}

export const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
export const readJSON = (dir, path) => JSON.parse(read(dir, path));

export function write(dir, path, text) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

export function skill(name, body = '', description = 'Use for tests.') {
  return `---
name: ${name}
description: "${description}"
---

# ${name}

## When to use

Tests.

## Steps

${body}

## Answer

Short.

## Limits

None.

## Rules

<!-- rules:start -->
<!-- rules:end -->
`;
}
