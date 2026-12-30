// Pure model + Diagram Editor #pako: handoff tests for Phase 07 (3 demo chains, missing-step red notes, NAK dashed arrows, escaping, masking, limits, Diagram Editor contract).
// Run: node --test src/fin-message-workbench/tests/flow-to-mermaid-and-handoff.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const read = f => fs.readFileSync(path.join(JS, f), "utf8");
const ctx = vm.createContext({
  TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, URL, btoa, atob, console,
  location: { href: "file:///C:/web/tools/fin-message-workbench.html?tab=bond&mode=reconcile" },
  T: k => k,
  I18n: { lang: "vi", num: n => String(n) },
  Dom: { esc: s => s, copy: async () => true },
  FinLink: { masked: () => false, scrub: s => s },
});
const files = [
  ...ORDER,
  "samples/bond-samples.js", "samples/carbon-samples.js", "samples/ccp-samples.js", "samples/demo-sample-registry.js",
  "../../data-workbench/js/core/share-link-codec.js",
  "ui/diagram-editor-handoff-link.js",
];
vm.runInContext(
  files.map(read).join("\n;\n")
  + "\n;globalThis.M = { FinBlocks, FinValidate, FinFlow, FinFlowMermaid, FinCompose, FinDemos, ShareCodec, DiagramHandoff };",
  ctx
);
const { FinBlocks, FinValidate, FinFlow, FinFlowMermaid, FinCompose, FinDemos, ShareCodec, DiagramHandoff } = ctx.M;

const buildGroups = (text, profile) => {
  const msgs = FinBlocks.parse(text).messages;
  const chks = msgs.map(m => FinValidate.check(m, profile));
  return { msgs, chks, groups: FinFlow.build(msgs, { profile, chks }) };
};

const arrowLines = code => code.split("\n").map(l => l.trim()).filter(l => /^(?:M|V(?:_\w+)?)(?:->>|-->>|--x)(?:M|V(?:_\w+)?):/.test(l));

test("3 demo chains render Mermaid sequenceDiagram in exact message order with proper participants and arrows", () => {
  // bond-chain: [0]=O518, [1]=I598.222, [2]=ACK, [3]=echo I598.222, [4]=O544, [5]=O546
  const b = buildGroups(FinDemos.text("bond-chain"), "bond");
  const rb = FinFlowMermaid.render(b.groups, { messages: b.msgs, profile: "bond", lang: "vi" });
  assert.equal(rb.tooMany, false);
  assert.equal(rb.truncated, false);
  assert.equal(rb.stepCount, 6);
  assert.ok(rb.code.startsWith("sequenceDiagram\n"));
  assert.ok(rb.code.includes("participant M as Thành viên (VSDDEMXX)"));
  assert.ok(rb.code.includes("participant V as VSD (VSDSVN01)"));
  const bArrows = arrowLines(rb.code);
  assert.equal(bArrows.length, 6);
  assert.match(bArrows[0], /^V->>M: #35;1 MT518 — /);
  assert.match(bArrows[1], /^M->>V: #35;2 MT598 #58;12#58;222 — /);
  assert.match(bArrows[2], /^V-->>M: #35;3 ACK$/);
  assert.match(bArrows[3], /^V-->>M: #35;4 MT598 #58;12#58;222 — .*\(bản sao\)$/);
  assert.match(bArrows[4], /^V->>M: #35;5 MT544 — /);
  assert.match(bArrows[5], /^V->>M: #35;6 MT546 — /);
  assert.ok(!rb.code.includes("rect rgb(254, 226, 226)"), "complete bond-chain has no red missing/NAK block");

  // carbon-chain: [0]=I598.301, [1]=ACK, [2]=echo 301, [3]=O518, [4]=O544
  const c = buildGroups(FinDemos.text("carbon-chain"), "carbon");
  const rc = FinFlowMermaid.render(c.groups, { messages: c.msgs, profile: "carbon", lang: "en" });
  assert.equal(rc.stepCount, 5);
  assert.ok(rc.code.includes("participant M as Member (VSDDEMXX)"));
  assert.ok(rc.code.includes("participant V as VSD (VSDSVN03)"));
  const cArrows = arrowLines(rc.code);
  assert.equal(cArrows.length, 5);
  assert.match(cArrows[0], /^M->>V: #35;1 MT598 #58;12#58;301 — /);
  assert.match(cArrows[1], /^V-->>M: #35;2 ACK$/);
  assert.match(cArrows[2], /^V-->>M: #35;3 MT598 #58;12#58;301 — .*\(echo\)$/);
  assert.match(cArrows[3], /^V->>M: #35;4 MT518 — /);
  assert.match(cArrows[4], /^V->>M: #35;5 MT544 — /);

  // ccp-chain: [0]=O598.903, [1]=O910, [2]=O900, [3]=O198.913
  const p = buildGroups(FinDemos.text("ccp-chain"), "ccp");
  const rp = FinFlowMermaid.render(p.groups, { messages: p.msgs, profile: "ccp", lang: "vi" });
  assert.equal(rp.stepCount, 4);
  assert.ok(rp.code.includes("participant V as CCP (VSDCCP68)"));
  const pArrows = arrowLines(rp.code);
  assert.equal(pArrows.length, 4);
  assert.match(pArrows[0], /^V->>M: #35;1 MT598 #58;12#58;903 — /);
  assert.match(pArrows[1], /^V->>M: #35;2 MT910 — /);
  assert.match(pArrows[2], /^V->>M: #35;3 MT900 — /);
  assert.match(pArrows[3], /^V->>M: #35;4 MT198 #58;12#58;913 — /);
});

test("missing steps render red rect notes and NAK renders dashed error arrow in red rect", () => {
  const rawMsgs = FinBlocks.parse(FinDemos.text("bond-chain")).messages.map(m => m.raw);
  // Only O518 → missing 598.222 and 544
  const t1 = buildGroups(rawMsgs[0], "bond");
  const r1 = FinFlowMermaid.render(t1.groups, { messages: t1.msgs, profile: "bond", lang: "vi" });
  assert.ok(r1.code.includes("rect rgb(254, 226, 226)"));
  assert.ok(r1.code.includes("✖ Thiếu#58; MT598 #58;12#58;222"));
  assert.ok(r1.code.includes("✖ Thiếu#58; MT544"));

  // Drop ACK on 598.222 → missing ACK/NAK note in EN
  const t2 = buildGroups([rawMsgs[0], rawMsgs[1], rawMsgs[4], rawMsgs[5]].join("\n"), "bond");
  const r2 = FinFlowMermaid.render(t2.groups, { messages: t2.msgs, profile: "bond", lang: "en" });
  assert.ok(r2.code.includes("✖ Missing#58; ACK/NAK for #35;2"));

  // NAK in bond-broken
  const bk = buildGroups(FinDemos.text("bond-broken"), "bond");
  const rbk = FinFlowMermaid.render(bk.groups, { messages: bk.msgs, profile: "bond", lang: "vi" });
  assert.match(rbk.code, /rect rgb\(254, 226, 226\)\n\s+V(?:_bond)?--xM: #35;\d+ NAK \[T32\]/);
});

test("escapeLabel neutralizes Mermaid special characters (#, ;, :, <, >, quotes, newlines)", () => {
  const esc = FinFlowMermaid.escapeLabel('Ref; #12: <script>"bad"\r\nnext\tline');
  assert.equal(esc, "Ref#59; #35;12#58; #60;script#62;#34;bad#34; next line");
  assert.ok(!/[\r\n]/.test(esc));
  assert.ok(!/[<>"]/.test(esc));
  assert.ok(!esc.replace(/#\d+;/g, "").match(/[#;:]/), "no unescaped #, ;, or : remains");

  // Also test injection via synthetic group key + NAK reason
  const fakeGroup = {
    key: "KEY;Evil#9: <img/>\nNote over M,V: injected",
    profile: "bond",
    label: ["Test; #1: <x>", "Test; #1: <x>"],
    steps: [{ index: 0, role: "nak", typeId: null, io: "A", mt: "NAK", nakCode: "T32", nakReason: "BAD; #2:\ninject", nakMeaning: ["Lỗi", "Error"], errors: 0, warns: 0 }],
    missing: [],
    issues: [],
    status: "error",
  };
  const out = FinFlowMermaid.render([fakeGroup], { profile: "bond", lang: "vi", mask: false });
  assert.equal(out.code.split("\n").filter(l => l.trim().startsWith("Note over M,V:")).length, 1, "newline in key must not spawn extra Mermaid statement");
  assert.ok(!out.code.includes("<img/>"));
});

test("mask: true strips member BIC, accounts, names, raw group key, and raw NAK reason", () => {
  const raw = FinDemos.text("bond-chain")
    .replaceAll("VSDDEMXX", "ZXCVVNXX")
    .replaceAll("DEM0000001", "001C999888")
    .replaceAll("DEMB2601-000001", "ZXCVVNXX-SECRET-REF");
  const nak = "{1:F21ZXCVVNXXASTP0001000205}{4:{177:20260102 10:16:00}{451:1}{405:[T32] ACCT 001C999888 NGUYEN VAN SECRET}}";
  const data = buildGroups(raw + "\n" + nak, "bond");

  const masked = FinFlowMermaid.render(data.groups, { messages: data.msgs, profile: "bond", lang: "vi", mask: true });
  assert.ok(masked.code.includes("participant M as Thành viên\n"));
  for (const leak of ["ZXCVVNXX", "001C999888", "NGUYEN VAN SECRET", "SECRET-REF"]) {
    assert.ok(!masked.code.includes(leak), `masked diagram must not contain ${leak}`);
  }
  assert.ok(masked.code.includes("Nhóm #35;1"), "masked group header uses generic index");

  // Unmasked with scrub still replaces ⚙ member BIC
  const scrubbed = FinFlowMermaid.render(data.groups, {
    messages: data.msgs, profile: "bond", lang: "vi", mask: false,
    scrub: s => s.replaceAll("ZXCVVNXX", "VSDDEMXX"),
  });
  assert.ok(!scrubbed.code.includes("ZXCVVNXX"), "scrub must replace ⚙ member BIC even when mask is off");
  assert.ok(scrubbed.code.includes("participant M as Thành viên (VSDDEMXX)"));
});

test("DiagramHandoff encodes Diagram Editor Mermaid #pako: payload and enforces tooMany / 2 MB limits", async () => {
  const b = buildGroups(FinDemos.text("bond-chain"), "bond");
  const { code } = FinFlowMermaid.render(b.groups, { messages: b.msgs, profile: "bond", lang: "vi" });
  const url = await DiagramHandoff.href(code);
  assert.ok(url && url.length < DiagramHandoff.MAX_URL);
  const parsedUrl = new URL(url);
  assert.ok(parsedUrl.pathname.endsWith("/diagram-editor.html"));
  assert.ok(parsedUrl.hash.startsWith("#pako:"));

  // Decode and assert exact Diagram Editor Mermaid contract (docs/tools/diagram-editor.md §2)
  const p = await ShareCodec.decode(decodeURIComponent(parsedUrl.hash.slice(1)));
  assert.deepEqual(Object.keys(p).sort(), ["autoSync", "code", "mermaid", "updateDiagram"]);
  assert.equal(p.code, code);
  assert.equal(p.autoSync, true);
  assert.equal(p.updateDiagram, true);
  assert.deepEqual(JSON.parse(p.mermaid), { theme: "default" });
  assert.equal(p.tab, undefined, "Mermaid payload omits tab to stay mermaid.live compatible");

  // Too many steps ⇒ tooMany = true
  const oneMsg = FinCompose.compose("bond.mt598.222");
  const manyText = Array.from({ length: 85 }, (_, k) => oneMsg.replace("DEM0000000005", "DEM" + String(k + 1).padStart(10, "0"))).join("\n");
  const many = buildGroups(manyText, "bond");
  const rMany = FinFlowMermaid.render(many.groups, { messages: many.msgs, profile: "bond", lang: "vi" });
  assert.equal(rMany.tooMany, true);
  assert.equal(rMany.totalSteps, 85);

  // Incompressible payload > 2 MB ⇒ href() returns null
  const huge = crypto.randomBytes(1_700_000).toString("base64");
  const hugeUrl = await DiagramHandoff.href(huge);
  assert.equal(hugeUrl, null, "URL exceeding 2 MB must return null");
});
