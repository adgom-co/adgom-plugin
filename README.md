# AdGom plugin

[AdGom](https://adgom.co/) gathers your advertising, social and web analytics data. This plugin gives your AI assistant the AdGom MCP server and teaches it to use it well: campaign reports, connected accounts, custom fields and scheduled exports, in English or Vietnamese.

It works with Claude, Codex and ChatGPT, GitHub Copilot CLI, Cursor and Gemini CLI. What you install is instructions and connection settings: no key and no hook, and nothing in it runs on your machine by itself. The scripts in this repository are for developers.

## What it does

- Answers questions about ads, GA4, search and social numbers, per platform, account and currency.
- Runs ready-made workflows: campaign and client reports, wasted spend, search terms, pacing, account review and more.
- With your permission, makes a few changes inside AdGom: custom fields, export tasks to Google Sheets and which accounts sync.
- Where AdGom has it turned on for your workspace and you allow it, changes Google Ads and Meta Ads after showing you what will change: pause and enable, budgets, and on Google also target CPA, target ROAS and negative keywords. A pause on its own runs at once, without that step.

It holds 34 skills. In Claude Code it also adds commands, such as `/adgom:setup`, `/adgom:sources` and `/adgom:campaign-report`, and three agents that only read: `marketing-analyst`, `portfolio-analyst` and `social-media-analyst`. The descriptions of the skills and agents cost about 2,700 tokens of context in a Claude Code session (as `claude plugin details` estimates it).

## Install

You need an AdGom account.

| Client | Install | Tried |
|---|---|---|
| Claude Code | `/plugin marketplace add adgom-co/adgom-plugin`, then `/plugin install adgom@adgom` | Installed from a local copy; sign-in through the plugin not tested |
| GitHub Copilot CLI | `copilot plugin marketplace add adgom-co/adgom-plugin`, then `copilot plugin install adgom@adgom` | Installed from a local copy; sign-in through the plugin not tested |
| Codex | `codex plugin marketplace add adgom-co/adgom-plugin`, then open `/plugins` and install AdGom | Not tested |
| ChatGPT | Add the server by hand: see [ChatGPT](#chatgpt) below | Not tested |
| Cursor | Cursor installs plugins from its marketplace, where this one is not listed. Add the server by hand: see [Cursor](#cursor) below | Not tested |
| Gemini CLI | `gemini extensions install https://github.com/adgom-co/adgom-plugin` | Not tested |

At the first use the client opens your browser. Sign in to AdGom and pick one workspace.

### ChatGPT

Adding the server by hand gives the AdGom tools only, not the skills of this plugin.

1. In ChatGPT on the web, open Plugins (chatgpt.com/plugins).
2. Select +, then Add custom MCP server, and paste `https://mcp.adgom.co/`.
3. Sign in to AdGom and allow access.

No add button: turn on Developer mode in Settings › Security and login. Work accounts may need an admin to enable it.

### Cursor

Adding the server by hand gives the AdGom tools only, not the skills of this plugin.

Add this to `~/.cursor/mcp.json`, restart Cursor and sign in when asked:

```json
{ "mcpServers": { "adgom": { "url": "https://mcp.adgom.co/" } } }
```

Signing in may fail, because the server does not accept every kind of redirect address a client can use. Then use an [API key](https://adgom.co/en/docs/ai/keys-and-apps/) (only an owner or admin can create one) instead, which only reads:

```json
{ "mcpServers": { "adgom": { "url": "https://mcp.adgom.co/", "headers": { "Authorization": "Bearer agk_…" } } } }
```

## Permissions

- **Read** is always given: sources, accounts, data, export tasks and your plan.
- **Make changes** is ticked at sign-in when your role allows changes: untick it to keep the assistant read-only. It covers custom fields, export tasks and which accounts sync, only as far as your role allows. Creating an export task and selecting or deselecting accounts show a preview first and need a second, confirmed call.
- **Change your ads** is a permission of its own, not ticked at sign-in. Ticked, and where the workspace owner and the connection to the platform allow it too, the assistant can change Google Ads and Meta Ads. Changes are previewed and confirmed, except a pause, which runs at once. It can change what you spend.
- No tool deletes anything. Without that permission nothing is changed on an ad platform.

You can change or remove a connection later under **AI & API > Connected apps** in the AdGom app.

## Example questions

- How did my campaigns do in the last 30 days compared with the 30 days before?
- Where is money wasted in my ads?
- Set the daily budget of my campaign "Search Brand" to 80,000 VND.
- Send my ad spend by campaign to a Google Sheet every morning.

## Sources

Facebook and Instagram ads (`facebook_ads`), Google Ads (`google_ads`), TikTok Ads (`tiktok_ads`), Google Analytics 4 (`ga4`), Google Search Console (`search_console`), Facebook Page (`facebook_page`), your Instagram (`instagram`), public Instagram profiles (`instagram_public`), TikTok Organic (`tiktok_organic`), YouTube (`youtube`) and Google Business Profile (`google_business`, in beta). Which of them your workspace is offered, the assistant sees with `get_sources`.

None of them has a recorded check of its numbers against the platform's own reports yet, so compare a few before you rely on them.

## Tiếng Việt

Plugin này nối trợ lý AI (Claude, Codex, ChatGPT, Copilot CLI, Cursor, Gemini CLI) với dữ liệu quảng cáo, mạng xã hội và website của bạn trong AdGom. Hỏi bằng tiếng Việt thì trợ lý trả lời bằng tiếng Việt, ví dụ:

- "Báo cáo chiến dịch tháng này so với tháng trước"
- "Quảng cáo nào đang lãng phí tiền?"
- "Mỗi sáng xuất chi phí quảng cáo ra Google Sheets"

Cài đặt theo bảng ở trên. Khi đăng nhập lần đầu, bạn chọn một workspace. Nếu vai trò của bạn được phép thay đổi, ô cho phép trợ lý thay đổi trong AdGom **đã được tích sẵn**: hãy bỏ tích nếu chỉ muốn trợ lý đọc dữ liệu. Xem và gỡ quyền tại **AI & API > Ứng dụng có quyền truy cập**. Quyền **thay đổi quảng cáo** là quyền riêng, **không tích sẵn**: khi bạn bật (và chủ workspace cùng kết nối nền tảng cũng cho phép), trợ lý có thể tạm dừng, bật lại và đổi ngân sách trên Google Ads, Meta Ads sau khi cho bạn xem trước; riêng tạm dừng chạy ngay. Không công cụ nào xóa dữ liệu.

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
