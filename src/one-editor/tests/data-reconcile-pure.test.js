// Data reconciliation (phase 21c): normalising, 1:1 and grouped matching, conservation of rows and money, guarded CSV, saved config.
const { test } = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const ctx = vm.createContext({ console });
vm.runInContext(["js/extras/data-reconcile-normalize-pure.js", "js/extras/data-reconcile-engine-pure.js", "js/core/csv-write-safe-pure.js"].map(f => fs.readFileSync(path.join(__dirname, "..", f), "utf8")).join("\n") + "\nObject.assign(globalThis, { ReconNorm, Recon, CsvSafe });", ctx);
const { ReconNorm: N, Recon: R, CsvSafe } = ctx, plain = v => JSON.parse(JSON.stringify(v));
const S = { num: ".", date: "dmy" }, tab = (cols, ...rows) => ({ cols: cols.split(","), rows: rows.map(r => r.split("|").map(v => v === "" ? null : v)) });
const go = (a, b, o) => { const c = R.clean(o), r = R.run(a, b, c); return { ...r, at: i => plain(R.groupAt(a, b, r, i)), csv: (show, kind) => R.csv(a, b, r, show, kind, CsvSafe.row).join("") }; };
const num = (tol = "0", agg = "sum", kind = "number") => ({ l: "amt", r: "amt", kind, agg, tol }), key = { l: "id", r: "id" };

test("cells: exact decimals, formats, currency, units, dates, statuses; empty and bad are not zero", () => {
  const c = (v, k, side = S, x = {}) => { const r = N.cell(v, { kind: k, ...x }, side); return r.k === "ok" ? r.s : r.k; };
  assert.equal(N.str(N.add(N.decimal("0.1", ".").d, N.decimal("0.2", ".").d)), "0.3");
  assert.deepEqual(["1,234.50", "1 234.5", "(1,000)", "-5", "1.234,5", "1,23", "", "  ", "abc", "1e3", "12345678901234567890.12"].map(v => c(v, "number")), ["1234.5", "1234.5", "-1000", "-5", "bad", "bad", "empty", "empty", "bad", "1000", "12345678901234567890.12"]);
  assert.deepEqual(["1.234.567,89", "1.000", "1,5"].map(v => c(v, "number", { num: "," })), ["1234567.89", "1000", "1.5"]);
  assert.deepEqual(["1,000 VND", "$5", "-$5.10", "10đ", "usd 7", "5 dollars"].map(v => c(v, "money")), ["1000 VND", "5 USD", "-5.1 USD", "10 VND", "7 USD", "bad"]);
  assert.equal(c("1.5", "money", S, { unit: 3 }), "1500");
  assert.deepEqual(["05/12/2026", "2026-12-05", "20261205", "31/02/2026", "12/25/2026", "2026-12-05 23:30"].map(v => c(v, "date")), ["2026-12-05", "2026-12-05", "2026-12-05", "bad", "bad", "2026-12-05"]);
  assert.equal(c("12/05/2026", "date", { date: "mdy" }), "2026-12-05");
  assert.equal(c("2026-12-05T01:00:00+07:00", "datetime"), "2026-12-04 18:00:00");
  assert.deepEqual([c("done", "status", S, { map: N.statusMap("done = MATCHED") }), c("new", "status"), c("007", "text"), c(" A ", "text")], ["MATCHED", "NEW", "007", "A"]);
  assert.equal(N.cell("1,000", { kind: "number" }, S).fix, "group");
});

test("JSON numbers keep every digit", () => {
  assert.deepEqual(plain(N.readJson('[{"id":"007","n":12345678901234567890.10,"o":{"a":1},"s":"5"},{"id":"8","n":null}]')), { cols: ["id", "n", "o", "s"], rows: [["007", "12345678901234567890.10", '{"a":1}', "5"], ["8", null, null, null]] });
  assert.throws(() => N.readJson("{}"), /array of objects/);
});

test("60 + 40 against 30 + 70; 71 with tolerance 0 and 1", () => {
  const a = tab("id,amt", "A|60", "A|40"), b = tab("id,amt", "A|30", "A|70"), b1 = tab("id,amt", "A|30", "A|71"), o = tol => ({ mode: "group", keys: [key], cols: [num(tol)] });
  let g = go(a, b, o("0")).at(0);
  assert.deepEqual([g.st, g.nl, g.nr, g.cols[0].a, g.cols[0].b, g.cols[0].diff], ["match", 2, 2, "100", "100", ""]);
  g = go(a, b1, o("0")).at(0);
  assert.deepEqual([g.st, g.cols[0].diff], ["diff", "+1"]);
  g = go(a, b1, o("1")).at(0);
  assert.deepEqual([g.st, g.cols[0].diff], ["within", "+1"]);
  assert.equal(go(a, b1, o("0.99")).at(0).st, "diff");
});

test("1:1: only unique keys pair; empty, repeated and unreadable keys go to check, codes keep zeros", () => {
  const a = tab("id,amt", "1|5", "2|5", "2|6", "|7", "007|1", "x|"), b = tab("id,amt", "1|5.00", "2|5", "7|1", "x|0", "z|9"), r = go(a, b, { mode: "one", keys: [key], cols: [num()] });
  assert.deepEqual(plain(r.groups.map((g, i) => [r.at(i).key[0], g.st, g.why, g.l.length, g.r.length])), [["1", "match", "", 1, 1], ["2", "check", "keydup", 2, 1], [null, "check", "keyempty", 1, 0], ["007", "left", "", 1, 0], ["x", "diff", "", 1, 1], ["7", "right", "", 0, 1], ["z", "right", "", 0, 1]]);
  assert.equal(r.at(4).cols[0].why, "emptyL");
  const d = go(tab("id,amt", "31/12/2026|1", "2026-13-01|1"), tab("id,amt", "2026-12-31|1"), { keys: [{ ...key, kind: "date" }], cols: [num()] });
  assert.deepEqual(plain(d.groups.map(g => [g.st, g.why])), [["match", ""], ["check", "keybad"]]);
});

test("groups: sum with a gap or a bad number, mixed values, currencies, counts, date tolerance", () => {
  const o = (cols, x) => ({ mode: "group", keys: [key], cols, ...x });
  const one = (a, b, c) => { const g = go(tab("id,amt", ...a.map(v => "A|" + v)), tab("id,amt", ...b.map(v => "A|" + v)), o([c])).at(0); return [g.st, g.why, g.cols[0].diff]; };
  assert.deepEqual(one(["60", ""], ["60"], num()), ["check", "partialL", ""]);
  assert.deepEqual(one(["60"], ["x1"], num()), ["check", "badR", ""]);
  assert.deepEqual(one([""], [""], num()), ["match", "", ""]);
  assert.deepEqual(one(["5 USD", "10 VND"], ["10 VND", "5 USD"], num("0", "sum", "money")), ["match", "", ""]);
  assert.deepEqual(one(["5 USD"], ["5 VND"], num("100", "sum", "money")), ["diff", "", "-5 USD; +5 VND"]);
  assert.deepEqual(one(["5 USD"], ["5"], num("0", "sum", "money")), ["check", "currency", ""]);
  assert.deepEqual(one(["a", "b"], ["a"], { l: "amt", r: "amt", kind: "text", agg: "same" }), ["check", "mixedL", ""]);
  assert.deepEqual(one(["a", "b", ""], ["c", "d"], { l: "amt", r: "amt", kind: "text", agg: "count" }), ["match", "", ""]);
  assert.deepEqual(one(["2026-12-24"], ["25/12/2026"], { l: "amt", r: "amt", kind: "date", tol: "1" }), ["within", "", "+1d"]);
});

test("rows and money are conserved, each row is in one group, CSV is guarded", () => {
  let x = 7;
  const rnd = n => (x = (x * 48271) % 2147483647) % n, make = () => ({ cols: ["id", "amt", "note"], rows: Array.from({ length: 3000 }, () => [rnd(20) ? "K" + rnd(900) : null, rnd(30) ? rnd(100000) / 100 + "" : rnd(2) ? "?" : null, "=SUM(A1)"]) });
  const a = make(), b = make(), cents = t => t.rows.reduce((s, r) => s + (r[1] && r[1] !== "?" ? Math.round(r[1] * 100) : 0), 0);
  for (const mode of ["one", "group"]) {
    const r = go(a, b, { mode, keys: [key], cols: [num("5"), { l: "note", r: "note", kind: "text" }] }), sum = o => Object.values(o).reduce((s, n) => s + n, 0);
    for (const [s, t] of [["l", a], ["r", b]]) assert.deepEqual([...r.groups.flatMap(g => g[s])].sort((p, q) => p - q), t.rows.map((_, i) => i));
    assert.deepEqual([sum(r.stats.L), sum(r.stats.R), sum(r.stats.groups)], [3000, 3000, r.groups.length]);
    assert.deepEqual([Math.round(r.totals[0].L.all.sum * 100), Math.round(r.totals[0].R.all.sum * 100)], [cents(a), cents(b)]);
    const d = r.csv("all", "detail").trimEnd().split("\n"), one = R.ST.map(s => r.csv(s, "detail").trimEnd().split("\n").length - 1);
    assert.equal(d.length, 6001);
    assert.equal(one.reduce((s, n) => s + n, 0), 6000);
    assert.ok(d.slice(1).every(l => l.includes("'=SUM(A1)") && !/,=/.test(l)));
    assert.equal(r.csv("all", "summary").trimEnd().split("\n").length - 1, r.groups.length);
  }
});

test("config: no data, no right tab; missing columns found again; untrusted options bounded", () => {
  const c = plain(R.config({ right: "secret.csv", keys: [key], cols: [{ ...num("1,5"), agg: "zz", ul: 5 }], rows: [["x"]], junk: 1 }));
  assert.deepEqual(Object.keys(c).sort(), ["L", "R", "cols", "keys", "mode", "set", "v"]);
  assert.deepEqual([c.cols[0].tol, c.cols[0].agg, c.cols[0].ul], ["1.5", "same", 0]);
  assert.deepEqual(plain(R.missing(tab("id"), tab("id,amt"), R.clean(c))), [{ side: "L", col: "amt" }]);
  assert.equal(R.tolOf("abc"), null);
  assert.equal(R.clean({ keys: Array(99).fill(key), cols: "x" }).keys.length, 10);
});

test("guess: key, kinds and number format from the values", () => {
  const g = plain(R.guess(tab("order_id,Amount,day,status", "007|1.234.567,5|25/12/2026|ok"), tab("Order_ID,amount,day,status", "007|1,234,567.5|12/25/2026|ok")));
  assert.deepEqual([g.keys[0].l, g.keys[0].r, g.L, g.R, g.cols.map(c => c.kind)], ["order_id", "Order_ID", { num: ",", date: "dmy" }, { num: ".", date: "mdy" }, ["number", "date", "status"]]);
});

test("100,000 rows a side in reasonable time", () => {
  const make = k => ({ cols: ["id", "amt"], rows: Array.from({ length: 100000 }, (_, i) => ["K" + (i % 60000), String((i * k) % 9973)]) }), t = Date.now(), r = go(make(3), make(7), { mode: "group", keys: [key], cols: [num()] });
  assert.equal(r.groups.length, 60000);
  assert.ok(Date.now() - t < 15000, Date.now() - t + " ms");
});

test("review: status map ignores case, a day keeps the written date, a doubtful format and unused columns are told", () => {
  const c = (v, x, side = S) => N.cell(v, x, side);
  assert.equal(c("Done", { kind: "status", map: N.statusMap("Done = Filled") }).s, c("Filled", { kind: "status", map: N.statusMap("Done = Filled") }).s);
  assert.deepEqual([c("2026-12-05T01:00:00+07:00", { kind: "date" }).s, c("10 vnđ", { kind: "money" }).s], ["2026-12-05", "10 VND"]);
  const a = tab("id,amt,only", "1|1,234|x"), b = tab("id,amt", "1|1.234"), o = R.guess(a, b);
  assert.deepEqual(plain([R.unused(a, b, o), R.doubtful(a, b, R.clean({ keys: [key], cols: [num()] }))]), [{ L: ["only"], R: [] }, [{ side: "L", col: "amt" }, { side: "R", col: "amt" }]]);
  assert.deepEqual(plain(R.doubtful(tab("id,amt", "1|1,234", "2|1,234.5"), tab("id,amt", "1|0.125"), R.clean({ keys: [key], cols: [num()] }))), []);
  const many = { cols: ["id", ...Array.from({ length: 45 }, (_, i) => "c" + i)], rows: [] };
  assert.equal(R.unused(many, many, R.guess(many, many)).L.length, 5);
  const late = { cols: ["id", "code"], rows: Array.from({ length: 300 }, (_, i) => [String(i), i === 299 ? "007" : "12"]) };
  assert.equal(R.guess(late, late).cols[0].kind, "text");
});
