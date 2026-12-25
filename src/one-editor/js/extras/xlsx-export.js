// "Export Excel (.xlsx)": tables are handed over as text, read, written and zipped in a Blob Worker (one export at a time, ■ stop from the status bar or the Palette); every table ends up as one sheet.
function xlsxOutWorkerHandlers() {
  return {
    async build(d, progress) {
      const sheets = [], open = [], short = [];
      for (const s of d.sheets) {
        const x = XlsxSource.read({ ...s, text: s.blob ? await s.blob.text() : s.text });
        if (x.total > x.rows.length) short.push({ kept: x.rows.length, total: x.total });
        if (x.open) open.push({ name: s.name, line: x.open });
        sheets.push(x);
        progress(0.2 * sheets.length / d.sheets.length);
      }
      let last = 0.2;
      const r = XlsxWrite.build(sheets, d.o, p => { if (p * 0.5 + 0.2 - last >= 0.01) { last = p * 0.5 + 0.2; progress(last); } });
      sheets.length = 0;
      progress(0.75);
      return { blob: await Zip.create(r.parts), report: { ...r.report, open, short } };
    },
  };
}

// Tables of a parsed Markdown document, named after the heading above them.
const MdTables = (() => {
  // A cell holds no link of its own: the address follows the label, unless they say the same.
  const link = (label, href) => /^(?:https?|mailto):/i.test(href) && ![label, "mailto:" + label, "http://" + label].includes(href) ? label + " (" + href + ")" : label;
  const text = nodes => (nodes || []).map(n => typeof n === "string" ? n.replace(/<br\s*\/?>/gi, "\n") : n.t === "code" ? n.c.join("").replace(/\\\|/g, "|") : n.t === "br" ? "\n" : n.t === "img" ? n.a?.alt || "" : n.t === "a" ? link(text(n.c), n.a?.href || "") : n.t === "input" ? ("checked" in (n.a || {}) ? "☑ " : "☐ ") : text(n.c)).join("");
  const find = (nodes, t, out = []) => { for (const n of nodes || []) if (n && typeof n === "object") { if (n.t === t) out.push(n); else find(n.c, t, out); } return out; };
  function all(tree, label) {
    const out = [];
    let head = "";
    (function walk(nodes) {
      for (const n of nodes || []) {
        if (!n || typeof n !== "object") continue;
        if (/^h[1-6]$/.test(n.t)) head = text(n.c).trim();
        else if (n.t === "table") {
          const rows = find(n.c, "tr").map(tr => tr.c.filter(c => c.t === "th" || c.t === "td").map(c => text(c.c).trim()));
          out.push({ name: head || label(out.length + 1), cols: rows[0] || [], rows: rows.slice(1) });
        } else walk(n.c);
      }
    })(tree);
    return out;
  }
  return { all };
})();

const XlsxOut = (() => {
  const TIMEOUT = 600000, TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  let worker = null, running = false, cancel = null;
  const w = () => worker ??= BlobWorker.create({ libs: [], code: () => "const T = s => s;\nconst Zip = (" + zipFactory + ")();\nconst SqlTabsPure = (" + sqlTabsPureFactory + ")();\nconst XlsxSource = (" + xlsxSourceFactory + ")(SqlTabsPure);\nconst XlsxWrite = (" + xlsxWriteFactory + ")();\nconst HANDLERS = (" + xlsxOutWorkerHandlers + ")();" });
  const table = (name, cols, rows, x) => ({ name, lang: "TABLE", text: JSON.stringify({ cols, rows }), typed: false, ...x });
  const stop = () => { cancel?.(); worker?.stop(); };

  function report(name, r) {
    const n = I18n.num, notes = [T("✔ Đã xuất “{name}”: {n} dòng, {k} sheet.", { name, n: n(r.rows), k: n(r.sheets.length) })];
    if (r.ambiguous) notes.push(T("{n} ô có dấu ngăn cách kiểu 1.000 / 1,000 được giữ dạng chữ.", { n: n(r.ambiguous) }));
    if (r.cut) notes.push(T("{n} ô dài quá 32.767 ký tự bị cắt.", { n: n(r.cut) }));
    if (r.split) notes.push(T("Bảng dài hơn 1.048.576 dòng được chia sang sheet kế tiếp."));
    for (const x of r.short) notes.push(T("Chỉ có {kept} / {total} dòng đầu của kết quả (trần 100.000 dòng / 100 MB).", { kept: n(x.kept), total: n(x.total) }));
    for (const x of r.open) notes.push(T("Bảng {side}: dấu nháy kép mở ở dòng {line} không có dấu đóng — phần còn lại của file bị đọc thành 1 ô.", { side: "“" + x.name + "”", line: n(x.line) }));
    StatusBar.msg(notes.join(" "), notes.length > 1 ? "warn" : "good");
  }

  // sheets: a list of { name, text | blob, lang, typed, … } (see XlsxSource.read), or a function that makes it; onStop ends that function's own work.
  async function save(base, sheets, onStop) {
    if (running) { StatusBar.msg(T("Đang tạo file Excel khác — chờ xong hoặc bấm ■ Dừng."), "warn"); return; }
    running = true;
    const show = p => StatusBar.msg(T("⏳ Đang tạo file Excel… {p}% · bấm để ■ Dừng", { p: Math.round(p * 100) }), "", stop, T("Dừng tạo file Excel"));
    const name = base.replace(/[\p{Cc}\\/:*?"<>|]+/gu, "_") + ".xlsx";
    try {
      show(0);
      const list = typeof sheets !== "function" ? sheets : await Promise.race([sheets(), new Promise((ok, no) => { cancel = () => { onStop?.(); no(Object.assign(new Error("stopped"), { stopped: true })); }; })]);
      cancel = null;
      const r = await w().call("build", { sheets: list, o: { dates: Prefs.get("xlsxDates", false) === true } }, { timeout: TIMEOUT, progress: show });
      Dom.download(r.blob, name, TYPE);
      report(name, r.report);
    } catch (e) {
      const json = e.message === "json", cols = e.message === "cols", bad = /^syntax:(\d+):([\s\S]*)$/.exec(e.message);
      StatusBar.msg(e.stopped ? T("Đã dừng — chưa tải file nào.") : T("Không xuất được: {msg}", { msg: json ? T("JSON phải là mảng các object (mỗi object 1 dòng).") : cols ? T("Excel chỉ chứa tối đa 16.384 cột.") : bad ? (+bad[1] ? T("dòng {line} không phải JSON hợp lệ — {msg}", { line: I18n.num(+bad[1]), msg: bad[2] }) : T("JSON sai cú pháp — {msg}", { msg: bad[2] })) : e.message }), e.stopped || e.warn || json || cols || bad ? "warn" : "bad");
    } finally { running = false; cancel = null; }
  }

  async function tab(d) {
    const doc = await ExportActions.ready(d);
    if (!doc) return;
    if (PreviewPane.isPane(doc)) { StatusBar.msg(T("Tab kết quả chỉ giữ phần đầu — dùng nút ⬇ XLSX trong pane, hoặc mở kết quả thành tab CSV rồi xuất."), "warn"); return; }
    const lang = Docs.effectiveLang(doc), text = Docs.text(doc), base = OutputOps.baseName(doc.name) || "table";
    if (/\.(jsonl|ndjson)$/i.test(doc.name)) return save(base, [{ name: base, lang: "JSONL", text }]);
    if (["CSV", "TSV", "JSON"].includes(lang)) return save(base, [{ name: base, lang, text }]);
    const list = lang === "Markdown" ? MdTables.all(MdRender.parse(text), n => T("Bảng {n}", { n })) : [];
    if (!list.length) { StatusBar.msg(T("Tab này không có bảng để xuất — cần CSV, TSV, JSON là mảng object, hoặc Markdown có bảng."), "warn"); return; }
    return save(base, list.map(t => table(t.name, t.cols, t.rows)));
  }

  // The one Markdown table under the cursor.
  function markdownTable(doc, text) {
    const t = MdTables.all(MdRender.parse(text.replace(/^[ \t]+/gm, "")), () => "Table")[0], base = OutputOps.baseName(doc?.name || "table");
    if (t) return save(base + "-table", [table(base, t.cols, t.rows)]);
    StatusBar.msg(T("Tab này không có bảng để xuất — cần CSV, TSV, JSON là mảng object, hoặc Markdown có bảng."), "warn");
  }

  return { save, tab, markdownTable, table, stop, get busy() { return running; } };
})();
