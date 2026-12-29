// Unit tests for phase 06 consistent anonymizer (JSON, escaped JSON, XML, FIX, full log, CSV columns, RAM-only session proof).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const FILES = [
  "js/core/i18n-ui-language-vi-en.js",
  "js/core/text-utils.js",
  "js/core/share-link-codec.js",
  "js/parsers/json-tolerant-parser.js",
  "js/parsers/markup-tolerant-parser.js",
  "js/parsers/log-payload-extract.js",
  "../one-editor/js/extras/smart-anonymizer-pure.js",
  "js/parsers/format-extras.js",
  "js/parsers/consistent-redact.js",
  "js/tabs/demo-samples.js",
];

function load(extraCtx = {}) {
  const ctx = vm.createContext({ console, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Blob, Response, atob, btoa, ...extraCtx });
  vm.runInContext(FILES.map(read).join("\n;\n") + "\n;globalThis.M = { JsonTool, MarkupTool, LogPayload, SmartAnonPure, FormatExtras, AnonTool, ShareCodec, DEMOS };", ctx);
  return ctx.M;
}

const M = load();

test("AnonTool JSON: valid output, numeric values become strings + note, escaped JSON, second-pass, restore", () => {
  const raw = JSON.stringify({
    accountNo: "DEMO001001",
    accountId: 1029384756,
    password: "abcdef12",
    nested: JSON.stringify({ accountNo: "DEMO001001", token: "tok_demo_12345678" }),
    audit: "retry DEMO001001 failed",
    safe: "hello",
  });
  const ast = M.JsonTool.parse(raw).ast;
  const r = M.AnonTool.redactJson(ast, {});
  const text = M.JsonTool.stringify(r.ast, "");
  const out = JSON.parse(text);
  assert.equal(r.numToStr, 1);
  assert.equal(out.accountNo, "ACCT_01");
  assert.equal(typeof out.accountId, "string");
  assert.equal(out.accountId, "ACCT_02");
  assert.equal(out.password, "SECRET_01");
  assert.ok(!text.includes("DEMO001001"));
  assert.ok(!text.includes("1029384756"));
  assert.ok(!text.includes("abcdef12"));
  assert.ok(!text.includes("tok_demo_12345678"));
  assert.equal(out.audit, "retry ACCT_01 failed");
  assert.equal(out.safe, "hello");
  const inner = JSON.parse(out.nested);
  assert.equal(inner.accountNo, "ACCT_01");
  assert.match(inner.token, /^SECRET_\d+$/);
  const back = M.AnonTool.restore(text, r.session);
  assert.ok(back.text.includes("DEMO001001"));
  assert.ok(back.text.includes("tok_demo_12345678"));
});

test("AnonTool JSON: custom extraKeys and short values under matched keys", () => {
  const raw = '{"customerRef":"CUS998877","pin":"1234","note":"ref CUS998877 and 1234","author":"alice"}';
  const r = M.AnonTool.redactJson(M.JsonTool.parse(raw).ast, { extraKeys: "customerRef" });
  const out = JSON.parse(M.JsonTool.stringify(r.ast, ""));
  assert.equal(out.customerRef, "KEY_01");
  assert.equal(out.pin, "SECRET_01");
  assert.equal(out.note, "ref KEY_01 and 1234");
  assert.equal(out.author, "alice");
});

test("AnonTool XML: masks attrs, tags, ns tags, preserves whitespace, second-pass, restore", () => {
  const xml = '<req accountNo="DEMO001001"><accountNo> DEMO001001 </accountNo><ns:password>secretPass99</ns:password><msg>bad DEMO001001</msg></req>';
  const parsed = M.MarkupTool.build(xml, false);
  const origSer = M.MarkupTool.serialize(parsed.root, "", false);
  const r = M.AnonTool.redactMarkup(parsed.root, {});
  const out = M.MarkupTool.serialize(r.root, "", false);
  assert.ok(!out.includes("DEMO001001"), out);
  assert.ok(!out.includes("secretPass99"), out);
  assert.ok(out.includes("bad ACCT_01"), out);
  assert.equal(M.AnonTool.restore(out, r.session).text, origSer);
});

test("AnonTool full log (pii demo): zero leaks across log/JSON/escaped/XML/FIX and exact restore", () => {
  const log = M.DEMOS.format.pii.text;
  assert.ok(M.LogPayload.extract(log), "pii sample should be recognized as a log");
  const r = M.AnonTool.redactText(log, {});
  const secrets = ["alice@demo.example", "10.20.30.40", "0912345678", "DEMO001001", "secretPass99", "079099123456", "tok_demo_12345678"];
  for (const s of secrets) assert.ok(!r.text.includes(s), `leaked ${s}: ${r.text}`);
  assert.ok(r.text.includes("2026-12-25 10:00:01 INFO [auth-svc]"), "must keep full log lines, not just payload");
  assert.ok(r.text.includes("11=ORD987654"), "FIX 11= ClOrdID must not be masked as account");
  assert.equal(M.AnonTool.restore(r.text, r.session).text, log);

  const masked = M.AnonTool.maskPlainText(log, {});
  for (const s of secrets) assert.ok(!masked.text.includes(s), `mask leaked ${s}: ${masked.text}`);
  assert.ok(masked.text.includes("***"));
  assert.ok(masked.text.includes("2026-12-25 10:00:05 WARN [audit]"));
});

test("AnonTool kind toggles: phone can be turned off without touching order ids", () => {
  const text = "phone=0912345678 ord=0987654321 email=a@b.test";
  const r = M.AnonTool.redactText(text, { phone: false });
  assert.ok(r.text.includes("0912345678"));
  assert.ok(r.text.includes("0987654321"));
  assert.ok(!r.text.includes("a@b.test"));
});

test("AnonTool CSV: redacts selected columns, propagates >=6 char aliases to other columns, restores", () => {
  const head = ["id", "accountNo", "email", "note"];
  const rows = [
    ["1", "DEMO001001", "alice@demo.test", "call DEMO001001"],
    ["2", "DEMO001001", "bob@demo.test", "ok"],
  ];
  const r = M.AnonTool.redactCsvColumns(head, rows, [1, 2], {});
  assert.equal(r.rows[0][1], "ACCT_01");
  assert.equal(r.rows[1][1], "ACCT_01");
  assert.equal(r.rows[0][2], "user_01@example.test");
  assert.equal(r.rows[1][2], "user_02@example.test");
  assert.equal(r.rows[0][3], "call ACCT_01");
  assert.equal(M.AnonTool.restore(JSON.stringify(r.rows), r.session).text, JSON.stringify(rows));
});

test("RAM-only invariant: anonymizer never touches localStorage, share link, or saved sessions", async () => {
  const writes = [];
  const fakeStorage = {
    getItem: () => null,
    setItem: (k, v) => writes.push([k, v]),
    removeItem: () => {},
  };
  const iso = load({ localStorage: fakeStorage });
  const secret = "TOPSECRET_998877";
  const r = iso.AnonTool.redactText(`{"accountNo":"DEMO001001","password":"${secret}"}`, {});
  assert.equal(writes.length, 0, "localStorage must not be written by AnonTool");

  // Mapping session lives only in RAM; share link / saved session HTML fields live in .toolbar (not .subbars).
  const srcHtml = read("partials/format-tab.html") + "\n" + read("partials/csv-grid-tab.html");
  const toolbars = [...srcHtml.matchAll(/<div class="toolbar">([\s\S]*?)<\/div>/g)].map(m => m[1]).join("\n");
  assert.ok(!/red-(?:map|restore|keys|mode|cols|kinds)/.test(toolbars), "redact controls/mapping must stay outside .toolbar snapshot");

  // Verify ShareCodec payload of a redacted tab carries no mapping metadata or original secret.
  const payload = { tab: "format", text: r.text, opts: {} };
  const encoded = await iso.ShareCodec.encode(payload);
  const decoded = await iso.ShareCodec.decode(encoded);
  assert.equal(JSON.stringify(decoded).includes(secret), false);
  assert.equal("entries" in decoded, false);
  assert.equal("forward" in decoded, false);
  assert.equal("reverse" in decoded, false);

  // Saved session uses the same payload shape; clear() wipes the in-memory map.
  const savedEntry = { id: "s1", name: "test", t: 0, payload };
  assert.equal(JSON.stringify(savedEntry).includes("DEMO001001"), false);
  r.session.clear();
  assert.equal(r.session.forward.size, 0);
  assert.equal(r.session.reverse.size, 0);
  assert.equal(iso.AnonTool.restore(r.text, r.session).restored, 0);
});
