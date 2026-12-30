// "table-compare" op: left = the source tab, right = a CSV / TSV / JSON-array tab or an xlsx sheet picked in the pane; compare + Match & Fill in a Blob Worker when both tables have > 50k lines, else on the page (same handlers).
// Handlers keep the parsed tables (by hash) and the last result, so a filter / export / fill does not parse again.
function tableCompareWorkerHandlers() {
  const P = SqlTabsPure, C = TableCmp, tb = { L: null, R: null }, hash = { L: "", R: "" }, ids = new Map();
  let res = null, o = null;
  function table(s, t) {
    const h = P.hash(t.text) + "|" + t.lang;
    if (hash[s] !== h) { hash[s] = ""; tb[s] = P.readTable(t.text, t.lang, true); hash[s] = h; res = null; }
    return tb[s];
  }
  const order = show => { if (!ids.has(show)) ids.set(show, C.order(res, show)); return ids.get(show); };
  const page = (show, from, n) => { const all = order(show); return { show, total: all.length, rows: all.slice(from, from + n).map(i => C.rowAt(tb.L, tb.R, res, i)) }; };
  const need = () => { if (!res) throw new Error("no result"); };
  return {
    // d: { left, right: { text, lang }, o, n, textRows } → columns, chosen keys, stats, the first page of the filter + its CSV head (an unknown key column is { error }).
    compare(d) {
      const L = table("L", d.left), R = table("R", d.right);
      o = C.clean(d.o);
      if (!o.keys.length) o.keys = C.guessKeys(L, R);
      const cols = { L: L.cols, R: R.cols };
      res = null;
      ids.clear();
      try { res = C.compare(L, R, o); } catch (e) { if (!e.code) throw e; return { cols, keys: o.keys, error: { code: e.code, missing: e.missing || [] } }; }
      const t = C.csvTable(L, R, res, o, order(o.show).slice(0, d.textRows));
      return { cols, keys: o.keys, stats: res.stats, dups: res.dups, cmp: res.cmp, skipped: res.skipped, page: page(o.show, 0, d.n), csv: P.toCsv(t.cols, t.rows), extra: { L: L.extra || 0, R: R.extra || 0 } };
    },
    page(d) { need(); return page(d.show, d.from || 0, d.n); },
    csv(d) { need(); const t = C.csvTable(tb.L, tb.R, res, o, order(d.show)); return d.table ? JSON.stringify(t) : P.toCsv(t.cols, t.rows); },
    fill(d) {
      const f = C.fill(table("L", d.left), table("R", d.right), C.clean(d.o));
      return { csv: P.toCsv(f.cols, f.rows), rows: f.rows.length, filled: f.filled, unmatched: f.unmatched.slice(0, 1000), unmatchedN: f.unmatched.length, dupR: f.dupR, added: f.added, into: f.into };
    },
  };
}

const TableCmpOp = (() => {
  const OP = "table-compare", SHOW = 1000, BIG = 50000, TIMEOUT = 120000;
  let worker = null, local = null, cur = null;
  const big = () => worker ??= BlobWorker.create({ libs: [], code: () => "const SqlTabsPure = (" + sqlTabsPureFactory + ")();\nconst TableCmp = (" + tableCompareFactory + ")();\nconst HANDLERS = (" + tableCompareWorkerHandlers + ")();" });
  const small = () => local ??= { h: tableCompareWorkerHandlers(), call: async (type, d) => local.h[type](d) };
  const opts = srcId => PowerUi.opts(srcId, OP, TableCmp.clean, () => TableCmp.clean({}));
  const isXlsx = d => !!d?.hex && FileOpen.binKind(d.name) === "xlsx";
  const lines = s => { let n = 0; for (let i = s.indexOf("\n"); i >= 0; i = s.indexOf("\n", i + 1)) n++; return n; };
  const warn = msg => Object.assign(new Error(msg), { warn: true });

  // Tables to compare with: open CSV / TSV / JSON-array tabs and xlsx tabs, the source left out.
  function candidates(src) {
    const out = SqlOp.dataTabs(src).filter(d => d !== src);
    for (const g of Views.groups.slice(0, Views.count)) for (const id of g.tabs) { const d = Docs.get(id); if (isXlsx(d) && d !== src && !out.includes(d)) out.push(d); }
    return out;
  }
  async function sideOf(doc) {
    if (!isXlsx(doc)) return { text: Docs.text(doc), lang: Docs.effectiveLang(doc), label: doc.name };
    const s = await OfficeOp.sheetText(doc);
    return { text: s.text, lang: "CSV", label: doc.name + " · " + s.name };
  }

  // Both tables of a source → the engine (worker when big) and its compare result.
  const shown = new Map();
  async function compare(srcId, again) {
    const src = Docs.get(srcId), o = opts(srcId), list = candidates(src), named = list.find(d => d.name === o.right), right = named || list[0];
    if (again && o.right && !named) throw warn(T("Không thấy tab “{name}” — mở lại hoặc chọn bảng phải khác.", { name: o.right }));
    if (!right) return { list, none: true };
    o.right = right.name;
    const L = await sideOf(src), R = await sideOf(right), eng = lines(L.text) + lines(R.text) > BIG ? big() : small();
    const r = await eng.call("compare", { left: L, right: R, o, n: SHOW, textRows: SHOW }, { timeout: TIMEOUT });
    cur = { srcId, eng, L, R, sig: SqlTabsPure.hash(L.text) + SqlTabsPure.hash(R.text) };
    o.keys = r.keys;
    return { list, r, L, R, eng, sig: cur.sig };
  }
  async function engineOf(srcId) {
    if (!Docs.get(srcId)) throw new Error(T("Tab nguồn của kết quả này đã đóng."));
    if (cur?.srcId === srcId) return cur;
    await compare(srcId, true);
    // The pane shows an older result: draw the new one instead of handing out rows it never showed.
    if (cur?.srcId === srcId && shown.has(srcId) && shown.get(srcId) !== cur.sig) { OutputLink.run(Docs.get(srcId), OP, true); throw warn(T("Dữ liệu 2 bảng đã đổi từ lần so trước — đã so lại, hãy thao tác lại trên kết quả mới.")); }
    if (cur?.srcId !== srcId) throw new Error(T("Mở thêm 1 tab bảng (CSV / TSV / JSON-mảng / xlsx) để so với tab này."));
    return cur;
  }
  // A restarted worker lost its result ("no result"): compare once more, then retry.
  async function call(srcId, type, d) {
    try { return await (await engineOf(srcId)).eng.call(type, d, { timeout: TIMEOUT }); } catch (e) {
      if (e.message !== "no result") throw e;
      cur = null;
      return (await engineOf(srcId)).eng.call(type, d, { timeout: TIMEOUT });
    }
  }

  async function run(t, c) {
    const x = await compare(c.id), o = opts(c.id), base = { kind: "tblcmp", srcId: c.id, left: Docs.get(c.id).name, tabs: x.list.map(d => d.name), o };
    if (x.none) return { text: "", view: { ...base, none: true }, error: warn(T("Mở thêm 1 tab bảng (CSV / TSV / JSON-mảng / xlsx) để so với tab này.")) };
    PowerUi.saveOpts(c.id, OP, o);
    shown.set(c.id, x.sig);
    const r = x.r, view = { ...base, ...r, right: x.R.label, big: x.eng === worker };
    if (r.error) return { text: "", view, error: warn(r.error.code === "nokey" ? T("Hai bảng không có cột nào trùng tên — chọn cột khoá.") : T("Không có cột khoá “{cols}” ở cả 2 bảng.", { cols: r.error.missing.join(", ") })) };
    const s = r.stats, n = I18n.num;
    const notes = [T("Khớp {same} · khác {diff} · chỉ trái {left} · chỉ phải {right}.", { same: n(s.same), diff: n(s.diff), left: n(s.left), right: n(s.right) })];
    if (s.nullL || s.nullR) notes.push(T("Dòng có khoá rỗng (không khớp, như NULL trong SQL): {l} bên trái, {r} bên phải — đã tính vào chỉ trái / chỉ phải.", { l: n(s.nullL), r: n(s.nullR) }));
    if (s.dupL || s.dupR) notes.push(T("Khoá trùng: {l} khoá bên trái, {r} khoá bên phải (mỗi cặp được so riêng, như JOIN).", { l: n(s.dupL), r: n(s.dupR) }));
    const sk = r.skipped, names = a => a.slice(0, 10).join(", ") + (a.length > 10 ? "…" : "");
    if (sk.L.length) notes.push(T("Cột chỉ có ở bảng trái, không được so: {cols}", { cols: names(sk.L) }));
    if (sk.R.length) notes.push(T("Cột chỉ có ở bảng phải, không được so: {cols}", { cols: names(sk.R) }));
    const ex = r.extra || {};
    if (ex.L || ex.R) notes.push(T("Dòng có nhiều ô hơn tiêu đề (ô thừa bị bỏ): {l} bên trái, {r} bên phải.", { l: n(ex.L || 0), r: n(ex.R || 0) }));
    return { text: r.csv, view, notes, tone: s.diff || s.left || s.right || s.dupL || s.dupR || ex.L || ex.R || sk.L.length || sk.R.length ? "warn" : "good" };
  }

  // Pane: new options ⇒ compare again; a filter only pages the kept result.
  function set(srcId, o) {
    PowerUi.saveOpts(srcId, OP, TableCmp.clean(o));
    const src = Docs.get(srcId);
    if (src) OutputLink.run(src, OP);
  }
  async function page(srcId, show, from = 0) {
    const o = opts(srcId);
    o.show = TableCmp.SHOW.includes(show) ? show : "all";
    PowerUi.saveOpts(srcId, OP, o);
    return call(srcId, "page", { show: o.show, from, n: SHOW });
  }
  const csvOf = (srcId, show, table = false) => call(srcId, "csv", { show, table });

  async function fill(srcId, gi) {
    const c = await engineOf(srcId), r = await c.eng.call("fill", { left: c.L, right: c.R, o: opts(srcId) }, { timeout: TIMEOUT });
    const name = Docs.get(srcId).name.replace(/\s*⇢.*$/, "").replace(/\.[^.]*$/, "") + "-filled.csv";
    Views.open(Docs.create({ kind: "temp", name, lang: "CSV", text: r.csv }), gi, true);
    const miss = r.unmatched.slice(0, 5).map(u => u.line).join(", ");
    StatusBar.msg(T("⇢ Match & Fill: {filled} ô được điền ({cols}).", { filled: I18n.num(r.filled), cols: [...r.added, ...r.into].join(", ") || "—" })
      + (r.unmatchedN ? " " + T("{n} dòng không khớp khoá (dòng {lines}…).", { n: I18n.num(r.unmatchedN), lines: miss }) : "")
      + (r.dupR ? " " + T("Bảng phải có {n} dòng trùng khoá — lấy dòng đầu (như VLOOKUP).", { n: I18n.num(r.dupR) }) : ""), r.unmatchedN || r.dupR ? "warn" : "good");
    return r;
  }

  // #pako: link with both tables + options (an xlsx sheet is binary: no link).
  async function share(srcId) {
    const src = Docs.get(srcId), right = src && candidates(src).find(d => d.name === opts(srcId).right);
    if (!src || !right) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    if (isXlsx(src) || isXlsx(right)) { StatusBar.msg(T("Sheet xlsx là nhị phân — không đi theo link được; “Mở sheet thành CSV” rồi so 2 tab CSV."), "warn"); return; }
    const tab = d => ({ n: d.name, l: d.lang || "", t: Docs.text(d) });
    await PowerUi.shareLink({ v: 1, views: [[tab(src), tab(right)], []], run: OP, opts: opts(srcId) }, n => T("🔗 Đã chép link so sánh bảng ({n} ký tự) — mở link là nạp 2 bảng và so lại.", { n }));
  }

  return { run, set, page, csvOf, fill, share, opts, candidates, sideOf };
})();
