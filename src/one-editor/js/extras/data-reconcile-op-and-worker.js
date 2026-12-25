// "reconcile" op: left = the source tab, right = a CSV / TSV / JSON-array tab or an xlsx sheet; read, matched and exported in a Blob Worker when both have > 20k lines, else on the page (same handlers).
function reconWorkerHandlers() {
  const tb = { L: null, R: null }, hash = { L: "", R: "" };
  let res = null, o = null;
  function table(s, t) {
    const h = SqlTabsPure.hash(t.text) + "|" + t.lang + "|" + t.text.length;
    if (hash[s] !== h) { hash[s] = ""; tb[s] = t.lang === "JSON" ? ReconNorm.readJson(t.text.replace(/^\ufeff/, "")) : SqlTabsPure.readTable(t.text, t.lang, true); hash[s] = h; }
    return tb[s];
  }
  const need = () => { if (!res) throw new Error("no result"); };
  const page = (show, from, n) => { const all = Recon.sorted(res, show); return { show, total: all.length, rows: all.slice(from, from + n).map(i => Recon.groupAt(tb.L, tb.R, res, i)) }; };
  return {
    // d: { left, right: { text, lang }, o, n } → columns, the options used, stats, first page + its CSV; missing columns are { missing }.
    run(d, progress) {
      res = null;
      const L = table("L", d.left), R = table("R", d.right), cols = { L: L.cols, R: R.cols }, extra = { L: L.extra || 0, R: R.extra || 0 }, open = { L: L.open || 0, R: R.open || 0 };
      o = d.o.set ? Recon.clean(d.o) : { ...Recon.guess(L, R), right: d.o.right, show: d.o.show, set: true };
      const missing = Recon.missing(L, R, o);
      if (missing.length || !o.keys.length) return { cols, o, missing, extra, open };
      res = Recon.run(L, R, o, progress);
      return { cols, o, missing, extra, open, unused: Recon.unused(L, R, o), doubt: Recon.doubtful(L, R, o), stats: res.stats, totals: res.totals, fixes: res.fixes, page: page(o.show, 0, d.n), csv: Recon.csv(L, R, res, o.show, "summary", CsvSafe.row, d.n).join("") };
    },
    page(d) { need(); return page(d.show, d.from || 0, d.n); },
    rows(d) { need(); return Recon.rowsAt(tb.L, tb.R, res, d.i, d.n); },
    // Groups of some statuses as one table; dot = columns already normalised to "." decimals. "+5" loses its sign so Excel can add it up.
    table(d) {
      need();
      const rows = [], nk = o.keys.length;
      let cols = [];
      for (const show of d.shows) Recon.csv(tb.L, tb.R, res, show, "summary", x => x).forEach((r, i) => { if (!i) cols = r; else rows.push(r.map((v, c) => typeof v === "string" && c >= 5 + nk ? v.replace(/^\+(?=\d+(?:\.\d+)?$)/, "") : v)); });
      return { n: rows.length, text: JSON.stringify({ cols, rows, dot: o.cols.flatMap((c, i) => Recon.isNum(c) ? [0, 1, 2].map(k => 5 + nk + i * 3 + k) : []) }), stats: res.stats, totals: res.totals };
    },
    csv(d) { need(); return new Blob(["\ufeff", ...Recon.csv(tb.L, tb.R, res, d.show, d.kind, CsvSafe.row)], { type: "text/csv" }); },
  };
}

const ReconOp = (() => {
  const OP = "reconcile", SHOW = 500, BIG = 20000, TIMEOUT = 180000;
  let worker = null, local = null, cur = null, running = 0;
  const shown = new Map();
  const busyFns = new Set(), setBusy = (b, p) => { running += b; busyFns.forEach(f => f(running > 0, p)); };
  const big = () => worker ??= BlobWorker.create({ libs: [], code: () => "const SqlTabsPure = (" + sqlTabsPureFactory + ")();\nconst ReconNorm = (" + reconNormFactory + ")();\nconst Recon = (" + reconFactory + ")(ReconNorm);\nconst CsvSafe = (" + csvSafeFactory + ")();\nconst HANDLERS = (" + reconWorkerHandlers + ")();" });
  const small = () => local ??= { h: reconWorkerHandlers(), call: async (type, d) => local.h[type](d) };
  const opts = srcId => PowerUi.opts(srcId, OP, Recon.clean, () => Recon.clean({}));
  const lines = s => { let n = 0; for (let i = s.indexOf("\n"); i >= 0; i = s.indexOf("\n", i + 1)) n++; return n; };
  const warn = msg => Object.assign(new Error(msg), { warn: true });

  async function compare(srcId, quiet) {
    const src = Docs.get(srcId), o = opts(srcId), list = TableCmpOp.candidates(src), right = o.right ? list.find(d => d.name === o.right) : list[0];
    if (!right) return { list, none: true, gone: o.right };
    await PowerUi.fresh(src);
    await PowerUi.fresh(right);
    const L = await TableCmpOp.sideOf(src), R = await TableCmpOp.sideOf(right), eng = lines(L.text) + lines(R.text) > BIG ? big() : small();
    if (!quiet) setBusy(1, 0);
    try {
      const r = await eng.call("run", { left: L, right: R, o: { ...o, right: right.name }, n: SHOW }, { timeout: TIMEOUT, progress: p => busyFns.forEach(f => f(true, p)) });
      cur = { srcId, eng, sig: [L.text, R.text, JSON.stringify(Recon.config(r.o)) + right.name].map(s => s.length + SqlTabsPure.hash(s)).join() };
      return { list, r, L, R, eng, right };
    } finally { if (!quiet) setBusy(-1); }
  }
  // The engine keeps one result: another source, or a restarted worker, means matching again.
  async function call(srcId, type, d) {
    if (!Docs.get(srcId)) throw new Error(T("Tab nguồn của kết quả này đã đóng."));
    if (cur?.srcId !== srcId) await again(srcId);
    try { return await cur.eng.call(type, d, { timeout: TIMEOUT }); } catch (e) {
      if (e.message !== "no result") throw e;
      await again(srcId);
      return cur.eng.call(type, d, { timeout: TIMEOUT });
    }
  }
  // Group numbers on screen only fit the same tables and rules; anything else is matched and drawn again.
  async function again(srcId) {
    const x = await compare(srcId, true);
    if (x.none) throw warn(noRight(x.gone));
    if (cur?.srcId === srcId && x.r.stats && shown.get(srcId) === cur.sig) return;
    OutputLink.run(Docs.get(srcId), OP, true);
    throw warn(T("Dữ liệu hoặc cấu hình đã đổi từ lần đối soát trước — đã chạy lại, hãy thao tác lại trên kết quả mới."));
  }
  const noRight = gone => gone ? T("Không thấy tab “{name}” — mở lại hoặc chọn bảng phải khác.", { name: gone }) : T("Mở thêm 1 tab bảng (CSV / TSV / JSON-mảng / xlsx) để so với tab này.");

  const FIX = () => ({ space: T("bỏ khoảng trắng đầu / cuối"), group: T("bỏ dấu ngăn cách hàng nghìn"), number: T("viết lại số (dấu thập phân, số 0 thừa, ngoặc âm)"), currency: T("tách đơn vị tiền tệ khỏi số"), unit: T("nhân theo đơn vị đã chọn"), date: T("đổi ngày về yyyy-mm-dd"), time: T("bỏ phần giờ"), zone: T("đổi múi giờ về UTC"), map: T("đổi trạng thái theo bảng quy đổi"), case: T("không phân biệt hoa / thường"), unicode: T("chuẩn hoá Unicode (NFC)") });
  const WHY = () => ({ keyempty: T("khoá rỗng"), keydup: T("khoá trùng — chế độ 1:1 không tự ghép"), keybad: T("khoá sai định dạng"), badL: T("bên trái có giá trị không đọc được"), badR: T("bên phải có giá trị không đọc được"), mixedL: T("bên trái có nhiều giá trị khác nhau"), mixedR: T("bên phải có nhiều giá trị khác nhau"),
    partialL: T("bên trái có ô rỗng nên không cộng"), partialR: T("bên phải có ô rỗng nên không cộng"), currency: T("một bên không ghi đơn vị tiền tệ"), emptyL: T("bên trái rỗng"), emptyR: T("bên phải rỗng"), cur2: T("khác đơn vị tiền tệ") });
  const fixText = f => T("cột “{col}”: {what} — {n} ô, đầu tiên ở dòng dữ liệu {row}", { col: f.col, what: FIX()[f.code] || f.code, n: I18n.num(f.n), row: f.row });

  async function run(t, c) {
    let x;
    try { x = await compare(c.id); } catch (e) { throw /must be an array/.test(e.message) ? warn(T("JSON phải là mảng các object (mỗi object 1 dòng).")) : e; }
    const base = { kind: "recon", srcId: c.id, left: Docs.get(c.id).name, tabs: x.list.map(d => d.name), o: opts(c.id) };
    if (x.none) return { text: "", view: { ...base, none: true, gone: x.gone }, error: warn(noRight(x.gone)) };
    const r = x.r, o = r.o, n = I18n.num, view = { ...base, ...r, right: x.R.label, big: x.eng === worker };
    PowerUi.saveOpts(c.id, OP, o);
    shown.set(c.id, cur?.srcId === c.id ? cur.sig : "");
    if (r.missing.length) return { text: "", view, error: warn(T("Thiếu cột: {list} — sửa cấu hình hoặc đoán lại.", { list: r.missing.map(m => (m.side === "L" ? T("trái") : T("phải")) + " “" + m.col + "”").join(", ") })) };
    if (!r.stats) return { text: "", view, error: warn(T("Chưa có khoá ghép — thêm ít nhất 1 cặp cột khoá.")) };
    const g = r.stats.groups, notes = [T("Nhóm: {match} khớp · {within} trong ngưỡng · {diff} lệch · {left} chỉ trái · {right} chỉ phải · {check} cần kiểm tra.", Object.fromEntries(Object.entries(g).map(([k, v]) => [k, n(v)])))];
    if (r.extra.L || r.extra.R) notes.push(T("Dòng có nhiều ô hơn tiêu đề (ô thừa bị bỏ): {l} bên trái, {r} bên phải.", { l: n(r.extra.L), r: n(r.extra.R) }));
    for (const [s, line] of Object.entries(r.open)) if (line) notes.push(T("Bảng {side}: dấu nháy kép mở ở dòng {line} không có dấu đóng — phần còn lại của file bị đọc thành 1 ô.", { side: s === "L" ? T("trái") : T("phải"), line: n(line) }));
    const list = l => l.slice(0, 10).map(x => "“" + x + "”").join(", ") + (l.length > 10 ? "…" : ""), idle = r.unused.L.length + r.unused.R.length;
    if (idle) notes.push(T("Cột không được so — bên trái: {l}; bên phải: {r}.", { l: list(r.unused.L) || "—", r: list(r.unused.R) || "—" }));
    if (r.doubt.length) notes.push(T("Chưa chắc dạng số của {list}: mọi giá trị kiểu 1,234 / 1.234 đều đọc được 2 cách — kiểm tra ô “Số / ngày”.", { list: r.doubt.map(x => (x.side === "L" ? T("trái") : T("phải")) + " “" + x.col + "”").join(", ") }));
    const flat = c.lang !== "JSON" && lines(t.trimEnd()) === r.stats.rowsL, fixes = r.fixes.filter(f => f.side === "L").map(f => ({ line: flat ? f.row + 1 : 1, col: 1, msg: fixText(f) }));
    return { text: r.csv, view, notes, fixes, fixNote: T("{n} kiểu chuẩn hoá khi so (file nguồn giữ nguyên) — bấm để xem.", { n: fixes.length }), tone: r.stats.rowsL && !idle && !r.doubt.length && !r.open.L && !r.open.R && !g.diff && !g.left && !g.right && !g.check ? "good" : "warn" };
  }

  function set(srcId, o) {
    PowerUi.saveOpts(srcId, OP, Recon.clean(o));
    const src = Docs.get(srcId);
    if (src) return OutputLink.run(src, OP);
  }
  async function page(srcId, show, from = 0) {
    const want = Recon.SHOW.includes(show) ? show : "all", r = await call(srcId, "page", { show: want, from, n: SHOW });
    PowerUi.saveOpts(srcId, OP, { ...opts(srcId), show: want });
    return r;
  }
  const rows = (srcId, i, n) => call(srcId, "rows", { i, n });
  async function save(srcId, kind) {
    const show = opts(srcId).show;
    setBusy(1, 0);
    try { Dom.download(await call(srcId, "csv", { show, kind }), "reconcile-" + kind + "-" + show + ".csv", "text/csv"); } finally { setBusy(-1); }
  }
  // Workbook: totals per status, then one sheet per kind of group (all of them, whatever the filter).
  const workbook = (srcId, names) => XlsxOut.save("reconcile", async () => {
    const parts = [];
    for (const [name, shows] of [[T("Khớp"), ["match", "within"]], [T("Lệch"), ["diff"]], [T("Chỉ một bên"), ["left", "right"]], [T("Cần kiểm tra"), ["check"]]]) parts.push([name, await call(srcId, "table", { shows })]);
    const { stats, totals } = parts[0][1], sum = o => Object.values(o).reduce((a, b) => a + b, 0), sides = totals.flatMap(t => ["L", "R"].map(S => [t, S])), odd = sides.filter(([t, S]) => t[S].all.bad || t[S].all.empty);
    const at = (x, S) => S === "L" ? x + " (L)" : x + " (R)", cols = [T("Trạng thái"), T("Số nhóm"), T("Dòng bên trái"), T("Dòng bên phải"), ...sides.map(([t, S]) => at(t.name, S)), ...odd.map(([t, S]) => at(t.name, S) + " · " + T("không đọc được / rỗng"))];
    const rows = ["all", ...Recon.ST].map(k => [names[k], ...["groups", "L", "R"].map(x => k === "all" ? sum(stats[x]) : stats[x][k]), ...sides.map(([t, S]) => t[S][k]?.sum || null), ...odd.map(([t, S]) => t[S][k] ? t[S][k].bad + t[S][k].empty : 0)]);
    return [XlsxOut.table(T("Tổng hợp"), cols, rows, { dot: sides.map((x, i) => 4 + i) }), ...parts.map(([name, p]) => ({ name, lang: "TABLE", typed: false, text: p.text }))];
  });
  const stop = () => { worker?.stop(); cur = null; };

  const saved = SavedConfigs.create("reconcile", 1), store = (name, srcId) => saved.store(name, Recon.config(opts(srcId)));
  async function apply(name, srcId) {
    const cfg = await saved.get(name);
    if (cfg) return set(srcId, { ...cfg, set: true, right: opts(srcId).right });
  }

  async function share(srcId) {
    const src = Docs.get(srcId), right = src && TableCmpOp.candidates(src).find(d => d.name === opts(srcId).right);
    if (!src || !right) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    if (src.hex || right.hex) { StatusBar.msg(T("Sheet xlsx là nhị phân — không đi theo link được; “Mở sheet thành CSV” rồi so 2 tab CSV."), "warn"); return; }
    const tab = d => ({ n: d.name, l: d.lang || "", t: Docs.text(d) });
    await PowerUi.shareLink({ v: 1, views: [[tab(src), tab(right)], []], run: OP, opts: opts(srcId) }, n => T("🔗 Đã chép link đối soát ({n} ký tự) — link chứa dữ liệu của cả 2 bảng.", { n }));
  }

  return { run, set, page, rows, save, workbook, stop, share, opts, all: saved.all, store, drop: saved.drop, apply, fixText, WHY, onBusy: f => { busyFns.add(f); return () => busyFns.delete(f); } };
})();
