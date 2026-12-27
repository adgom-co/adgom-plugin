# AdGom plugin

[AdGom](https://adgom.co/) gathers your advertising, social and web analytics data. This plugin gives your AI assistant the AdGom MCP server and teaches it to use it well: campaign reports, connected accounts, custom fields and scheduled exports, in English or Vietnamese.

It works with Claude, Codex and ChatGPT, GitHub Copilot CLI, Cursor and Gemini CLI. It holds instructions and connection settings only: no key, no hook and no program that runs on your machine.

## What it does

- Answers questions about ads, GA4, search and social numbers, per platform, account and currency.
- Runs ready-made workflows: campaign and client reports, wasted spend, search terms, pacing, account review and more.
- With your permission, makes a few changes inside AdGom: custom fields, export tasks to Google Sheets and which accounts sync.

It holds 33 skills. In Claude Code it also adds commands, such as `/adgom:setup`, `/adgom:sources` and `/adgom:campaign-report`, and three agents that only read: `marketing-analyst`, `portfolio-analyst` and `social-media-analyst`. The descriptions of the skills and agents cost about 2,700 tokens of context in a Claude Code session (as `claude plugin details` estimates it).

## Install

You need an AdGom account.

| Client | Install | Tried |
|---|---|---|
| Claude Code | `/plugin marketplace add adgom-co/adgom-plugin`, then `/plugin install adgom@adgom` | Installed from a local copy; sign-in through the plugin not tested |
| GitHub Copilot CLI | `copilot plugin marketplace add adgom-co/adgom-plugin`, then `copilot plugin install adgom@adgom` | Installed from a local copy; sign-in through the plugin not tested |
| Codex | `codex plugin marketplace add adgom-co/adgom-plugin`, then install AdGom from the plugin list | Not tested |
| ChatGPT | Through the same files as Codex | Not tested |
| Cursor | Cursor installs plugins from its marketplace, where this one is not listed. Add the server `https://mcp.adgom.co/` to your Cursor MCP settings | Not tested |
| Gemini CLI | `gemini extensions install https://github.com/adgom-co/adgom-plugin` | Not tested |

At the first use the client opens your browser. Sign in to AdGom and pick one workspace. [Connect an assistant](https://adgom.co/en/docs/ai/connect/) has more.

## Permissions

- **Read** is always given: sources, accounts, data, export tasks and your plan.
- **Make changes** is yours to tick at sign-in, and works only as far as your role allows: custom fields, export tasks, and which accounts sync. Creating an export task and selecting or deselecting accounts show a preview first and need a second, confirmed call.
- No tool deletes anything, and nothing is changed on an ad platform.

You can change or remove a connection later under Connected apps in the AdGom app. The package holds instructions and connection settings only.

## Example questions

- How did my campaigns do in the last 30 days compared with the 30 days before?
- Where is money wasted in my ads?
- Send my ad spend by campaign to a Google Sheet every morning.

## Sources

AdGom reads these; which of them your workspace is offered, the assistant sees with `get_sources`. "Not yet checked" means that the numbers have not been compared with the platform's own reports, so compare a few before you rely on them.

| Source | Id | Checked against the platform |
|---|---|---|
| Facebook and Instagram ads | `facebook_ads` | Partly |
| Google Ads | `google_ads` | Not yet |
| TikTok Ads | `tiktok_ads` | Not recorded |
| Google Analytics 4 | `ga4` | Not yet |
| Google Search Console | `search_console` | Not yet |
| Facebook Page | `facebook_page` | Not yet |
| Instagram | `instagram` | Not yet |
| Instagram Public | `instagram_public` | Not yet |
| TikTok Organic | `tiktok_organic` | Not recorded |
| YouTube | `youtube` | Not yet |
| Google Business Profile | `google_business` | Not yet (beta) |

## Tiếng Việt

Plugin này nối trợ lý AI (Claude, Codex, ChatGPT, Copilot CLI, Cursor, Gemini CLI) với dữ liệu quảng cáo, mạng xã hội và website của bạn trong AdGom. Hỏi bằng tiếng Việt thì trợ lý trả lời bằng tiếng Việt, ví dụ:

- "Báo cáo chiến dịch tháng này so với tháng trước"
- "Quảng cáo nào đang lãng phí tiền?"
- "Mỗi sáng xuất chi phí quảng cáo ra Google Sheets"

Cài đặt theo bảng ở trên. Khi đăng nhập lần đầu, bạn chọn một workspace và quyết định trợ lý có được thay đổi trong AdGom hay không. Không công cụ nào xóa dữ liệu hay thay đổi gì trên nền tảng quảng cáo.

## Privacy and help

[Privacy policy](https://adgom.co/en/privacy/) and [terms of service](https://adgom.co/en/terms/). For help, see the [documentation](https://adgom.co/en/docs/) or open an issue in this repository.

## For developers

`plugin.config.json` holds the name, version, URLs and server address. The manifests are generated from it, and `shared/rules.md` is copied into the skills:

```sh
npm run build   # write the manifests and the rules
npm run check   # fail on drift, unknown tools or fields, broken links, secrets
npm test        # check, build and the tests
claude plugin validate .
claude plugin validate .claude-plugin/plugin.json
npm run eval    # behaviour evals: costs model calls, see evals/README.md
```

`commands/` and `claude/agents/` only point at skills, and an agent lists read tools only. The agents sit outside `agents/`, which Gemini CLI reads with another format; the commands are Markdown, which Gemini CLI does not load.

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

## License

[MIT](LICENSE)
