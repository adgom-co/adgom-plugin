// Writes every client's manifest from plugin.config.json, and copies
// shared/rules.md into the skills.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RULES_START = '<!-- rules:start -->';
export const RULES_END = '<!-- rules:end -->';

const schema = 'https://agent-plugins.org/schemas/1.0.0';

// Claude's agents sit outside agents/, which Gemini CLI reads with another format.
export const AGENTS_DIR = 'claude/agents';

export function agentFiles(root) {
  const dir = join(root, AGENTS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith('.md')).sort().map((name) => `${AGENTS_DIR}/${name}`);
}

function manifests(c, agents) {
  const { name, displayName, version, description, author, homepage, repository, license, keywords, serverUrl } = c;
  const { privacyPolicyUrl, termsOfServiceUrl } = c;
  const about = { homepage, repository, license, keywords };
  const server = (entry) => ({ mcpServers: { [name]: entry } });
  return {
    // Agent Plugins 1.0: Codex, ChatGPT and Copilot CLI. Its fields are closed.
    'plugin.json': { $schema: `${schema}/plugin.schema.json`, name, version, description, author, ...about },
    'mcp.json': { $schema: `${schema}/mcp.schema.json`, ...server({ type: 'streamable-http', url: serverUrl }) },
    '.claude-plugin/plugin.json': {
      name, displayName, version, description, author, ...about, icon: './assets/icon.png',
      privacyPolicyUrl, termsOfServiceUrl,
      ...(agents.length ? { agents: agents.map((path) => `./${path}`) } : {}),
    },
    '.claude-plugin/marketplace.json': {
      name,
      owner: { name: author.name },
      metadata: { description, version },
      plugins: [{ name, source: './', description }],
    },
    '.mcp.json': server({ type: 'http', url: serverUrl }),
    // Cursor's manifest takes no url for the author.
    '.cursor-plugin/plugin.json': {
      name, displayName, version, description, author: { name: author.name }, ...about,
      logo: 'assets/icon.png',
      mcpServers: './.cursor-plugin/mcp.json',
    },
    // Cursor reads the transport from the url; its own file has neither $schema nor type.
    '.cursor-plugin/mcp.json': server({ url: serverUrl }),
    'gemini-extension.json': { name, version, description, ...server({ httpUrl: serverUrl }) },
  };
}

export function skillNames(root) {
  const dir = join(root, 'skills');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

// The text with the rules between the markers, or unchanged without them.
function withRules(text, rules) {
  const start = text.indexOf(RULES_START);
  const end = text.indexOf(RULES_END);
  if (start < 0 || end < start) return text;
  return `${text.slice(0, start)}${RULES_START}\n${rules}\n${text.slice(end)}`;
}

// Every file that the build owns, with the content it should have.
export function planned(root) {
  const config = JSON.parse(readFileSync(join(root, 'plugin.config.json'), 'utf8'));
  const out = new Map();
  for (const [path, value] of Object.entries(manifests(config, agentFiles(root)))) {
    out.set(path, `${JSON.stringify(value, null, 2)}\n`);
  }
  const rules = readFileSync(join(root, 'shared', 'rules.md'), 'utf8').trim();
  for (const name of skillNames(root)) {
    const path = `skills/${name}/SKILL.md`;
    if (!existsSync(join(root, path))) continue;
    out.set(path, withRules(readFileSync(join(root, path), 'utf8'), rules));
  }
  return out;
}

export function isCurrent(root, path, content) {
  return existsSync(join(root, path)) && readFileSync(join(root, path), 'utf8') === content;
}

// Returns the paths that it wrote.
export function build(root) {
  const written = [];
  for (const [path, content] of planned(root)) {
    if (isCurrent(root, path, content)) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
    written.push(path);
  }
  return written;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const written = build(join(dirname(fileURLToPath(import.meta.url)), '..'));
  console.log(written.length ? `written:\n${written.join('\n')}` : 'nothing to write');
}
