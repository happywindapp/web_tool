// Phase 29 demo content (labels in demo-samples-phase-29.js): a table Excel would normally spoil; a Markdown report for the Word export.
Object.assign(PowerDemos, (() => {
  const t = (n, l, text) => ({ n, l, t: text });
  const TABLE = `code,phone,card_no,qty,price,grouped,trade_date,note
007,+84901234567,12345678901234567890,100,25.50,1.000,2026-11-20,plain
0012,+84907654321,98765432109876543210,-250,-1.5,"1,000",2026-11-21 09:30:00,=1+1
A-15,0281234567,1234567890123456,0,0.125,12.500,2026-02-30,@SUM(A1:A9)
B/20,,000123,1200000,42.10,,2026-12-25,"two
lines"
😀,+1 555 0100,15,7,999999999999999,1.234.567,not a date,"quote "" and <tag>"
`;
  const LOGO = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="60"><rect width="220" height="60" rx="8" fill="#164e63"/><text x="110" y="38" font-family="Arial" font-size="22" fill="#fff" text-anchor="middle">DEMO LOGO</text></svg>');
  const REPORT = `# Settlement service: release notes

Every element the Word export handles, with made-up data. See [Known issues](#known-issues).

![Demo logo](${LOGO})

## What changed

This release is **faster**, *smaller* and ~~slower~~ easier to <u>operate</u>. CO<sub>2</sub> is down 10<sup>3</sup> g, <mark>highlighted text</mark> and <span style="color:#dc2626">red text</span> stay, so does \`inline code\`. Read the [guide](https://example.com/guide) or [write to us](mailto:team@example.com).[^1]

1. Prepare
2. Deploy
   - to staging
   - to production
     1. region A
     2. region B
3. Verify

- [x] Tests are green
- [ ] Release note sent

> Quote: keep the old version for one week.
>
> - then remove it

### Limits per account

| Account | Limit | Rate | Note |
|:--------|------:|:----:|------|
| 007     | 1,000 | 0.15 | first<br>second line |
| 0012    | 25.50 | 0.20 | **bold** and \`code\` |

\`\`\`sql
SELECT account, limit_amount
FROM demo_limits
WHERE account = '007';
\`\`\`

---

## Flow

\`\`\`mermaid
flowchart LR
  A[Order] --> B{Valid?}
  B -- yes --> C[Settle]
  B -- no --> D[Reject]
\`\`\`

This one is broken on purpose, its text stays in the document:

\`\`\`mermaid
flowchart LR
  A[Order --> B{{
\`\`\`

## Known issues

<details>
<summary>Longer explanation</summary>

Folded text is written out in full.

</details>

The rate table is refreshed once a day.[^2]

[^1]: Addresses are examples only.
[^2]: At 07:00, demo time.
`;
  return {
    "docx-export": { payload: () => ({ v: 1, views: [[t("release-notes.md", "Markdown", REPORT)], []] }), after: () => PowerTools.use(() => DocxExport.open()) },
    "xlsx-export": { payload: () => ({ v: 1, views: [[t("excel-traps.csv", "CSV", TABLE)], []] }), after: () => StatusBar.msg(T("Bấm Ctrl+Shift+P rồi gõ “Excel” để xuất .xlsx: 007, số dài và =1+1 giữ nguyên."), "good") },
  };
})());
