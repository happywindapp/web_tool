// "Export Word (.docx)" of a Markdown tab: options (remembered), diagrams drawn in the preview sandbox, pictures turned into PNG / JPEG, then DocxWrite; what could not be drawn keeps its text and is named in the status.
const DocxExport = (() => {
  const { mk } = PowerUi, TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const FONTS = ["Times New Roman", "Arial", "Calibri", "Cambria", "Segoe UI", "Tahoma", "Verdana"], DEF = { font: "Times New Roman", size: 13, paper: "A4", toc: false, pages: true };
  let running = false, stopped = false;

  function clean(o) {
    const font = typeof o?.font === "string" ? o.font.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60) : "", size = Math.round(+o?.size * 2) / 2;
    return { font: font || DEF.font, size: size >= 8 && size <= 24 ? size : DEF.size, paper: o?.paper === "Letter" ? "Letter" : "A4", toc: o?.toc === true, pages: o?.pages !== false };
  }

  async function open(d) {
    const doc = await ExportActions.ready(d);
    if (!doc) return;
    const s = clean(Prefs.get("docx", DEF));
    const dlg = mk("dialog", "qp pw-dlg sql-dlg docx-dlg", null, { "aria-label": T("Xuất Word (.docx)") }), form = mk("form", "", null, { method: "dialog" });
    const field = (label, input) => { const l = mk("label", "sql-f"); l.append(mk("span", "", label), input); return l; }, check = (label, on) => { const l = mk("label", "chk"), i = mk("input", "", null, { type: "checkbox", checked: on }); l.append(i, label); return [l, i]; };
    const fonts = mk("datalist", "", null, { id: "docxFonts" }), font = mk("input", "", null, { type: "text", value: s.font, spellcheck: false }), size = mk("input", "", null, { type: "number", min: 8, max: 24, step: 0.5, value: s.size }), paper = mk("select");
    fonts.append(...FONTS.map(f => mk("option", "", null, { value: f })));
    font.setAttribute("list", "docxFonts");
    paper.append(new Option("A4", "A4"), new Option("Letter", "Letter"));
    paper.value = s.paper;
    const [tocL, toc] = check(T("Mục lục ở đầu tài liệu"), s.toc), [pagesL, pages] = check(T("Số trang ở chân trang"), s.pages), acts = mk("div", "pw-acts");
    const hint = mk("p", "muted", T("Mục lục là field của Word: khi mở file, Word hỏi có cập nhật field không — bấm Yes để điền số trang."));
    acts.append(mk("button", "main", T("⬇ Xuất .docx"), { value: "ok" }), mk("button", "", T("Huỷ"), { value: "cancel", formNoValidate: true }));
    form.append(mk("p", "", T("Xuất Word: {name}", { name: doc.name })), field(T("Font chữ"), font), field(T("Cỡ chữ"), size), field(T("Khổ giấy"), paper), tocL, hint, pagesL, acts, fonts);
    dlg.append(form);
    dlg.addEventListener("close", () => {
      dlg.remove();
      if (dlg.returnValue !== "ok") return;
      const o = clean({ font: font.value, size: size.value, paper: paper.value, toc: toc.checked, pages: pages.checked });
      Prefs.set("docx", o);
      save(doc, o);
    });
    document.body.append(dlg);
    dlg.showModal();
  }

  const canvasBlob = (cv, type) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error(T("ảnh quá lớn, hãy giảm độ phân giải"))), type, 0.92));
  const bytes = async blob => new Uint8Array(await blob.arrayBuffer());

  // data: URL → bytes Word can show: PNG and plain JPEG as they are; GIF, WebP, SVG (2×) and a JPEG turned by EXIF are drawn again.
  async function image(src) {
    const m = /^data:image\/([\w+]+)((?:;[^,;]*)*),([\s\S]*)$/i.exec(src), kind = m?.[1].toLowerCase(), img = new Image();
    if (!m) throw new Error("data:");
    img.src = src;
    try { await img.decode(); } catch { throw new Error(T("ảnh hỏng")); }
    const w = img.naturalWidth || 300, h = img.naturalHeight || 150, jpeg = /^jpe?g$/.test(kind);
    const raw = kind !== "png" && !jpeg ? null : /;base64/i.test(m[2]) ? Uint8Array.from(atob(decodeURIComponent(m[3]).replace(/\s+/g, "")), c => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[3]));
    const exif = jpeg && /Exif/.test(String.fromCharCode(...raw.subarray(0, 4096)));
    if (kind === "png" || (jpeg && !exif)) return { data: raw, type: jpeg ? "jpeg" : "png", w, h };
    const cv = document.createElement("canvas"), k = /svg/.test(kind) ? 2 : 1;
    cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return { data: await bytes(await canvasBlob(cv, jpeg ? "image/jpeg" : "image/png")), type: jpeg ? "jpeg" : "png", w, h };
  }

  async function diagram(n) {
    const r = await PreviewBridge.render(n.engine, n.code, PreviewKind.config(n.engine)), svg = SvgSanitizer.clean(r.svg), vb = svg.viewBox.baseVal;
    return { data: await bytes(await Exporter.png(svg, r.bg, 2)), type: "png", w: vb?.width || 300, h: vb?.height || 150 };
  }

  async function pictures(tree) {
    const list = DocxWrite.pictures(tree), pics = new Map(), done = new Map();
    let dead = "";
    for (const [i, n] of list.entries()) {
      if (stopped) break;
      StatusBar.msg(T("⏳ Đang vẽ ảnh và sơ đồ {i}/{n}… · bấm để ■ Dừng", { i: i + 1, n: list.length }), "", stop, T("Dừng xuất Word"));
      const key = n.t === "img" ? n.a.src : n.engine + "\n" + n.code;
      if (!done.has(key)) {
        try {
          if (dead && n.t === "diagram") throw new Error(dead);
          done.set(key, n.t === "img" ? await image(n.a.src) : await diagram(n));
        } catch (e) {
          // The sandbox page did not load: every other diagram would wait for the same time-out.
          if (n.t === "diagram" && (e.load || e.detail === undefined)) dead = e.message;
          done.set(key, { error: String(e.message || e).split("\n")[0].slice(0, 200) });
        }
      }
      pics.set(n, done.get(key));
    }
    return pics;
  }

  function named(v) {
    const g = document.createElement("canvas").getContext("2d");
    g.fillStyle = "#010203";
    g.fillStyle = v;
    return /^#[0-9a-f]{6}$/i.test(g.fillStyle) && g.fillStyle !== "#010203" ? g.fillStyle.slice(1).toUpperCase() : "";
  }

  const stop = () => { if (running) { stopped = true; StatusBar.msg(T("⏳ Đang dừng…")); } };
  const halted = () => stopped && (StatusBar.msg(T("Đã dừng — chưa tải file nào."), "warn"), true);

  async function save(doc, opts) {
    if (running) { StatusBar.msg(T("Đang xuất Word — chờ xong hoặc bấm ■ Dừng."), "warn"); return; }
    running = true; stopped = false;
    try {
      const o = clean(opts), lost = [], tree = MdRender.parse(Docs.text(doc), { diagram: PreviewKind.fence, lost, wiki: Docs.root(doc).kind === "note" });
      const base = OutputOps.baseName(doc.name).replace(/[\p{Cc}\\/:*?"<>|]+/gu, "_") || "document", h1 = tree.find(n => n.t === "h1"), pics = await pictures(tree);
      if (halted()) return;
      const r = DocxWrite.build(tree, { ...o, pics, named, title: (h1 && DocxWrite.plain(h1.c).trim()) || base, date: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
        labels: { toc: T("Mục lục"), diagram: (engine, why) => T("[Không vẽ được sơ đồ {engine}: {why}]", { engine, why }) } });
      const blob = await Zip.create(r.parts);
      if (halted()) return;
      r.report.failed.push(...lost.map(what => ({ what, why: T("chỉ có đường dẫn, không có dữ liệu ảnh") })));
      Dom.download(blob, base + ".docx", TYPE);
      report(doc, base + ".docx", r.report);
    } catch (e) { StatusBar.msg(T("Không xuất được: {msg}", { msg: e.message }), "bad"); } finally { running = false; }
  }

  function report(doc, name, r) {
    const kept = r.failed.filter(x => x.why !== "network"), first = kept.find(x => x.line), parts = [T("✔ Đã xuất Word “{name}”.", { name })];
    if (kept.length) parts.push(T("{n} mục giữ dạng chữ: {list}.", { n: I18n.num(kept.length), list: kept.slice(0, 4).map(x => (x.line ? T("sơ đồ {what} dòng {line}", { what: x.what, line: x.line }) : T("ảnh “{what}”", { what: x.what })) + (x.why ? " (" + x.why + ")" : "")).join("; ") + (kept.length > 4 ? "…" : "") }));
    if (r.network) parts.push(T("{n} ảnh trên mạng chỉ còn link.", { n: I18n.num(r.network) }));
    if (r.noToc) parts.push(T("Không có tiêu đề cấp 1–3 nên không có mục lục."));
    StatusBar.msg(parts.join(" "), r.failed.length || r.noToc ? "warn" : "good", first ? () => Views.revealLine(doc, first.line) : null);
  }

  return { open, save, clean, stop, get busy() { return running; } };
})();
