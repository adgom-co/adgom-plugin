# AdGom

[AdGom](https://adgom.co/) gathers your advertising, social and web analytics data. This plugin gives Claude the AdGom MCP server and teaches it to use it well: campaign reports, connected accounts, custom fields and scheduled exports, in English or Vietnamese.

It is instructions and one connection setting: no key, no hook and no program.

## What it does

- Answers questions about ads, GA4, search and social numbers, per platform, account and currency.
- Runs ready-made workflows: campaign and client reports, wasted spend, search terms, pacing, account review and more.
- With your permission, makes a few changes inside AdGom: custom fields, export tasks to Google Sheets and which accounts sync.
- Where AdGom has it turned on for your workspace and you allow it, changes Google Ads and Meta Ads after showing you what will change: pause and enable, budgets, and on Google also target CPA, target ROAS and negative keywords. A pause on its own runs at once, without that step.

It holds 34 skills, commands that point at them, and three agents that only read.

## Before you start

You need an AdGom account. At the first use your browser opens: sign in to AdGom and pick one workspace. The data comes from the sources connected in that workspace.

## Permissions

- **Read** is always given: sources, accounts, data, export tasks and your plan.
- **Make changes** is ticked at sign-in when your role allows changes: untick it to keep the assistant read-only. It covers custom fields, export tasks and which accounts sync, only as far as your role allows. Creating an export task and selecting or deselecting accounts show a preview first and need a second, confirmed call.
- **Change your ads** is a permission of its own, not ticked at sign-in. Ticked, and where the workspace owner and the connection to the platform allow it too, the assistant can change Google Ads and Meta Ads. Changes are previewed and confirmed, except a pause, which runs at once. It can change what you spend.
- No tool deletes anything. Without that permission nothing is changed on an ad platform.

You can change or remove a connection later under **AI & API > Connected apps** in the AdGom app.

## Example questions

- How did my campaigns do in the last 30 days compared with the 30 days before?
- Where is money wasted in my ads?
- Send my ad spend by campaign to a Google Sheet every morning.

## Tiếng Việt

Plugin nối Claude với dữ liệu quảng cáo, mạng xã hội và website của bạn trong AdGom. Hỏi bằng tiếng Việt thì Claude trả lời bằng tiếng Việt, ví dụ "Báo cáo chiến dịch tháng này so với tháng trước".

## Privacy and help

[Privacy policy](https://adgom.co/en/privacy/) and [terms of service](https://adgom.co/en/terms/). Documentation: [adgom.co](https://adgom.co/en/docs/ai/connect/). For help, open an issue in [this repository](https://github.com/adgom-co/adgom-plugin/issues).
