// Parser (02a) on fake fixtures only — member BIC VSDDEMXX, accounts DEM…. Run: node --test src/fin-message-workbench/tests/fin-parser-pure-modules.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const FILES = ["vietnamese-telex-codec.js", "fin-file-splitter.js", "fin-field-tokenizer.js", "fin-sequence-tree.js", "fin-user-header-trailer-check.js", "fin-block-parser.js"];
const ctx = vm.createContext({});
vm.runInContext(FILES.map(f => fs.readFileSync(path.join(__dirname, "..", "js", "parser", f), "utf8")).join("\n;\n") + "\n;globalThis.M = { FinBlocks, FinSplit };", ctx);
const { FinBlocks, FinSplit } = ctx.M;
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
const ch = (...cps) => String.fromCharCode(...cps);
const rules = r => r.issues.concat(...r.messages.map(m => m.issues)).map(x => x.ruleId).sort();
const field = (m, tag, qual) => m.fields.find(f => f.tag === tag && (!qual || f.qual === qual));
const B5 = "{5:{MAC:00000000}{CHK:F1DBCA886BBF}{TNG:}}";

const BOND_222 = ["{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:", ":20:DEM1700000000001", ":12:222", ":77E:TRADE", ":16R:GENL", ":23G:NEWM",
  ":98A::PREP//20260102", ":16R:LINK", ":20C::PREV//S260102000001", ":16S:LINK", ":16R:LINK", ":20C::RELA//T260102000001", ":16S:LINK", ":16S:GENL",
  ":16R:CONF", ":25D::STAT//CONF", ":16S:CONF", "-}" + B5].join("\n");
const BOND_518 = ["{1:F01VSDDEMXXAXXX2222123456}{2:O5181015260102VSDSVN01AXXX00010001232601021016N}{4:", ":16R:GENL", ":20C::SEME//S260102000001",
  ":23G:NEWM", ":98C::TRAD//20260102101500.123456", ":16S:GENL", ":16R:CONFDET", ":90B::DEAL//ACTU/VND100000,", ":36B::CONF//UNIT/100",
  ":35B:ISIN VN0DEMB26001", ":19A::SETT//VND10000000,", ":22F::TPTY/VISD/EMIT", ":16S:CONFDET", "-}" + B5].join("\r\n");
const CARBON_301 = ["{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN03XXXN}{4:", ":20:DEM1700000000002", ":12:301", ":77E:NORMAL", ":16R:GENL", ":23G:NEWM",
  ":22H::ACCT//AOPN", ":16S:GENL", ":16R:REGDET", ":97A::SAFE//DEM0001", ":95Q::INVE//C?OO?NG TY DEMO ?UWX? ?_38? CO", ":94G::EMAI//demo(at)example.com",
  ":70E::ADTX//DEM0001", "TYPE//DOMIND", ":16S:REGDET", "-}" + B5].join("\n");
const CCP_910 = ["{1:F01VSDCCP68AXXX0000000001}{2:O910VSDDEMXXAXXXN}{4:", ":20:2026122200001", ":21:2026122200000", ":25:VSDDEMXX.CM",
  ":32A:261222VND125000000,", ":72:/FEENOTICE/CLEARING", "-}" + B5].join("\n");
const echo = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\n:20:DEM1700000000003\n:12:222\n-}" + B5;

test("valid Bond 598.222 (VSDSVN01): headers, fields, tree, positions, 0 issues", () => {
  const r = FinBlocks.parse(BOND_222);
  same(rules(r), []);
  assert.equal(r.eol, "LF");
  const m = r.messages[0];
  assert.equal(m.kind, "msg");
  same([m.b1.appId, m.b1.service, m.b1.bic8, m.b1.lt, m.b1.branch, m.b1.session, m.b1.sequence], ["F", "01", "VSDDEMXX", "A", "STP", "0001", "000205"]);
  same([m.b2.io, m.b2.mt, m.b2.receiver, m.b2.priority], ["I", "598", "VSDSVN01XXXX", "N"]);
  same(m.b5.map(s => s.tag), ["MAC", "CHK", "TNG"]);
  const prev = field(m, "20C", "PREV");
  same([prev.value, prev.seq, prev.pos, prev.valuePos], ["S260102000001", "GENL/LINK", { line: 9, col: 1 }, { line: 9, col: 13 }]);
  same(m.tree.children.map(n => n.name), ["GENL", "CONF"]);
  same(m.tree.children[0].children.map(n => n.path), ["GENL/LINK", "GENL/LINK"]);
  same(m.tree.children[1].fields.map(f => f.qual), ["STAT"]);
});

test("valid Bond 518 output (CRLF): MIR split, qualifier/issuer/subfields", () => {
  const r = FinBlocks.parse(BOND_518);
  same(rules(r), []);
  assert.equal(r.eol, "CRLF");
  const m = r.messages[0];
  same([m.b2.io, m.b2.mt, m.b2.inputTime, m.b2.sender, m.b2.outputDate, m.b2.outputTime, m.b2.priority], ["O", "518", "1015", "VSDSVN01AXXX", "260102", "1016", "N"]);
  same(field(m, "36B").subfields, ["UNIT", "100"]);
  same(field(m, "90B").subfields, ["ACTU", "VND100000,"]);
  same([field(m, "22F").qual, field(m, "22F").issuer, field(m, "22F").value], ["TPTY", "VISD", "EMIT"]);
  assert.equal(field(m, "98C").value, "20260102101500.123456");
  same(m.fields.filter(f => f.tag === "16S").map(f => f.value), ["GENL", "CONFDET"]);
});

test("valid Carbon 301 (VSDSVN03): telex decoded, continuation line kept, 11-char receiver reported as dialect", () => {
  const r = FinBlocks.parse(CARBON_301);
  same(rules(r), ["fin.b2-receiver-11"]);
  const m = r.messages[0];
  same([m.b2.receiver, m.b2.priority], ["VSDSVN03XXX", "N"]);
  assert.equal(field(m, "95Q").text, "CÔNG TY DEMO Ữ & CO");
  assert.equal(field(m, "94G", "EMAI").text, "demo@example.com");
  const adtx = field(m, "70E");
  same([adtx.value, adtx.lines.length, adtx.lines[1].pos], ["DEM0001\nTYPE//DOMIND", 2, { line: 14, col: 1 }]);
});

test("valid CCP 910 (VSDCCP68): short output header reported, 32A split", () => {
  const r = FinBlocks.parse(CCP_910);
  same(rules(r), ["fin.b2-output-short"]);
  const m = r.messages[0];
  same([m.b1.bic8, m.b2.mt, m.b2.sender], ["VSDCCP68", "910", "VSDDEMXXAXXX"]);
  same(field(m, "32A").subfields, ["261222", "VND", "125000000,"]);
  same([field(m, "72").qual, field(m, "72").value], ["", "/FEENOTICE/CLEARING"]);
});

test("ACK and NAK: F21 + echo, 451/405 parsed, NAK code split", () => {
  const ack = FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:20:30}{451:0}}" + echo);
  same(rules(ack), []);
  same(ack.messages.map(m => m.kind), ["ack", "msg"]);
  same([ack.messages[0].ack.status, ack.messages[0].ack.time, ack.messages[0].ack.echoIndex, ack.messages[1].ackIndex], ["ACK", "20260102 10:20:30", 1, 0]);
  const nak = FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:20:30}{451:1}{405:[T98]  REQUESTID is duplicated}}" + echo);
  same([nak.messages[0].ack.status, nak.messages[0].ack.code, nak.messages[0].ack.reason], ["NAK", "T98", "REQUESTID is duplicated"]);
  const nak2 = FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:20:30}{451:1}{405:NAK [T32] Input invalid[ADTXL2]}}");
  same([nak2.messages[0].ack.code, nak2.messages[0].ack.reason, nak2.messages[0].ack.echoIndex], ["T32", "Input invalid[ADTXL2]", -1]);
  const raw405 = FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:20:30}{451:1}{405:NAK [T32 broken}}").messages[0].ack;
  same([raw405.code, raw405.reason], ["", "NAK [T32 broken"]);
});

test("ACK problems: A21 form, 451 out of range, NAK without 405, odd 177", () => {
  same(rules(FinBlocks.parse("{1:A21VSDSVN01AXXX0001000001}{4:{177:9703051524}{451:1}{405:H80}}")), ["fin.ack-a21"]);
  same(rules(FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:2026-01-02}{451:2}}")), ["fin.ack-177", "fin.ack-451"]);
  same(rules(FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:20:30}{451:1}}")), ["fin.nak-no-405"]);
});

test("several messages in one text keep their own positions", () => {
  const r = FinBlocks.parse(BOND_222 + "\n\n" + CARBON_301);
  assert.equal(r.messages.length, 2);
  same(r.messages[1].pos, { line: 20, col: 1 });
  same(field(r.messages[1], "20").pos, { line: 21, col: 1 });
});

test("16R/16S: mismatch, unopened, unclosed, unnamed", () => {
  const body = (lines) => "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\n:20:DEM1\n" + lines.join("\n") + "\n-}" + B5;
  const r = FinBlocks.parse(body([":16R:GENL", ":16R:LINK", ":20C::RELA//X1", ":16S:GENL", ":16S:CONF", ":16R:", ":16R:SETDET"]));
  const issues = r.messages[0].issues;
  same(issues.map(x => [x.ruleId, x.line, x.col]), [["fin.seq-mismatch", 6, 1], ["fin.seq-unopened", 7, 1], ["fin.seq-noname", 8, 1], ["fin.seq-unclosed", 8, 1], ["fin.seq-unclosed", 9, 1]]);
  same(issues[0].params, { name: "GENL", open: "LINK" });
  assert.equal(field(r.messages[0], "20C").seq, "GENL/LINK");
});

test("empty fields, one-colon / one-slash qualifiers, bad tag line, text before first tag", () => {
  const r = FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\nJUNK\n:20:\n:98A::PREP//\n:98A:SETT//20260101\n:20C::PREV/S1\n:77E:\n:CASH//abc\n-}" + B5);
  const m = r.messages[0];
  same(m.issues.map(x => x.ruleId), ["fin.text-before-tag", "fin.empty-field", "fin.empty-field", "fin.qual-single-colon", "fin.qual-single-slash", "fin.bad-tag-line"]);
  same([field(m, "98A", "SETT").value, field(m, "20C").qual, field(m, "20C").value], ["20260101", "PREV", "S1"]);
  assert.equal(field(m, "77E").value, "\n:CASH//abc");
});

test("strange characters are reported, not rewritten: NFD, mojibake, U+200B, trailing tab, mixed EOL, raw Unicode, lone ?", () => {
  const nfd = "C" + "o" + ch(0x302) + "NG";
  const moji = ch(0xE1, 0xBB, 0xAF) + " " + ch(0xE1, 0xBB, 0x2021);
  const text = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\r\n:20:DEM1\t\r\n:70E::ADTX//" + nfd + "\n:70E::REGI//" + moji
    + "\n:70E::NARR//ĐƯỜNG\n:70E::PACO//A ? B\r\n-}" + B5 + "\r\n" + ch(0x200B);
  const r = FinBlocks.parse(text);
  const m = r.messages[0];
  same(m.issues.map(x => [x.ruleId, x.line]), [["fin.trailing-tab", 2], ["fin.nfd", 3], ["fin.mojibake", 4], ["fin.raw-unicode", 5], ["telex.unknown", 6]]);
  same(r.issues.map(x => [x.ruleId, x.line, x.col]), [["fin.mixed-eol", 3, 18], ["fin.zero-width", 8, 1]]);
  assert.equal(r.eol, "mixed");
  assert.equal(field(m, "70E", "ADTX").text, "CôNG");
  assert.equal(field(m, "70E", "ADTX").value, nfd);
  assert.equal(field(m, "20").value, "DEM1\t");
});

test("block framing: missing TNG, gateway double brace, stray text, duplicate block, unterminated block 4, missing blocks", () => {
  same(rules(FinBlocks.parse(BOND_222.replace("{TNG:}", ""))), ["fin.b5-no-tng"]);
  const dbl = FinBlocks.parse(BOND_222.replace("{5:{MAC:00000000}", "{5:{"));
  same([rules(dbl), dbl.messages[0].b5.map(s => s.tag)], [["fin.double-brace"], ["CHK", "TNG"]]);
  const stray = FinBlocks.parse("junk " + BOND_222 + "\nxx\n" + BOND_222);
  same([rules(stray), stray.issues.map(x => x.line), stray.messages.length], [["fin.stray-text", "fin.stray-text"], [1, 19], 2]);
  same(rules(FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{2:I598VSDSVN01XXXXN}{4:\n:20:X\n-}")), ["fin.block-duplicate"]);
  const cut = FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\n:20:X\n" + BOND_222);
  same([rules(cut), cut.messages.length], [["fin.b4-unterminated"], 2]);
  same(rules(FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{4:\n:20:X\n-}")), ["fin.b2-missing"]);
  same(rules(FinBlocks.parse("{2:I598VSDSVN01XXXXN}{4:\n:20:X\n-}")), ["fin.b1-missing", "fin.block-before-b1"]);
  same(rules(FinBlocks.parse("{1:F01VSDDEMXX}{2:X}{4:\n:20:X\n-}")), ["fin.b1-format", "fin.b2-format"]);
  const plain = FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{3:ABC}{4:\n:20:X\n\n-}{5:XYZ}");
  same([rules(plain), plain.messages[0].b3, plain.messages[0].b5.map(s => s.value)],
    [["fin.b5-no-tng", "fin.blank-line", "fin.block-plain", "fin.block-plain"], [{ tag: "", value: "ABC", pos: { line: 1, col: 54 } }], ["XYZ"]]);
});

test("brace syntax: extra } goes to the message before it, unclosed sub-field, braces in block 4, block 4 newline, gap between blocks", () => {
  const ack = FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:20:30}{451:0}}}" + echo);
  same([ack.issues, ack.messages[0].issues.map(x => [x.level, x.ruleId, x.line, x.col]), ack.messages[1].issues], [[], [["error", "fin.brace-extra", 1, 64]], []]);
  same(rules(FinBlocks.parse(BOND_222 + "}")), ["fin.brace-extra"]);
  same(rules(FinBlocks.parse(BOND_222.replace("\n-}", "\n-}\n-}"))), ["fin.brace-extra"]);
  const sub = FinBlocks.parse("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:20:30{451:0}}");
  same(sub.messages[0].issues.find(x => x.ruleId === "fin.subfield-unclosed").params, { tag: "177" });
  const b4 = FinBlocks.parse(BOND_222.replace(":12:222", ":12:2}2{2"));
  same(b4.messages[0].issues.map(x => [x.ruleId, x.params.c, x.col]), [["fin.b4-brace", "}", 6], ["fin.b4-brace", "{", 8]]);
  same(rules(FinBlocks.parse(BOND_222.replace("{4:\n", "{4:"))), ["fin.b4-no-newline"]);
  same(rules(FinBlocks.parse(BOND_222.replace("}{4:", "}\n{4:"))), ["fin.block-gap"]);
  same(rules(FinBlocks.parse(BOND_222 + "\n\n" + BOND_222)), []);
});

test("block-4 field syntax: indented tag, broken qualifier, broken tag under 16R, trailing space, tab inside", () => {
  const ind = FinBlocks.parse(BOND_222.replace("\n:12:222", "\n  :12:222"));
  same([rules(ind), field(ind.messages[0], "12").value, field(ind.messages[0], "12").pos], [["fin.tag-indent"], "222", { line: 3, col: 3 }]);
  for (const bad of ["::prep//", "::PRE//", ":::PREP//", "::PREP20260102"]) same(rules(FinBlocks.parse(BOND_222.replace("::PREP//", bad))), ["fin.qual-format"]);
  assert.ok(BOND_518.includes(":35B:ISIN"));
  same(rules(FinBlocks.parse(BOND_518.replace(":35B:ISIN", ":35B::ISIN"))), []);
  const glued = FinBlocks.parse(BOND_222.replace(":23G:NEWM", ":23g:NEWM"));
  same([rules(glued), glued.messages[0].tree.children.map(n => n.name)], [["fin.bad-tag-line"], ["GENL", "CONF"]]);
  same(rules(FinBlocks.parse(BOND_222.replace(":16R:CONF", ":16R:CONF "))), ["fin.trailing-space"]);
  same(rules(FinBlocks.parse(BOND_222.replace(":77E:TRADE", ":77E:TR\tADE"))), ["fin.tab-inside"]);
  same(rules(FinBlocks.parse(BOND_222.replace(":20:", ":2O:"))), ["fin.bad-tag-line"]);
});

test("block 1 / block 2 syntax: LT address shape, spaces, priority, trailing, output date/time/MIR, I + MIR dialect", () => {
  const B4 = "{4:\n:20:DEM1\n-}" + B5;
  const one = (b1, b2) => FinBlocks.parse(`{1:${b1}}{2:${b2}}` + B4).messages[0];
  const ids = m => m.issues.map(x => x.ruleId);
  const B1 = "F01VSDDEMXXASTP0001000205", IN = "I598VSDSVN01XXXXN", OUT = "O5981015260102VSDSVN01AXXX00010001232601021016N";
  same([ids(one(B1, IN)), ids(one(B1, OUT)), ids(one(B1, "I598VSDSVN01XXXXU3003"))], [[], [], []]);
  const lower = one("F01VSDdEMXXASTP0001000205", IN).issues[0];
  same([lower.ruleId, lower.col, lower.params], ["fin.b1-address", 10, { n: 4, c: "d" }]);
  same(ids(one("F01VSDDEMXX1STP0001000205", IN)), ["fin.b1-address"]);
  same(ids(one("F01VSDDEMXX ASTP001000205", IN)), ["fin.header-space"]);
  same(one(B1, "I598VSDS1N01XXXXN").issues.map(x => [x.ruleId, x.params.n]), [["fin.b2-address", 5]]);
  same(ids(one(B1, "I598VSDSVN01XXXXZ")), ["fin.b2-priority"]);
  same(ids(one(B1, "I598VSDSVN01XXXXNABC")).concat(one(B1, "I598VSDSVN01XXXXNABC").issues[0].col), ["fin.b2-trailing", 50]);
  for (const [bad, v] of [[OUT.replace("1015", "2599"), "2599"], [OUT.replace("260102VSD", "261302VSD"), "261302"], [OUT.replace("26010210", "26013310"), "260133"], [OUT.replace("1016N", "2516N"), "2516"]]) {
    same(one(B1, bad).issues.map(x => [x.ruleId, x.params.v]), [["fin.b2-datetime", v]]);
  }
  same(ids(one(B1, OUT.replace("0001000123", "000100012X"))), ["fin.b2-mir"]);
  const echo = one("F01VSDSVN01AXXX0001000205", "I5981015260102VSDDEMXXAXXX00010001232601021016N");
  same([ids(echo), echo.b2.receiver, echo.b2.sender, echo.b2.priority], [["fin.b2-input-mir"], "", "VSDDEMXXAXXX", "N"]);
});

test("block 3 / block 5 syntax: tag list, value formats, order, duplicates, empty block, gaps, plain text", () => {
  const msg = (b3, b5) => FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}" + (b3 === null ? "" : `{3:${b3}}`) + "{4:\n:20:DEM1\n-}" + `{5:${b5}}`).messages[0];
  const OK5 = "{MAC:00000000}{CHK:F1DBCA886BBF}{TNG:}";
  const ids = m => m.issues.map(x => [x.level, x.ruleId]);
  const good = msg("{103:TGT}{108:DEM-REF 001}{119:STP}{121:3f2504e0-4f89-41d3-9a0c-0305e82c3301}{433:/AOK/}", OK5 + "{PDE:}");
  same(ids(good), []);
  const b3 = msg("{108:ABCDEFGHIJKLMNOPQ}{103:ab}{999:X}{108:X}", OK5);
  same(ids(b3), [["error", "fin.b3-value"], ["warn", "fin.b3-order"], ["error", "fin.b3-value"], ["error", "fin.b3-tag"], ["error", "fin.b3-dup"]]);
  same([b3.issues[0].col, b3.issues[0].params.fmt, b3.issues[1].params], [59, "16x", { tag: "103", prev: "108" }]);
  same(ids(msg("{121:3F2504E0-4F89-41D3-9A0C-0305E82C3301}", OK5)), [["error", "fin.b3-value"]]);
  const b5 = msg(null, "{MAC:0000000g}{CHK:123}{TNG:X}{XYZ:}{MAC:00000000}");
  same(ids(b5), [["warn", "fin.b5-value"], ["warn", "fin.b5-value"], ["warn", "fin.b5-value"], ["warn", "fin.b5-tag"], ["error", "fin.b5-dup"]]);
  same(b5.issues.map(x => x.params.fmt).slice(0, 3), ["8!h", "12!h", undefined]);
  same([ids(msg("", OK5)), ids(msg(null, "")).length, msg("", "").issues.map(x => x.params.id)], [[["warn", "fin.block-empty"]], 1, ["3", "5"]]);
  same(ids(msg(null, "{MAC:00000000}{TNG:}")), [["warn", "fin.b5-no-chk"]]);
  const gap = msg(null, " {MAC:00000000}\n{CHK:F1DBCA886BBF} {TNG:}");
  same([ids(gap), gap.b5.map(s => s.tag)], [[["warn", "fin.subfield-gap"]], ["MAC", "CHK", "TNG"]]);
  same(ids(msg("ABC", OK5)), [["error", "fin.block-plain"]]);
  same(ids(msg(null, OK5 + "{:X}")), [["warn", "fin.b5-tag"]]);
});

test("lone bad telex code is reported once", () => {
  const r = FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\n:70E::ADTX//A?zz?B C?OO?NG\n-}");
  same(r.messages[0].issues.map(x => [x.ruleId, x.col]), [["telex.unknown", 14]]);
});

test("line index maps offsets to 1-based line/col", () => {
  const idx = FinSplit.lineIndex("ab\r\ncd\nef");
  same([idx.pos(0), idx.pos(4), idx.pos(8)], [{ line: 1, col: 1 }, { line: 2, col: 1 }, { line: 3, col: 2 }]);
});

test("hostile input stays linear (no nested regex backtracking)", () => {
  const big = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\n" + (":70E::ADTX//" + "?".repeat(2000) + "\n" + ":".repeat(2000) + "\n").repeat(50) + "-}";
  const t0 = Date.now();
  const r = FinBlocks.parse(big + "{".repeat(20000) + "?/".repeat(20000));
  assert.ok(Date.now() - t0 < 3000, "parse took too long");
  assert.ok(r.messages.length >= 1);
  const many = FinBlocks.parse("{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXXN}{4:\n" + ":20:?\n".repeat(200000) + "-}");
  assert.equal(many.messages[0].issues.length, 200000);
  const n = 20000, t1 = Date.now();
  FinBlocks.parse("{1:F01X}{2:I598X}{4:\n" + ":16R:A\n".repeat(n) + ":16S:B\n".repeat(n) + "-}");
  FinBlocks.parse(BOND_222.replace("{TNG:}", "{TNG:}\n").repeat(5000) + String.fromCharCode(0x200B).repeat(100000));
  FinBlocks.parse("{1:a{4:x".repeat(n) + "\n-}");
  assert.ok(Date.now() - t1 < 3000, "nested/many-message input took too long");
});
