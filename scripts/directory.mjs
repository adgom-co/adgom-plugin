// Writes the package that Anthropic's plugin directory takes into an empty
// folder. The directory accepts no script from an organization that it has not
// verified, so this is the Claude part alone. It is published on the branch
// claude-directory, which the directory follows.
//
//   node scripts/directory.mjs <folder>
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const ICON = '.claude-plugin/icon.png';

export function writeDirectoryPackage(out) {
  mkdirSync(join(out, '.claude-plugin'), { recursive: true });
  const manifest = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'));
  writeFileSync(join(out, '.claude-plugin/plugin.json'), `${JSON.stringify({ ...manifest, icon: `./${ICON}` }, null, 2)}\n`);
  for (const [from, to] of [['.mcp.json'], ['skills'], ['commands'], ['claude/agents'], ['LICENSE'],
    ['assets/icon.png', ICON], ['shared/directory-readme.md', 'README.md']]) {
    cpSync(join(root, from), join(out, to ?? from), { recursive: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const out = process.argv[2];
  if (!out) throw new Error('usage: node scripts/directory.mjs <folder>');
  writeDirectoryPackage(out);
}
