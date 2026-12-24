// "template-fill" op: the source tab is the template, a CSV / TSV / JSON-array tab gives the rows; the pane picks the data tab, the joiner and the file-name template, shows 3 rows, opens / saves everything or one file per row as ZIP.
const TemplateOp = (() => {
  const OP = "template-fill", TEXT_ROWS = 1000, PREVIEW = 3;
  const SEPS = { nl: "\n", blank: "\n\n", comma: ",\n", none: "" };
  const pick = (v, list, d) => list.includes(v) ? v : d, str = (v, n, d = "") => typeof v === "string" ? v.slice(0, n) : d;
  const clean = o => ({ data: str(o?.data, 200), sep: pick(o?.sep, [...Object.keys(SEPS), "custom"], "nl"), custom: str(o?.custom, 100), file: str(o?.file, 300) });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const cache = new WeakMap();
  const warn = (msg, at) => Object.assign(new Error(msg), { warn: true, ...at });
  const sepOf = o => o.sep === "custom" ? o.custom.replace(/\\n/g, "\n").replace(/\\t/g, "\t") : SEPS[o.sep];

  const candidates = src => SqlOp.dataTabs(src).filter(d => d !== src);
  // Rows of a data tab, kept until its text changes; JSON numbers keep their digits.
  function tableOf(d) {
    const key = d.state ? d.state.doc : d.text, hit = cache.get(d);
    if (hit && hit.key === key) return hit.table;
    const lang = Docs.effectiveLang(d), text = Docs.text(d);
    let table;
    if (lang === "JSON") { const r = DataSql.read(text, "JSON"); table = { cols: r.cols, fixes: r.fixes || [], rows: r.rows.map(row => row.map(c => c.t === "null" ? null : c.t === "num" ? { raw: c.v } : c.t === "bool" ? { raw: String(c.v) } : c.v)) }; }
    else table = SqlTabsPure.readTable(text, lang, true);
    cache.set(d, { key, table });
    return table;
  }

  function message(x) {
    const near = x.near ? " " + T("Ý bạn là “{name}”?", { name: x.near }) : "";
    return x.code === "open" ? T("“{{” không có “}}” trên cùng dòng (viết \\{{ để ra chữ {{).") : x.code === "filter" ? T("Không có bộ lọc “{name}”.", { name: x.name }) + near
      : x.code === "block" ? T("Khối “{name}” thiếu thẻ mở hoặc thẻ đóng.", { name: x.name }) : x.code === "once" ? T("“{name}” nằm trong header / footer — chỗ đó chỉ dùng được {{#}} và {{@today}}.", { name: x.name })
        : x.code === "sql" ? T("“{name}” chưa có |sql — giá trị có dấu nháy sẽ làm câu SQL sai.", { name: x.name }) : T("Không có cột “{name}”.", { name: x.name }) + near;
  }
  const limit = e => e.code === "rows" ? warn(T("Bảng có hơn {n} dòng — chia nhỏ dữ liệu rồi chạy lại.", { n: I18n.num(TemplateFill.MAX_ROWS) })) : e.code === "bytes" ? warn(T("Kết quả lớn hơn 50 MB — chia nhỏ dữ liệu rồi chạy lại.")) : e;

  // Template + its data tab → { src, o, tabs, data, table, tpl }; data is missing when no table tab is open.
  function prepare(srcId, text, lang) {
    const src = Docs.get(srcId);
    if (!src) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    const o = opts(srcId), tabs = candidates(src), data = tabs.find(d => d.name === o.data) || (o.data ? null : tabs[0]);
    if (!data) return { src, o, tabs };
    let table;
    try { table = tableOf(data); } catch (e) { throw warn(T("Không đọc được bảng “{name}”: {msg}", { name: data.name, msg: e.message === "JSON must be an array of objects" ? T("JSON phải là mảng các object (mỗi object 1 dòng).") : e.message })); }
    return { src, o, tabs, data, table, tpl: TemplateFill.compile(text ?? Docs.text(src), table.cols, { sql: (lang ?? Docs.effectiveLang(src)) === "SQL" }) };
  }

  const dataOf = srcId => { const src = Docs.get(srcId), o = src && opts(srcId); return o ? candidates(src).find(d => d.name === o.data) : null; };

  async function run(t, c) {
    const src = Docs.get(c.id), d = dataOf(c.id) || (src && !opts(c.id).data && candidates(src)[0]);
    if (d) await PowerUi.fresh(d);
    const x = prepare(c.id, t, c.lang), base = { kind: "tplfill", srcId: c.id, o: x.o, tabs: x.tabs.map(d => d.name), cols: [], errors: [], warnings: [], preview: "" };
    if (!x.data) {
      const msg = x.o.data ? T("Không thấy tab dữ liệu “{name}” — mở lại hoặc chọn tab khác.", { name: x.o.data }) : T("Mở thêm 1 tab bảng (CSV / TSV / JSON-mảng) làm dữ liệu cho mẫu này.");
      return { text: "", view: { ...base, none: msg }, error: warn(msg) };
    }
    x.o.data = x.data.name;
    PowerUi.saveOpts(c.id, OP, x.o);
    const { table, tpl } = x, n = I18n.num, rows = table.rows, list = l => l.map(e => ({ line: e.line, col: e.col, msg: message(e) }));
    const view = { ...base, cols: table.cols, sql: c.lang === "SQL", rows: rows.length, errors: list(tpl.errors), warnings: list(tpl.warnings) };
    if (tpl.errors.length) { const e = view.errors[0]; return { text: "", view, error: Object.assign(new Error(T("Mẫu lỗi (dòng {line}, cột {col}): {msg}", e)), { line: e.line }) }; }
    const sep = sepOf(x.o), empty = TemplateFill.empties(tpl, rows), notes = [T("{n} dòng từ “{name}”.", { n: n(rows.length), name: x.data.name })];
    let text;
    try { text = TemplateFill.fill(tpl, rows.slice(0, TEXT_ROWS), { sep, total: rows.length }); } catch (e) { throw limit(e); }
    view.preview = TemplateFill.fill({ ...tpl, foot: rows.length > PREVIEW ? [] : tpl.foot }, rows.slice(0, PREVIEW), { sep, total: rows.length });
    view.empty = empty.map(e => ({ col: table.cols[e.col], n: e.n }));
    if (rows.length > TEXT_ROWS) notes.push(T("Tab này giữ {n} dòng đầu — dùng ⇢ / ⬇ trong pane để lấy đủ.", { n: n(TEXT_ROWS) }));
    if (rows.length > TemplateFill.MAX_ROWS) notes.push(T("Bảng có hơn {n} dòng: ⬇ và ZIP tự chia thành nhiều phần (mỗi phần ≤ {n} dòng và ≤ 50 MB).", { n: n(TemplateFill.MAX_ROWS) }));
    if (empty.length) notes.push(T("Ô rỗng: {list}.", { list: view.empty.map(e => e.col + " " + n(e.n)).join(", ") }));
    const cured = table.fixes || [];
    if (cured.length) notes.push("⚠ " + T("Tab dữ liệu “{name}” có {n} lỗi JSON đã tự sửa khi đọc (dòng {line}: {msg}) — kiểm lại giá trị.", { name: x.data.name, n: n(cured.length), line: cured[0].line, msg: cured[0].msg }));
    if (table.extra) notes.push(T("{n} dòng có nhiều ô hơn tiêu đề — bỏ ô thừa.", { n: n(table.extra) }));
    if (!tpl.used.length) notes.push(T("Mẫu chưa dùng cột nào — viết {{tên cột}}."));
    if (tpl.warnings.length) notes.push(T("{n} chỗ trong mẫu SQL chưa có |sql.", { n: n(tpl.warnings.length) }));
    return { text: text.replace(/\n?$/, "\n"), view, notes, tone: cured.length || empty.length || tpl.warnings.length || table.extra || !tpl.used.length ? "warn" : "" };
  }

  // Everything again with all rows; a broken template never gives a partial file.
  function ready(srcId) {
    const x = prepare(srcId);
    if (!x.data) throw warn(T("Mở thêm 1 tab bảng (CSV / TSV / JSON-mảng) làm dữ liệu cho mẫu này."));
    if (x.tpl.errors.length) throw warn(T("Mẫu còn lỗi — sửa xong rồi xuất."));
    return x;
  }
  function all(srcId) {
    const x = ready(srcId);
    try { return { text: TemplateFill.fill(x.tpl, x.table.rows, { sep: sepOf(x.o) }).replace(/\n?$/, "\n"), src: x.src }; } catch (e) { throw limit(e); }
  }
  const outName = src => { const m = /^(.*?)(\.[^.]*)?$/.exec(src.name); return (m[1] || "template") + "-filled" + (m[2] || ".txt"); };
  const defFile = (srcId, cols) => "{{#}}" + (cols[0] ? "-{{" + cols[0] + "}}" : "") + (/\.[^.]+$/.exec(Docs.get(srcId)?.name || "")?.[0] || ".txt");

  async function zip(srcId) {
    const x = ready(srcId), nameText = x.o.file || defFile(srcId, x.table.cols), nameTpl = TemplateFill.compile(nameText, x.table.cols);
    if (nameTpl.errors.length) throw warn(T("Mẫu tên file: {msg}", { msg: message(nameTpl.errors[0]) }));
    if (!x.table.rows.length) throw warn(T("Bảng không có dòng nào."));
    const enc = new TextEncoder(), base = outName(x.src).replace(/\.[^.]*$/, ""), bad = [], zips = [];
    let n = 0;
    for (const part of TemplateFill.fileBatches(x.tpl, nameTpl, x.table.rows)) {
      bad.push(...part.bad);
      if (!part.files.length) continue;
      n += part.files.length;
      StatusBar.msg(T("⏳ Đang nén {n} file…", { n: I18n.num(n) }));
      zips.push(await Zip.create(part.files.map(f => ({ name: f.name, data: enc.encode(f.text) }))));
    }
    zips.forEach((z, i) => Dom.download(z, base + (zips.length > 1 ? "-" + (i + 1) : "") + ".zip", "application/zip"));
    StatusBar.msg((zips.length > 1 ? T("✔ Đã tạo {k} ZIP, tổng {n} file.", { k: zips.length, n: I18n.num(n) }) : T("✔ Đã tạo ZIP {n} file.", { n: I18n.num(n) })) + tooBig(bad), bad.length ? "warn" : "good");
  }
  const tooBig = bad => bad.length ? " " + T("{n} dòng tự nó đã quá 50 MB nên bị bỏ: {list}.", { n: I18n.num(bad.length), list: bad.slice(0, 10).join(", ") }) : "";

  // Everything as a file; past the limits, a ZIP of numbered parts, each with its own header and footer.
  async function download(srcId) {
    const x = ready(srcId), name = outName(x.src), parts = [], bad = [];
    for (const p of TemplateFill.batches(x.tpl, x.table.rows, { sep: sepOf(x.o) })) { bad.push(...p.bad); if (p.rows) parts.push({ rows: p.rows, blob: new Blob([p.text.replace(/\n?$/, "\n")]) }); await new Promise(r => setTimeout(r)); }
    if (!parts.length) { if (bad.length) throw warn(tooBig(bad).trim()); Dom.download(all(srcId).text, name); return; }
    if (parts.length === 1) { Dom.download(parts[0].blob, name); if (bad.length) StatusBar.msg(tooBig(bad).trim(), "warn"); return; }
    const m = /^(.*?)(\.[^.]*)?$/.exec(name), list = [];
    for (const [i, p] of parts.entries()) list.push({ name: m[1] + "-" + (i + 1) + (m[2] || ""), data: new Uint8Array(await p.blob.arrayBuffer()) });
    Dom.download(await Zip.create(list), m[1] + "-parts.zip", "application/zip");
    StatusBar.msg(T("✔ Đã chia {n} dòng thành {k} phần trong ZIP.", { n: I18n.num(parts.reduce((s, p) => s + p.rows, 0)), k: parts.length }) + tooBig(bad), bad.length ? "warn" : "good");
  }

  function set(srcId, o) {
    PowerUi.saveOpts(srcId, OP, clean({ ...opts(srcId), ...o }));
    const src = Docs.get(srcId);
    if (src) OutputLink.run(src, OP, true);
  }
  async function share(srcId) {
    const src = Docs.get(srcId), data = dataOf(srcId);
    if (!data) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    const tab = d => ({ n: d.name, l: d.lang || "", t: Docs.text(d) });
    await PowerUi.shareLink({ v: 1, views: [[tab(src), tab(data)], []], run: OP, opts: opts(srcId) }, n => T("🔗 Đã chép link mẫu + bảng ({n} ký tự).", { n }));
  }

  return { run, set, all, zip, download, share, opts, outName, defFile, dataOf };
})();

const PvTemplateFill = {
  create(p) {
    const { mk, button } = PowerUi;
    const v = { el: mk("div", "pv-sql pv-tpl"), tools: [], last: null };
    const id = () => v.last.srcId, src = () => Docs.get(id());
    const data = mk("select"), sep = mk("select"), custom = mk("input", "", null, { type: "text", spellcheck: false }), file = mk("input", "tpl-file", null, { type: "text", spellcheck: false });
    const dataL = mk("label", "sql-f"), sepL = mk("label", "sql-f"), fileL = mk("label", "sql-f tpl-filel");
    const tabB = button("", async () => { const r = TemplateOp.all(id()); Views.open(Docs.create({ kind: "temp", name: TemplateOp.outName(r.src), lang: r.src.lang, text: r.text }), Views.other(Views.where(p.doc)), true); });
    const saveB = button("", () => TemplateOp.download(id()));
    const zipB = button("", () => TemplateOp.zip(id())), linkB = button("", () => TemplateOp.share(id()));
    const bar = mk("div", "tpl-opts"), acts = mk("div", "sql-actions"), cols = mk("div", "tpl-cols"), issues = mk("div", "tpl-issues"), info = mk("div", "sql-info"), out = mk("pre", "tpl-out");
    acts.append(tabB, saveB, zipB, linkB);
    bar.append(dataL, sepL, fileL);
    v.el.append(bar, acts, cols, issues, info, out);
    data.onchange = () => TemplateOp.set(id(), { data: data.value });
    sep.onchange = () => { custom.hidden = sep.value !== "custom"; TemplateOp.set(id(), { sep: sep.value }); };
    custom.oninput = Dom.debounce(() => TemplateOp.set(id(), { custom: custom.value }), 300);
    file.oninput = Dom.debounce(() => TemplateOp.set(id(), { file: file.value }), 300);

    function insert(name) {
      const view = PowerUi.viewOf(src());
      if (!view) return;
      view.dispatch(view.state.replaceSelection("{{" + name + (v.last.sql ? "|sql" : "") + "}}"));
      view.focus();
    }
    const issue = (x, cls) => { const b = button(T("dòng {line}, cột {col}: {msg}", x), () => { const s = src(); if (s) { Views.revealLine(s, x.line); PhoneLayout.show(Views.where(s.id) + 1); } }); b.className = "tpl-issue " + cls; return b; };

    function render() {
      const d = v.last, n = I18n.num;
      const names = d.tabs.includes(d.o.data) || !d.o.data ? d.tabs : [d.o.data, ...d.tabs];
      data.replaceChildren(...names.map(x => new Option(x, x)));
      data.value = d.o.data;
      cols.replaceChildren(...d.cols.map(c => { const b = button(c, () => insert(c), T("Chèn cột này vào mẫu tại con trỏ")); b.className = "tpl-col"; return b; }));
      issues.replaceChildren(...d.errors.map(x => issue(x, "rx-bad")), ...d.warnings.map(x => issue(x, "tpl-warn")));
      info.textContent = d.none || (d.errors.length ? T("Sửa các lỗi trên để thấy kết quả.") : T("{n} dòng dữ liệu — xem trước 3 dòng đầu:", { n: n(d.rows) }) + (d.empty?.length ? " " + T("Ô rỗng: {list}.", { list: d.empty.map(e => e.col + " " + n(e.n)).join(", ") }) : ""));
      out.textContent = d.preview;
      [tabB, saveB, zipB, linkB].forEach(b => { b.disabled = !!d.none || (b !== linkB && d.errors.length > 0); });
      file.placeholder = TemplateOp.defFile(d.srcId, d.cols);
    }

    v.labels = () => {
      p.type.textContent = T("Mẫu + bảng → text");
      dataL.replaceChildren(T("Dữ liệu") + " ", data);
      sepL.replaceChildren(T("Nối các dòng bằng") + " ", sep, custom);
      fileL.replaceChildren(T("Tên file trong ZIP") + " ", file);
      sep.replaceChildren(...[["nl", T("xuống dòng")], ["blank", T("1 dòng trống")], ["comma", T("dấu phẩy + xuống dòng")], ["none", T("không gì cả")], ["custom", T("tự gõ…")]].map(([k, l]) => new Option(l, k)));
      if (v.last) sep.value = v.last.o.sep;
      custom.placeholder = "\\n---\\n";
      custom.title = T("\\n = xuống dòng, \\t = tab");
      tabB.textContent = T("⇢ Mở thành tab"); saveB.textContent = T("⬇ Tải"); zipB.textContent = T("📦 ZIP: mỗi dòng 1 file"); linkB.textContent = T("🔗 Link");
      if (v.last) render();
    };
    v.show = d => {
      v.last = d;
      sep.value = d.o.sep;
      custom.hidden = d.o.sep !== "custom";
      for (const [x, val] of [[custom, d.o.custom], [file, d.o.file]]) if (document.activeElement !== x) x.value = val;
      render();
      return true;
    };
    return v;
  },
};
