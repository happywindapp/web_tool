// "data-gen" op: CREATE TABLE / JSON Schema / JSON sample / column list → related tables of made-up rows with a rule per column; rows are made in a Blob Worker, the result tab holds small sets in full or a sample, "Export" writes every row as files.
function dataGenWorkerHandlers() {
  return {
    preview: d => DataGenWrite.preview(d.spec, d.o),
    files(d, progress) {
      let last = 0;
      const r = DataGenWrite.files(d.spec, d.o, p => { if (p - last >= 0.01) { last = p; progress(p); } });
      return { ...r, files: r.files.map(f => ({ name: f.name, table: f.table, rows: f.rows, report: !!f.report, blob: new Blob(f.parts, { type: "text/plain" }) })) };
    },
  };
}

const DataGenOp = (() => {
  const OP = "data-gen", TAB_ROWS = 10000, SAMPLE = 100, TIMEOUT = 300000;
  let worker = null, exporting = false;
  const busyFns = new Set();
  const w = () => worker ??= BlobWorker.create({ libs: [], code: () => "const T = s => s;\nconst FakeData = (" + fakeDataFactory + ")();\nconst DataSql = (" + dataSqlFactory + ")();\nconst DataGen = (" + dataGenFactory + ")(FakeData);\nconst DataGenWrite = (" + dataGenWriteFactory + ")(DataGen, DataSql);\nconst HANDLERS = (" + dataGenWorkerHandlers + ")();" });
  const opts = srcId => PowerUi.opts(srcId, OP, DataGenSpec.clean, () => DataGenSpec.clean({}));
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const setBusy = b => { exporting = b; busyFns.forEach(f => f(b)); };

  function issue(x) {
    const at = x.table + (x.col ? "." + x.col : ""), n = I18n.num(x.max || 0);
    switch (x.code) {
      case "noparent": return T("{at}: khoá ngoại trỏ tới {to} không có trong nguồn.", { at, to: x.to });
      case "outside": return T("{at}: bảng cha “{to}” không có trong nguồn — đang sinh giá trị thường, không phải khoá thật.", { at, to: x.to });
      case "keycycle": return T("Khoá trỏ vòng: {path} — chọn quy tắc khác cho một cột trong vòng.", { path: x.path });
      case "tablecycle": return T("Các bảng phụ thuộc vòng: {at} — khoá vẫn khớp nhau nhưng INSERT theo thứ tự nào cũng cần tắt ràng buộc tạm thời.", { at });
      case "combos": return T("{at}: khoá ghép chỉ có {n} tổ hợp khác nhau — giảm số dòng.", { at, n });
      case "unique": return T("{at}: quy tắc này chỉ có {n} giá trị khác nhau, ít hơn số dòng của cột không được trùng.", { at, n });
      case "maybedup": return T("{at}: mẫu regex không bảo đảm giá trị không trùng.", { at });
      case "short": return T("{at}: độ dài tối đa {n} quá ngắn để không trùng.", { at, n });
      case "long": return T("{at}: danh sách có giá trị dài hơn {n} ký tự.", { at, n });
      case "nolist": return T("{at}: danh sách giá trị đang trống.", { at });
      case "pattern": return T("{at}: mẫu regex không hợp lệ hoặc quá phức tạp.", { at });
      case "badpattern": return T("{at}: pattern trong schema quá phức tạp — dùng chuỗi giả thường.", { at });
      case "selfroot": return T("{at}: dòng đầu trỏ vào chính nó vì cột bắt buộc có giá trị.", { at });
      case "noways": return T("{at}: không có quy tắc nào để làm sai (chỉ tính cột không bị bảng khác trỏ tới).", { at });
      case "noinfer": return T("{at}: không suy ra được cách sinh cho kiểu {type} — hãy chọn quy tắc.", { at, type: x.type });
      case "calc": return T("{at}: cột tính toán — bỏ qua.", { at });
      default: return T("Tổng số dòng vượt {n}.", { n });
    }
  }

  function source(srcId, text) {
    const src = Docs.get(srcId);
    if (!src) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    try { return DataGenSpec.read(text ?? Docs.text(src), src.name); }
    catch (e) { throw e.code === "none" ? warn(T("Cần CREATE TABLE, JSON Schema, JSON mẫu (object / mảng object) hoặc danh sách cột dạng id:uuid, name, qty.")) : e; }
  }

  async function run(t, c) {
    const o = opts(c.id), read = source(c.id, t), { spec, gone } = DataGenSpec.merge(read, o), n = I18n.num;
    if (!spec.tables.some(x => x.name === o.show)) o.show = spec.tables[0].name;
    const v = await w().call("preview", { spec, o: { format: o.format, dialect: o.dialect, show: o.show, limit: TAB_ROWS, sample: SAMPLE } }, { timeout: 60000 });
    const list = [...read.notes, ...v.issues], errors = list.filter(x => x.level === "error"), all = spec.tables.reduce((a, x) => a + x.n, 0);
    const notes = [T("{n} dòng trong {k} bảng · seed {seed} — cùng seed, mốc ngày và quy tắc ra cùng dữ liệu.", { n: n(all), k: spec.tables.length, seed: o.seed })];
    if (v.cut) notes.push(T("Tab này chỉ là mẫu {n} dòng — bấm ⬇ Xuất để lấy đủ.", { n: n(SAMPLE) }));
    if (o.err) notes.push(T("Có {n} dòng cố ý sai trong phần đang xem — danh sách ở pane, bản đầy đủ là errors.csv khi xuất.", { n: n(v.badN) }));
    if (gone.length) notes.push(T("Quy tắc không còn cột tương ứng: {list}.", { list: gone.slice(0, 10).join(", ") }));
    notes.push(...list.slice(0, 20).map(issue));
    return { text: v.text, fixes: read.fixes || [], notes, error: errors.length ? warn(errors.slice(0, 3).map(issue).join(" ")) : null, tone: v.cut || list.length || gone.length ? "warn" : "",
      view: { kind: "datagen", srcId: c.id, o, source: read.kind, tables: spec.tables, samples: v.samples, list, bad: v.bad, badN: v.badN, cut: v.cut, blocked: !!errors.length } };
  }

  function save(srcId, o) {
    PowerUi.saveOpts(srcId, OP, DataGenSpec.clean({ ...opts(srcId), ...o }));
    const src = Docs.get(srcId);
    if (src) OutputLink.run(src, OP, true);
  }
  // x: fields to merge into the rules of one table (col = "") or one column.
  function rule(srcId, table, col, x) {
    const o = opts(srcId), over = structuredClone(o.over), t = Object.hasOwn(over, table) ? over[table] : (over[table] = { cols: {} });
    if (col) t.cols[col] = { ...(Object.hasOwn(t.cols, col) ? t.cols[col] : {}), ...x }; else Object.assign(t, x);
    save(srcId, { over });
  }

  const specOf = srcId => DataGenSpec.merge(source(srcId), opts(srcId)).spec;
  const baseName = src => DataSql.tableName(src.name);
  async function make(srcId, spec, o) {
    if (exporting) throw warn(T("Đang xuất — chờ xong hoặc bấm ■ Dừng."));
    setBusy(true);
    try { return await w().call("files", { spec, o }, { timeout: TIMEOUT, progress: p => StatusBar.msg(T("⏳ Đang sinh dữ liệu… {p}%", { p: Math.round(p * 100) })) }); }
    catch (e) {
      throw e.message === "bytes" ? warn(T("Kết quả vượt {mb} MB — giảm số dòng hoặc số bảng; chưa xuất gì.", { mb: DataGenWrite.MAX_BYTES / 1048576 })) : e.message === "issues" ? warn(T("Còn lỗi quy tắc — sửa các dòng đỏ rồi xuất.")) : e;
    } finally { setBusy(false); }
  }

  async function exportAll(srcId) {
    const src = Docs.get(srcId), o = opts(srcId), r = await make(srcId, specOf(srcId), { format: o.format, dialect: o.dialect, batch: o.batch, name: baseName(src) });
    if (r.files.length === 1) Dom.download(r.files[0].blob, r.files[0].name);
    else {
      StatusBar.msg(T("⏳ Đang nén {n} file…", { n: I18n.num(r.files.length) }));
      const list = [];
      for (const f of r.files) list.push({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) });
      Dom.download(await Zip.create(list), baseName(src) + "-data.zip", "application/zip");
    }
    StatusBar.msg(T("✔ Đã xuất {n} dòng, {k} file.", { n: I18n.num(r.rows), k: r.files.length }) + (r.bad ? " " + T("{n} dòng cố ý sai ghi trong errors.csv.", { n: I18n.num(r.bad) }) : ""), "good");
  }

  // One sheet per table, plus the deliberate mistakes.
  async function exportXlsx(srcId) {
    const src = Docs.get(srcId), spec = specOf(srcId);
    await XlsxOut.save(baseName(src) + "-data", async () => (await make(srcId, spec, { format: "jsonl", batch: opts(srcId).batch })).files.map(f => f.report ? { name: "errors", lang: "CSV", blob: f.blob } : { name: spec.tables[f.table].name, lang: "JSONL", blob: f.blob, cols: spec.tables[f.table].cols.map(c => c.name) }), () => worker?.stop());
  }

  // The shown table as a CSV tab plus a starter template on "template-fill": value rules stay here, the wording lives in the template.
  async function toTemplate(srcId) {
    const src = Docs.get(srcId), o = opts(srcId), spec = specOf(srcId), at = Math.max(0, spec.tables.findIndex(t => t.name === o.show)), t = spec.tables[at];
    const r = await make(srcId, spec, { format: "csv", batch: o.batch }), file = r.files.find(f => f.table === at), text = await file.blob.text();
    const taken = Docs.list().map(d => d.name), [tpl, csv] = WsTemplate.place([{ name: t.name + "-template.txt" }, { name: t.name + ".csv" }], taken).map(x => x.name), gi = Views.where(src.id) >= 0 ? Views.where(src.id) : Views.focused;
    Views.add(Docs.create({ kind: "temp", name: csv, lang: "CSV", text }), gi);
    const d = Docs.create({ kind: "temp", name: tpl, lang: "Plain Text", text: t.cols.map(c => c.name + ": {{" + c.name + "}}").join(" · ") + "\n" });
    Views.open(d, gi);
    PowerTools.state(d.id, "template-fill").link = { data: csv };
    RunOp.pick(d, "template-fill");
    OutputLink.run(d, "template-fill");
  }

  async function share(srcId) {
    const src = Docs.get(srcId);
    if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    await PowerUi.shareLink({ v: 1, views: [[{ n: src.name, l: src.lang || "", t: Docs.text(src) }], []], run: OP, opts: opts(srcId) }, n => T("🔗 Đã chép link cấu trúc + quy tắc sinh ({n} ký tự).", { n }));
  }

  return { run, save, rule, exportAll, exportXlsx, toTemplate, share, issue, stop: () => worker?.stop(), onBusy: f => { busyFns.add(f); return () => busyFns.delete(f); }, get busy() { return exporting; } };
})();

// Pane: seed · base date · % wrong rows · format, one box per table (row count, a rule per column with its parameters and 3 sample values), then the wrong rows.
const PvDataGen = {
  create(p) {
    const { mk, button } = PowerUi, O = DataGenOp, v = { el: mk("div", "pv-sql pv-dg"), tools: [], last: null }, id = () => v.last.srcId;
    const field = (key, attrs, cls = "") => { const i = mk("input", cls, null, attrs); i.onchange = () => O.save(id(), { [key]: i.value }); return i; };
    const seed = field("seed", { type: "text", maxLength: 64, spellcheck: false }), base = field("base", { type: "text", maxLength: 10, placeholder: "yyyy-mm-dd", inputMode: "numeric" }), err = field("err", { type: "number", min: 0, max: 50 });
    const format = mk("select"), dialect = mk("select"), show = mk("select"), L = [seed, base, err, format, dialect, show].map(() => mk("label", "sql-f"));
    const go = button("", () => O.exportAll(id())), xls = button("", () => O.exportXlsx(id())), stop = button("", () => O.stop()), tpl = button("", () => O.toTemplate(id())), reset = button("", () => O.save(id(), { over: {} })), link = button("", () => O.share(id()));
    const bar = mk("div", "tpl-opts"), acts = mk("div", "sql-actions"), info = mk("div", "dg-info"), body = mk("div", "dg-body");
    go.className = "main";
    format.onchange = () => O.save(id(), { format: format.value });
    dialect.onchange = () => O.save(id(), { dialect: dialect.value });
    show.onchange = () => O.save(id(), { show: show.value });
    acts.append(go, xls, stop, tpl, reset, link);
    bar.append(...L);
    v.el.append(bar, acts, info, body);
    const busy = b => { stop.disabled = !b; go.disabled = xls.disabled = tpl.disabled = b || !v.last || v.last.blocked; };
    v.destroy = O.onBusy(busy);

    const LABEL = () => ({ seq: T("Số tăng dần"), list: T("Danh sách"), num: T("Số trong khoảng"), date: T("Ngày"), uuid: "UUID", const: T("Cố định"), pattern: "Regex", fk: T("Khoá ngoại"), empty: T("Để trống"), nested: T("Theo schema"), viname: T("Họ tên Việt"), vicity: T("Tỉnh thành Việt"), viaddress: T("Địa chỉ Việt"), viphone: T("Số điện thoại Việt") });
    const PARAM = () => ({ from: T("từ"), step: T("bước"), pre: T("tiền tố"), pad: T("độ dài số"), items: "A|B|C", min: "min", max: "max", to: T("đến"), time: T("có giờ (0/1)"), v: T("giá trị"), re: "regex", t: T("bảng"), c: T("cột") });

    function ruleRow(t, c, samples, names, params) {
      const tr = mk("tr"), sel = mk("select", "dg-rule", null, { "aria-label": T("Quy tắc của cột {name}", { name: c.name }) }), box = mk("div", "dg-params"), nul = mk("input", "dg-nul", null, { type: "number", min: 0, max: 100, value: c.nul || 0, disabled: c.req, "aria-label": T("% để trống của cột {name}", { name: c.name }) }), uq = mk("input", "", null, { type: "checkbox", checked: !!c.uniq || t.keys.some(k => k.length === 1 && k[0] === c.name), disabled: t.keys.some(k => k.length === 1 && k[0] === c.name), "aria-label": T("Cột {name} không trùng", { name: c.name }) });
      sel.append(...DataGen.RULES.filter(r => r !== "nested" || c.rule === "nested").map(r => new Option(names[r] || r, r)));
      sel.value = c.rule;
      const save = p => O.rule(id(), t.name, c.name, { rule: sel.value, p });
      sel.onchange = () => { const x = sel.value, other = v.last.tables.find(y => y !== t) || t; save(x === "seq" ? { from: 1, step: 1 } : x === "num" ? { min: 0, max: 1000, step: 1 } : x === "date" ? { from: -365, to: 0 } : x === "list" ? { items: "A|B|C" } : x === "pattern" ? { re: "[A-Z]{3}\\d{4}" } : x === "fk" ? { t: other.name, c: other.keys[0]?.[0] || other.cols[0].name } : {}); };
      const keys = (DataGen.PARAMS[c.rule] || []).filter(k => !["g", "schema"].includes(k)), read = () => ({ ...c.p, ...Object.fromEntries([...box.querySelectorAll("[data-k]")].map(i => [i.dataset.k, i.value])) });
      for (const k of keys) {
        const l = mk("label", "", params[k] + " "), i = k === "t" || k === "c" ? mk("select") : mk("input", "dg-p-" + k, null, { type: "text", spellcheck: false, value: c.p?.[k] ?? "" });
        if (k === "t") i.append(...v.last.tables.map(x => new Option(x.name, x.name)));
        if (k === "c") i.append(...(v.last.tables.find(x => x.name === c.p?.t)?.cols || []).map(x => new Option(x.name, x.name)));
        if (i.tagName === "SELECT") i.value = c.p?.[k] ?? "";
        i.dataset.k = k;
        i.onchange = () => { const q = read(); if (k === "t") { const to = v.last.tables.find(x => x.name === q.t); q.c = to.keys[0]?.[0] || to.cols[0].name; } save(q); };
        l.append(i);
        box.append(l);
      }
      nul.onchange = () => O.rule(id(), t.name, c.name, { nul: +nul.value });
      uq.onchange = () => O.rule(id(), t.name, c.name, { uniq: uq.checked });
      const cell = (cls, ...x) => { const td = mk("td", cls); td.append(...x); return td; }, named = (l, i) => { const td = cell("dg-named", i); td.dataset.l = l; return td; };
      tr.append(cell("dg-col", mk("b", "", c.name), mk("small", "", c.type || "")), cell("", sel), cell("", box), named(T("% trống"), nul), named(T("Không trùng"), uq), cell("dg-sample", samples.map(s => s === null ? "NULL" : s).join(" · ")));
      return tr;
    }

    function table(t, i, names, params) {
      const box = mk("details", "dg-table", null, { open: !closed.has(t.name) }), head = mk("summary"), n = mk("input", "dg-n", null, { type: "number", min: 1, max: DataGen.MAX_ROWS, value: t.n, "aria-label": T("Số dòng của bảng {name}", { name: t.name }) }), tb = mk("table", "dg-grid"), tr = mk("tr"), wrap = mk("div", "dg-scroll");
      n.onclick = e => e.stopPropagation();
      n.onkeydown = e => e.stopPropagation();
      n.onchange = () => O.rule(id(), t.name, "", { n: +n.value });
      box.ontoggle = () => { if (box.open) closed.delete(t.name); else closed.add(t.name); };
      head.append(mk("b", "", t.name), n, mk("span", "", T("dòng")), mk("small", "", T("{n} cột", { n: t.cols.length })));
      tr.append(...[T("Cột"), T("Quy tắc"), T("Tham số"), T("% trống"), T("Không trùng"), T("Ví dụ")].map(x => mk("th", "", x)));
      tb.append(tr, ...t.cols.map((c, k) => ruleRow(t, c, v.last.samples[i].map(r => r[k]), names, params)));
      wrap.append(tb);
      box.append(head, wrap);
      return box;
    }
    const closed = new Set();

    function render() {
      const d = v.last, names = LABEL(), params = PARAM(), at = document.activeElement, keep = body.contains(at) ? [...body.querySelectorAll("input, select")].indexOf(at) : -1, top = body.scrollTop;
      p.type.textContent = T("Sinh dữ liệu · {n} bảng", { n: d.tables.length });
      show.replaceChildren(...d.tables.map(t => new Option(t.name, t.name)));
      show.value = d.o.show;
      L[4].hidden = d.o.format !== "sql";
      L[5].hidden = d.tables.length < 2 || d.o.format === "sql";
      info.replaceChildren(...d.list.map(x => mk("div", x.level === "error" ? "rx-bad" : "dg-warn", (x.level === "error" ? "✖ " : "⚠ ") + O.issue(x))));
      const bad = [];
      if (d.badN) {
        const box = mk("details", "dg-table"), kinds = { null: T("để trống cột bắt buộc"), dup: T("trùng khoá"), orphan: T("khoá ngoại không có cha"), range: T("ngoài khoảng"), list: T("ngoài danh sách"), date: T("ngày không có thật"), length: T("quá dài"), type: T("sai kiểu") };
        box.append(mk("summary", "", T("{n} dòng cố ý sai", { n: I18n.num(d.badN) })), ...d.bad.map(b => mk("div", "dg-badrow", b.table + " · " + T("dòng {n}", { n: b.row }) + " · " + b.col + " · " + kinds[b.kind] + (b.of ? " (" + T("dòng {n}", { n: b.of }) + ")" : ""))));
        if (d.badN > d.bad.length) box.append(mk("div", "dg-badrow", "…"));
        bad.push(box);
      }
      body.replaceChildren(...bad, ...d.tables.map((t, i) => table(t, i, names, params)));
      body.scrollTop = top;
      if (keep >= 0) body.querySelectorAll("input, select")[keep]?.focus();
      busy(O.busy);
    }
    v.labels = () => {
      [["Seed", seed], [T("Mốc ngày"), base], [T("% dòng sai"), err], [T("Định dạng"), format], [T("Loại SQL"), dialect], [T("Bảng đang xem"), show]].forEach(([l, i], k) => L[k].replaceChildren(l + " ", i));
      err.title = T("0 = mọi dòng đều hợp lệ; tối đa 50. Mỗi dòng sai phạm đúng 1 quy tắc.");
      base.title = T("Các cột ngày tính bằng số ngày so với mốc này");
      format.replaceChildren(...[["json", "JSON"], ["jsonl", "JSONL"], ["csv", "CSV"], ["sql", "INSERT"]].map(([k, l]) => new Option(l, k)));
      dialect.replaceChildren(new Option("T-SQL", "tsql"), new Option("PostgreSQL", "pg"));
      go.textContent = T("⬇ Xuất đủ dòng"); stop.textContent = T("■ Dừng"); tpl.textContent = T("▶ Mẫu + bảng"); reset.textContent = T("↺ Quy tắc gốc"); link.textContent = T("🔗 Link");
      xls.textContent = "⬇ XLSX"; xls.title = T("Tải đủ dòng thành file Excel, mỗi bảng 1 sheet");
      tpl.title = T("Đưa bảng đang xem sang “Mẫu + bảng → text” để tự viết câu chữ");
      if (v.last) v.show(v.last);
    };
    v.show = d => {
      v.last = d;
      format.value = d.o.format; dialect.value = d.o.dialect;
      for (const [i, x] of [[seed, d.o.seed], [base, d.o.base], [err, d.o.err]]) if (document.activeElement !== i || i.value === "") i.value = x;
      render();
      return true;
    };
    return v;
  },
};
