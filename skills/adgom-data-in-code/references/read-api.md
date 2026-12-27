# Read API

Base URL `https://api.adgom.co`. OpenAPI 3.1 description at `/openapi.json`.

Send the key in the header `Authorization: Bearer <key>`. Do not use the `api_key` query parameter: URLs end up in logs and history.

## GET /v1/query

| Parameter | Meaning |
|---|---|
| `fields` | Required. 1 to 50 field ids, comma separated, in column order |
| `sources`, `accounts` | Comma separated; all selected accounts without them |
| `date_preset` | Default `last_7d`. Or `date_from` and `date_to` (YYYY-MM-DD), at most 1130 days |
| `filter` | The JSON condition of `get_data`, as a string, URL encoded |
| `limit`, `cursor` | 1 to 50,000 rows a page; pass `next_cursor` back with the same parameters |
| `totals` | `true` adds totals |
| `format` | `json` (default) or `csv` (no totals, no warnings) |

An unknown, repeated or empty parameter is refused.

The JSON answer is `{data, fields, row_count, totals, date_from, date_to, data_through, last_synced_at, warnings, next_cursor}`. Rows of `data` are objects, unlike the arrays of `get_data`. A percent is a fraction. A missing value is `null`.

## Example

Name `sources` when a field exists in several kinds of source (`clicks` is also in `search_console` and `google_business`), and keep `source` in `fields`.

```ts
// Server side only. ADGOM_API_KEY comes from the environment.
type Row = {
  date: string;
  source: string;
  account_currency: string | null;
  spend: number | null;
  clicks: number | null;
};

type Page = {
  data: Row[];
  warnings: { code: string; source: string | null; account_id: string | null }[];
  data_through: string | null;
  next_cursor: string | null;
};

export async function readSpend() {
  const key = process.env.ADGOM_API_KEY;
  if (!key) throw new Error("Set ADGOM_API_KEY");

  const rows: Row[] = [];
  const warnings: Page["warnings"] = [];
  let dataThrough: string | null = null;
  let cursor: string | null = null;
  do {
    const url = new URL("https://api.adgom.co/v1/query");
    url.searchParams.set("fields", "date,source,account_currency,spend,clicks");
    url.searchParams.set("sources", "facebook_ads,google_ads,tiktok_ads");
    url.searchParams.set("date_preset", "last_30d");
    url.searchParams.set("limit", "1000");
    if (cursor) url.searchParams.set("cursor", cursor);

    const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) {
      const { code, details } = await res.json();
      throw new Error(`AdGom ${res.status} ${code} ${JSON.stringify(details)}`);
    }
    const page: Page = await res.json();
    rows.push(...page.data);
    warnings.push(...page.warnings);
    dataThrough = page.data_through;
    cursor = page.next_cursor;
  } while (cursor);

  return { rows, warnings, dataThrough };
}
```

Make the row type from the `fields` of an answer: `TEXT` and `DATE` are strings, `NUMERIC`, `CURRENCY` and `PERCENT` are numbers, `BOOLEAN` is a boolean; each can be `null`.

Show `account_currency` beside money and never add amounts of different currencies. Show `data_through` and the warnings on a dashboard.

## Errors

The body is `{code, message, details}`; decide by `code`. `unauthorized`: the key is wrong or revoked. `rate_limited` and `retry_later`: wait for the `Retry-After` header. `incompatible_fields`: read `details`. `subscription_required`: the plan has ended.
