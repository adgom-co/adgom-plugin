# AdGom plugin

[AdGom](https://adgom.co/) gathers your advertising, social and web analytics data. This plugin gives your AI assistant the AdGom MCP server and teaches it to use it well: campaign reports, connected accounts, custom fields and scheduled exports, in English or Vietnamese.

It works with Claude, Codex and ChatGPT, GitHub Copilot CLI, Cursor and Gemini CLI. It holds instructions and connection settings only: no key, no hook and no program that runs on your machine.

## Install

You need an AdGom account.

| Client | Command |
|---|---|
| Claude Code | `/plugin marketplace add adgom-co/adgom-plugin`, then `/plugin install adgom@adgom` |
| Codex | `codex plugin marketplace add adgom-co/adgom-plugin`, then install AdGom from the plugin list |
| GitHub Copilot CLI | `copilot plugin marketplace add adgom-co/adgom-plugin`, then `copilot plugin install adgom@adgom` |
| Gemini CLI | `gemini extensions install https://github.com/adgom-co/adgom-plugin` |

Cursor installs plugins from its marketplace, where this one is not listed yet. Until then, add the server `https://mcp.adgom.co/` to your Cursor MCP settings.

At the first use the client opens your browser. Sign in to AdGom, pick one workspace and decide whether the assistant may make changes inside AdGom. You can change that later under Connected apps in the app. No tool deletes anything or changes anything on an ad platform.

## For developers

`plugin.config.json` holds the name, version, URLs and server address. The manifests are generated from it, and `shared/rules.md` is copied into the skills:

```sh
npm run build   # write the manifests and the rules
npm run check   # fail on drift, unknown tools or fields, broken links, secrets
npm test        # check, build and the tests
claude plugin validate .
claude plugin validate .claude-plugin/plugin.json
```

`catalog.json` lists the field ids of every source, as the AdGom command `adgom catalog export` prints them. Replace it when the sources change; the check reads every field id that a skill names against it.

A `json` block in a skill names the tool whose arguments it shows, as in ```` ```json get_data ````, or `definition` for the definition of a custom field; `scripts/check.mjs` holds the arguments of every tool.

Releases are tags `vX.Y.Z`. Change the version in `plugin.config.json`, build, and add it to `CHANGELOG.md`.

### Client formats

Read on 2026-12-28:

| Client | Files | Documentation |
|---|---|---|
| Claude Code | `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.mcp.json` | [manifest](https://code.claude.com/docs/en/plugins-reference), [marketplace](https://code.claude.com/docs/en/plugins/marketplace-reference) |
| Codex, ChatGPT | `plugin.json`, `mcp.json` | [build plugins](https://developers.openai.com/codex/plugins/build) |
| Copilot CLI | `plugin.json`, `mcp.json`, `.claude-plugin/marketplace.json` | [plugin reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-plugin-reference) |
| Cursor | `.cursor-plugin/plugin.json`, `.cursor-plugin/mcp.json` | [plugin reference](https://docs.grok.com/build/agents-window/reference/plugins) (where `cursor.com/docs/reference/plugins` redirects), [manifest schema](https://github.com/cursor/plugins/blob/main/schemas/plugin.schema.json) |
| Gemini CLI | `gemini-extension.json` | [extensions](https://github.com/google-gemini/gemini-cli/blob/main/docs/extensions/reference.md), [MCP servers](https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md) |
| All | `plugin.json`, `mcp.json`, `skills/` | [Agent Plugins 1.0](https://github.com/agentplugins/agent-plugins-spec/blob/main/spec/1.0.0.md), [Agent Skills](https://agentskills.io/specification) |

## Privacy

[Privacy policy](https://adgom.co/en/privacy/) and [terms of service](https://adgom.co/en/terms/).

## License

[MIT](LICENSE)
