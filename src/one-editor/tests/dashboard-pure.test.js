// Run: node --test src/one-editor/tests/dashboard-pure.test.js
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const { D, S, P, X } = new Function("T", "I18n", ["js/extras/sql-on-tabs-pure.js", "js/extras/table-compare-by-key-pure.js", "js/extras/table-transpose-pivot-pure.js", "js/extras/data-reconcile-normalize-pure.js", "js/extras/dashboard-data-pure.js", "js/extras/dashboard-svg-pure.js", "js/extras/dashboard-export-html.js"].map(read).join("\n") + "\nreturn { D: DashData, S: DashSvg, P: SqlTabsPure, X: DashExport };")((s, a) => s.replace(/\{(\w+)\}/g, (m, k) => a?.[k] ?? m), { num: String, lang: "vi" });
const tab = (csv, lang = "CSV") => P.readTable(csv, lang, true), all = t => t.rows.map((r, i) => i), c = o => D.clean({ charts: [o] }).charts[0], draw = (t, o, idx = all(t)) => D.chart(t, idx, c(o));
const pts = r => r.points.map(p => [p.k, ...p.v]);

test("the same data as CSV, TSV, JSON gives the same totals and rows after a filter", () => {
  const rows = [["a", "1.5", "x"], ["b", "2", "x"], ["a", "3", "y"], ["a", "", "x"]], csv = "k,v,g\n" + rows.map(r => r.join(",")).join("\n");
  const tables = [tab(csv), tab(csv.replace(/,/g, "\t"), "TSV"), tab(JSON.stringify(rows.map(r => ({ k: r[0], v: r[1] === "" ? null : +r[1], g: r[2] }))), "JSON")];
  for (const t of tables) {
    const f = D.filter(t, [{ col: "k", op: "eq", v: "A" }]), r = draw(t, { type: "bar", x: "k", y: "v", agg: "sum" }, f.idx);
    assert.deepEqual([f.idx.length, r.total, pts(r), r.notes], [3, 4.5, [["a", 4.5]], [{ code: "blank", n: 1 }]]);
  }
});

test("null is not 0, text cells are counted out, each aggregate by hand", () => {
  const t = tab("k,v\na,2\na,4\nb,\nc,0\nd,n/a");
  assert.deepEqual(pts(draw(t, { type: "bar", x: "k", y: "v", agg: "sum", sort: "source" })), [["a", 6], ["b", null], ["c", 0], ["d", null]]);
  const by = agg => pts(draw(t, { type: "bar", x: "k", y: "v", agg, sort: "source" }))[0][1];
  assert.deepEqual(["sum", "avg", "min", "max", "count"].map(by), [6, 3, 2, 4, 2]);
  assert.deepEqual(draw(t, { type: "bar", x: "k", y: "v", agg: "sum" }).notes, [{ code: "notnum", n: 1 }, { code: "blank", n: 1 }]);
  assert.equal(draw(t, { type: "bar", x: "k", agg: "count" }).total, 5);
});

test("filters: text, numbers, dates, empty; a lost column is left out and named", () => {
  const t = tab("d,v\n2026-01-05,5\n06/01/2026,10\n,x\n2026-01-07,"), f = (op, v, col = "v") => D.filter(t, [{ col, op, v }]).idx;
  assert.deepEqual([f("gt", "5"), f("ge", "5"), f("ne", "5"), f("empty", ""), f("filled", ""), f("gt", "2026-01-05", "d"), f("has", "2026-01", "d"), f("lt", "abc")], [[1], [0, 1], [1, 2, 3], [3], [0, 1, 2], [1, 3], [0, 3], []]);
  assert.deepEqual(D.filter(t, [{ col: "zz", op: "eq", v: "1" }]), { idx: [0, 1, 2, 3], gone: ["zz"] });
  assert.equal(draw(t, { type: "bar", x: "d", agg: "count" }, []).error, "norows");
  assert.deepEqual(draw(t, { type: "bar", x: "q", y: "v", agg: "sum" }).gone, ["q"]);
});

test("line: real time order, missing days and bad dates told", () => {
  const r = draw(tab("d,v\n2026-01-09,1\n05/01/2026,2\n2026-01-06,3\n,9\n31/02/2026,9\n2026-01-07,1\n2026-01-08,1\n2026-01-05,1\n2026-01-12,1\n2026-01-12,1"), { type: "line", x: "d", y: "v", agg: "sum" });
  assert.deepEqual(pts(r).map(p => p[0]), ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-12"]);
  assert.deepEqual([r.points[0].v[0], r.total, r.notes], [3, 11, [{ code: "baddate", n: 2 }, { code: "gaps", n: 2 }]]);
});

test("pie: negative or zero totals are refused with a table; folding keeps the total", () => {
  assert.equal(draw(tab("k,v\na,5\nb,-1"), { type: "pie", x: "k", y: "v", agg: "sum" }).error, "negative");
  assert.equal(draw(tab("k,v\na,0"), { type: "pie", x: "k", y: "v", agg: "sum" }).error, "zero");
  const r = draw(tab("k,v\n" + Array.from({ length: 20 }, (_, i) => "k" + i + "," + (i + 1)).join("\n")), { type: "pie", x: "k", y: "v", agg: "sum" });
  assert.deepEqual([r.points.length, r.total, r.points.reduce((a, p) => a + p.v[0], 0), new Set(r.points.map(p => p.slot)).size], [8, 210, 210, 8]);
});

test("a filter never recolours a series; more than 7 become one “other”", () => {
  const t = tab("k,g\n" + Array.from({ length: 200 }, (_, i) => "k" + i % 3 + ",g" + i % 10).join("\n")), slot = (r, k) => r.series.find(s => s.k === k)?.slot, full = draw(t, { type: "bar", x: "k", g: "g", agg: "count" }), part = draw(t, { type: "bar", x: "k", g: "g", agg: "count" }, D.filter(t, [{ col: "g", op: "eq", v: "g3" }]).idx);
  assert.deepEqual([full.series.length, slot(full, D.OTHER)], [8, -1]);
  assert.equal(slot(part, "g3"), slot(full, "g3"));
  assert.equal(full.points.flatMap(p => p.v).reduce((a, b) => a + b, 0), 200);
});

test("drill-down rows add up to the mark, also for folded ones", () => {
  const t = tab("k,g,v\n" + Array.from({ length: 500 }, (_, i) => `k${i % 60},g${i % 9},${i}`).join("\n")), o = c({ type: "bar", x: "k", g: "g", y: "v", agg: "sum" }), idx = all(t), r = D.chart(t, idx, o), used = [];
  for (const p of r.points) r.series.forEach((s, j) => { const l = D.rowsOf(t, idx, o, r, p, s.k); used.push(...l); assert.equal(l.reduce((a, i) => a + +t.rows[i][2], 0), p.v[j] ?? 0); });
  assert.equal(new Set(used).size, 500);
  assert.equal(used.length, 500);
  assert.deepEqual([r.points.length, r.points.at(-1).k], [40, D.OTHER]);
});

test("drawn samples are told, totals use every row", () => {
  const t = tab("x,y\n" + Array.from({ length: 10000 }, (_, i) => i + "," + i).join("\n")), s = draw(t, { type: "scatter", x: "x", y: "y" }), l = draw(t, { type: "line", x: "x", y: "y", agg: "sum" });
  assert.deepEqual([s.dots.length, s.rows, s.notes], [2000, 10000, [{ code: "sampled", n: 10000, shown: 2000 }]]);
  assert.deepEqual([l.points.length, l.total, l.points.at(-1).at], [500, 49995000, 9999]);
});

test("pictures: labels escaped, well-formed numbers, negative and single points", () => {
  const evil = tab('k,v\n"<script>alert(1)</script>",5\n"a""&b",-3\n🚀 dài lắm luôn đó nhé bạn,0'), o = { w: 500, colors: S.LIGHT, label: X.label, num: String, short: X.short, title: '"x"' };
  for (const type of ["bar", "line", "scatter", "pie"]) {
    const r = draw(evil, { type, x: type === "scatter" ? "v" : "k", y: "v", agg: type === "pie" ? "count" : "sum" }), d = S.draw(r, o);
    assert.ok(!/<script|NaN|undefined|Infinity/.test(d.svg), type + d.svg.match(/.{40}(NaN|undefined|Infinity|<script).{40}/));
    assert.equal(d.marks.length, 3, type);
  }
  assert.deepEqual([S.ticks(0, 100), S.ticks(-3, 5), S.ticks(5, 5).length > 1], [[0, 20, 40, 60, 80, 100], [-4, -2, 0, 2, 4, 6], true]);
});

test("exported page: Vietnamese kept, no other column, no script; options cleaned; first guess", () => {
  const t = tab("mã,ngày,giá,bí_mật\nĐà Nẵng,2026-01-01,5,TOPSECRET\nHuế,2026-01-02,7,TOPSECRET2"), g = D.guess(t);
  assert.deepEqual(g.charts.map(x => x.type), ["line", "bar", "table"]);
  const l = [{ type: "bar", x: "mã", y: "giá", agg: "sum" }, { type: "table", x: "mã", y: "giá", agg: "sum" }].map(x => ({ c: c(x), r: draw(t, x) })), h = X.page(l, "2");
  assert.ok(/Đà Nẵng/.test(h) && !/TOPSECRET|bí_mật|<scr|https?:\/\/(?!www\.w3\.org)/.test(h));
  const o = D.clean({ charts: [{ type: "evil", x: 5, agg: "zz" }, null, ...Array(30).fill({ x: "a" })], filters: "x", junk: 1 });
  assert.deepEqual([o.charts.length, o.charts[0], Object.keys(o)], [12, { title: "", type: "bar", x: "", y: "", g: "", agg: "count", sort: "value" }, ["v", "set", "filters", "charts"]]);
});

test("200,000 rows in reasonable time", () => {
  const t = { cols: ["k", "g", "v"], rows: Array.from({ length: 200000 }, (_, i) => ["k" + i % 5000, "g" + i % 20, String(i % 97)]) }, at = Date.now();
  assert.ok(draw(t, { type: "bar", x: "k", g: "g", y: "v", agg: "sum" }).total > 0 && Date.now() - at < 5000, Date.now() - at + " ms");
});

test("legend: only the series still drawn, same colour as before the filter", () => {
  const t = tab("k,v,g\na,1,x\na,2,y\nb,3,y"), o = { w: 600, label: String, num: String, short: String }, spec = { type: "bar", x: "k", y: "v", g: "g", agg: "sum" };
  const full = S.draw(draw(t, spec), o).svg, part = S.draw(draw(t, spec, [1, 2]), o).svg, color = (svg, n) => new RegExp('fill="([^"]+)"/><text[^>]*>' + n + "<").exec(svg)?.[1];
  assert.ok(color(full, "x") && color(full, "y"));
  assert.deepEqual([color(part, "x"), color(part, "y")], [undefined, color(full, "y")]);
});

test("axis steps: huge, close, tiny and endless values end and cover the range", () => {
  for (const [lo, hi] of [[1e18, 1e18 + 128], [202612240000001, 202612240000050], [0, 0.0004], [1e18, 1e18], [-1e300, 1e300], [0.1, 0.30000000000000004]]) {
    const t = S.ticks(lo, hi, 6);
    assert.ok(t.length > 1 && t.length < 60 && new Set(t).size === t.length && t[0] <= lo && t.at(-1) >= hi - (hi - lo) / 1000, lo + "…" + hi + ": " + t);
  }
  assert.deepEqual(S.ticks(0, Infinity), [0, 1]);
  const ids = tab("id,v\n" + Array.from({ length: 50 }, (_, i) => "2026122400000000" + String(i + 1).padStart(2, "0") + "," + i).join("\n")), r = draw(ids, { type: "line", x: "id", y: "v", agg: "sum" });
  assert.deepEqual([r.xk, r.points.length], ["text", 50]);
});

test("an offset does not move a row to another day; small numbers are not shown as 0", () => {
  const t = tab("d,v\n2026-12-24T00:30:00+07:00,1\n2026-12-24T23:30:00Z,2\n24-12-2026,3");
  assert.deepEqual(pts(draw(t, { type: "line", x: "d", y: "v", agg: "sum" })), [["2026-12-24", 3], ["2026-12-24 00:30", 1], ["2026-12-24 23:30", 2]]);
  assert.equal(D.filter(t, [{ col: "d", op: "ge", v: "2026-12-24" }]).idx.length, 3);
  assert.deepEqual([X.num(0.0004), X.num(5.123456), X.short(0.0004), X.short(0), X.num(0.1 + 0.2)], ["0,0004", "5,123456", "0,0004", "0", "0,3"]);
  assert.deepEqual([{ col: "v", op: "eq", v: "" }, { col: "zz", op: "eq", v: "1" }, { col: "v", op: "empty", v: "" }].map(f => D.isLive(t, f)), [false, false, true]);
});
