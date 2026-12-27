const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const run = require("./load-fix-parser-modules")();
const { FixLog, FixDict, FixCheck, FixCodec, FixChain, DEMOS, ShareScan, Notes } =
  run("({ FixLog, FixDict, FixCheck, FixCodec, FixChain, DEMOS, ShareScan, Notes })");
const safety = run("ShareSafety", "share-safety-dialog");
const read = file => fs.readFileSync(path.resolve(__dirname, "../../", file), "utf8");
const { ShareCodec, Crypt } = Function("T", read("data-workbench/js/core/share-link-codec.js") + "\n" +
  read("one-editor/js/core/encrypted-share-codec.js") + "\nreturn { ShareCodec, Crypt };")(s => s);
const parse = text => FixLog.extract(text).items.map(it => FixCheck.analyse(it, FixDict.get("venue")));
const demo = DEMOS.text("bcgd");

test("bcgd counts all 22 occurrences, including both sides, but masked values are skipped", () => {
  const p = { text: demo }, scan = ShareScan.scan(p);
  assert.deepEqual([scan.account, scan.login, scan.other], [20, 2, 0]);
  assert.equal(ShareScan.scan(ShareScan.maskPayload(p, scan)).values.size, 0);
  assert.equal(ShareScan.scan({ text: "35=D|1=ABCXX02|554=***|925=XX1|2=Other|" }).values.size, 0);
  assert.equal(ShareScan.scan({ text: "35=D|1=ABCX02|554=*a*|925=xx1|" }).values.size, 3);
});

test("decode the whole masked link, retain chains, note keys and valid 9/10 without editing live state", async () => {
  const id = "001C000101", pw = "Secret#2026";
  const text = id + " " + demo + "\n" + pw + " " + id;
  const msgs = parse(text), index = msgs.findIndex(m => m.get("1") === id);
  assert.ok(index > 0);
  Notes.load({}); Notes.bind(msgs); Notes.set(index, "Check " + id + " " + pw);
  const p = { text, opts: { q: "1=" + id, cols: id }, filters: [{ col: id, op: "range", v: id, v2: pw }],
    layout: [id], notes: Notes.all(), sel: index };
  const original = JSON.stringify(p), scan = ShareScan.scan(p);
  const decoded = await ShareCodec.decode(await ShareCodec.encode(safety.masked(p, scan, msgs)));
  for (const value of scan.values.keys()) assert.equal(JSON.stringify(decoded).includes(value), false, value);
  assert.equal(JSON.stringify(p), original);
  assert.equal(Notes.get(index), "Check " + id + " " + pw);
  const after = parse(decoded.text), alias = after[index].get("1");
  assert.equal(decoded.opts.q, "1=" + alias);
  assert.equal(decoded.filters[0].v, alias);
  assert.equal(decoded.filters[0].v2, "*".repeat(pw.length));
  assert.deepEqual(FixChain.link(after).root, FixChain.link(msgs).root);
  for (const m of after) for (const v of Object.values(FixCodec.verify(m.fields))) assert.equal(v.actual, v.declared);
  Notes.load(decoded.notes); Notes.bind(after);
  assert.equal(Notes.get(index), "Check " + alias + " " + "*".repeat(pw.length));
});

test("custom tags, free text, repeated messages, literal punctuation and malformed message notes", () => {
  const row = "35=D|1=1|54=1|44=1|34=913534|9879=AB.+$|58=see AB.+$ here|";
  const text = "8=FIX.4.4\n" + row + "\n" + row;
  const msgs = parse(text);
  Notes.load({}); Notes.bind(msgs); Notes.set(0, "Bad"); Notes.set(2, "Second AB.+$");
  const p = { text, notes: Notes.all() };
  const scan = ShareScan.scan(p, { sensitiveTags: ["9879", "34"] });
  assert.equal(scan.other, 4);
  const copy = safety.masked(p, scan, msgs);
  assert.match(copy.text, /1=\*\|54=1\|44=1/);
  assert.doesNotMatch(JSON.stringify(copy), /AB\.\+\$|913534/);
  Notes.load(copy.notes); Notes.bind(parse(copy.text));
  assert.equal(Notes.get(0), "Bad");
  assert.equal(Notes.get(1), "");
  assert.match(Notes.get(2), /^Second /);
});

test("short values are masked without breaking times, tag numbers, columns or chain roots", () => {
  const text = "2026-01-11 09:11:01 OUT user=ab 35=D|11=K12|1=1|2=11|553=ab|58=acct 11, lot 100 by ab|";
  const p = { text, opts: { q: "1=1 11=K12", cols: "1, 11, 151" }, layout: ["n", "11", "1"], chain: "f:11", notes: { "a.1": "acct:11 at 09:11" },
    filters: [{ col: "1", op: "eq", v: "1" }, { col: "54", op: "eq", v: "1" }] };
  const copy = ShareScan.maskPayload(p, ShareScan.scan(p, { dialect: "venue" }));
  assert.equal(copy.text, "2026-01-11 09:11:01 OUT user=** 35=D|11=K12|1=*|2=**|553=**|58=acct **, lot 100 by **|");
  assert.deepEqual({ ...copy.opts }, { q: "1=* 11=K12", cols: "1, 11, 151" });
  assert.deepEqual([...copy.layout, copy.chain, copy.notes["a.1"]], ["n", "11", "1", "f:11", "acct:** at 09:11"]);
  assert.deepEqual(Array.from(copy.filters, f => f.v), ["*", "1"]);
});

test("short names are masked next to = and in the filters of any column", () => {
  const p = { text: "ab=1 ab/xy cab 35=A|553=ab|554=xy|1=11|", notes: {},
    filters: [{ col: "58", op: "has", v: "ab" }, { col: "58", op: "has", v: "11" }, { col: "11", op: "eq", v: "ab" }, { col: "38", op: "eq", v: "11" }] };
  const copy = ShareScan.maskPayload(p, ShareScan.scan(p));
  assert.equal(copy.text, "**=1 **/** cab 35=A|553=**|554=**|1=**|");
  assert.deepEqual(Array.from(copy.filters, f => f.v), ["**", "**", "**", "11"]);
});

test("a filter keeps a long value its own column shows in the shared log", () => {
  const p = { text: "35=8|1=001C000101|11=001C000101|39=0|", notes: {},
    filters: [{ col: "11", op: "eq", v: "001C000101" }, { col: "37", op: "eq", v: "001C000101" }, { col: "1", op: "eq", v: "001C000101" }] };
  const copy = ShareScan.maskPayload(p, ShareScan.scan(p)), alias = /\|1=([^|]+)/.exec(copy.text)[1];
  assert.notEqual(alias, "001C000101");
  assert.deepEqual(Array.from(copy.filters, f => f.v), ["001C000101", alias, alias]);
});

test("a filter keeps a short value its own column shows in the shared log", () => {
  const p = { text: "35=8|553=ab|1=A|39=A|11=xy|", notes: {},
    filters: [{ col: "39", op: "eq", v: "A" }, { col: "39", op: "neq", v: "ab" }, { col: "11", op: "eq", v: "A" }, { col: "1", op: "eq", v: "A" }, { col: "553", op: "eq", v: "ab" }] };
  const copy = ShareScan.maskPayload(p, ShareScan.scan(p));
  assert.equal(copy.text, "35=8|553=**|1=*|39=A|11=xy|");
  assert.deepEqual(Array.from(copy.filters, f => f.v), ["A", "**", "*", "*", "**"]);
});

test("local save masks only passwords and their copies", () => {
  const p = { text: "35=A|1=FAKE001|553=Trader|554=OldFake|925=NewFake|", opts: { q: "NewFake" } };
  const copy = ShareScan.maskPayload(p, ShareScan.scan(p), true);
  assert.match(copy.text, /1=FAKE001\|553=Trader/);
  assert.doesNotMatch(JSON.stringify(copy), /OldFake|NewFake/);
  assert.equal(ShareScan.scan(copy).passwords.size, 0);
});

test("encrypted links round-trip and wrong, truncated and modified inputs have one error", async () => {
  const pw = "Example-123", payload = { text: demo };
  const hash = await Crypt.encodeLink(payload, pw);
  assert.match(hash, /^enc:/);
  assert.deepEqual(await Crypt.decodeLink(hash, pw), payload);
  const modified = hash.slice(0, 60) + (hash[60] === "a" ? "b" : "a") + hash.slice(61);
  for (const [s, key] of [[hash, "Wrong-123"], [hash.slice(0, -10), pw], [modified, pw]]) {
    await assert.rejects(Crypt.decodeLink(s, key), { message: "Sai mật khẩu hoặc dữ liệu đã hỏng." });
  }
});
