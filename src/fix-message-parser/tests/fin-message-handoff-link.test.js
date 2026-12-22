// FIX Parser → MT tool link: tab guess, FIX lines kept out, #pako: payload in the MT tool's shape. Run: node --test src/fix-message-parser/tests/fin-message-handoff-link.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({ TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, URL, btoa, atob, console,
  location: { href: "file:///C:/web/tools/fix-message-parser.html" } });
vm.runInContext([read("../data-workbench/js/core/share-link-codec.js"), read("js/ui/fin-message-handoff-banner.js")].join("\n;\n") + "\n;globalThis.M = { ShareCodec, FinHandoff };", ctx);
const { ShareCodec, FinHandoff } = ctx.M;

const fin = bic => `{1:F01VSDDEMXXAXXX0000000000}{2:I598${bic}XXXXN}{4:\r\n:20:REF1\r\n:12:222\r\n-}`;

test("isFin: block 1 of a user message (F01) or an ACK/NAK (F21)", () => {
  assert.ok(FinHandoff.isFin(fin("VSDSVN01")));
  assert.ok(FinHandoff.isFin("{1:F21VSDDEMXXAXXX0000000000}{4:{177:2612220101}{451:0}}"));
  assert.ok(!FinHandoff.isFin("8=FIX.4.4\x019=5\x0135=0\x0110=000\x01"));
  assert.ok(!FinHandoff.isFin("{1:A01}"));
});

test("tabOf: most frequent VSD BIC decides, tie ⇒ earliest, none ⇒ bond", () => {
  assert.equal(FinHandoff.tabOf(fin("VSDSVN01")), "bond");
  assert.equal(FinHandoff.tabOf(fin("VSDSVN02")), "bond");
  assert.equal(FinHandoff.tabOf(fin("VSDSVN03")), "carbon");
  assert.equal(FinHandoff.tabOf(fin("VSDCCP68")), "ccp");
  assert.equal(FinHandoff.tabOf(fin("VSDCCP68") + fin("VSDSVN03")), "ccp");
  assert.equal(FinHandoff.tabOf(fin("VSDSVN02") + fin("VSDSVN03") + fin("VSDSVN03")), "carbon");
  assert.equal(FinHandoff.tabOf(fin("ABCDVNXX")), "bond");
});

test("finText: FIX lines stay behind, the .fin text keeps its CRLF", () => {
  const mixed = "8=FIX.4.4\x0135=0\x0110=000\x01\r\n" + fin("VSDSVN03") + "\r\n8=FIX.4.4\x0135=1\x0110=000\x01";
  assert.equal(FinHandoff.finText(mixed), fin("VSDSVN03") + "\r\n");
  assert.equal(FinHandoff.finText(fin("VSDSVN01")), fin("VSDSVN01"));
});

test("href: fin-message-workbench.html?tab=…#pako: {tab, mode: read, text}", async () => {
  const text = "8=FIX.4.4\x0135=0\x0110=000\x01\n" + fin("VSDSVN03");
  const u = new URL(await FinHandoff.href(text));
  assert.equal(u.pathname, "/C:/web/tools/fin-message-workbench.html");
  assert.equal(u.searchParams.get("tab"), "carbon");
  const p = await ShareCodec.decode(decodeURIComponent(u.hash.slice(1)));
  assert.equal(JSON.stringify(p), JSON.stringify({ tab: "carbon", mode: "read", text: fin("VSDSVN03") }));
});
