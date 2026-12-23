// 🏷 Stamp dialog: page numbers · Bates · header / footer · text watermark · picture watermark on the pages chosen → a new PDF tab (this one unchanged); live preview of the first stamped page.
const PdfStamp = (() => {
  const { mk, button } = PowerUi, S = PdfStampPure, MM = 72 / 25.4, FONT = "OE PDF Vi";
  const KINDS = [["num", "Số trang"], ["bates", "Bates (số hồ sơ)"], ["hf", "Header / footer"], ["wm", "Watermark chữ"], ["wmi", "Watermark ảnh"]];
  const ARROWS = { tl: "↖", tc: "↑", tr: "↗", ml: "←", mc: "•", mr: "→", bl: "↙", bc: "↓", br: "↘" };
  const defs = () => ({
    num: { text: T("Trang {n}/{total}"), pos: "bc", size: 10, color: "#334155", op: 100, angle: 0 },
    bates: { prefix: "ABC-", digits: 6, pos: "br", size: 10, color: "#111827", op: 100, angle: 0 },
    hf: { text: "{file} · {date}", pos: "tc", size: 9, color: "#475569", op: 100, angle: 0 },
    wm: { text: T("BẢN SAO"), pos: "mc", size: 64, color: "#dc2626", op: 25, angle: 45 },
    wmi: { pos: "mc", scale: 50, op: 30, angle: 0 },
  });
  let fontP = null;
  // Be Vietnam Pro (the font the PDF gets) for the preview canvas.
  const font = () => (fontP ??= VendorPaths.load("pdfFontVi").then(() => {
    const f = new FontFace(FONT, Uint8Array.from(atob(globalThis.OEWorkerLibs.pdfFontVi()), c => c.charCodeAt(0)));
    return f.load().then(x => document.fonts.add(x));
  }).catch(e => { console.warn("One Editor PDF preview font:", e); }));
  const rgb = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255);
  const today = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return I18n.lang === "vi" ? p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() : d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); };

  // The seen page (crop + extra rotation) on a canvas cssW wide → { cv, W, H } (W × H in pt).
  async function snap(t, p, cssW) {
    const raw = p.s < 0 ? { w: p.w, h: p.h } : await PdfEngine.size(t.srcs[p.s].pdf, p.i), sz = PdfGeom.seen(raw.w, raw.h, p.c, p.r), cv = document.createElement("canvas");
    if (p.s < 0) { cv.width = cssW; cv.height = Math.round((cssW * sz.h) / sz.w); const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); return { cv, W: sz.w, H: sz.h }; }
    const vc = p.c ? PdfGeom.turn(p.c, p.r) : [0, 0, 1, 1];
    await PdfEngine.draw(t.srcs[p.s].pdf, p.i, cv, cssW / (vc[2] - vc[0]), p.r);
    const part = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round((vc[2] - vc[0]) * cv.width)), height: Math.max(1, Math.round((vc[3] - vc[1]) * cv.height)) });
    part.getContext("2d").drawImage(cv, vc[0] * cv.width, (1 - vc[3]) * cv.height, part.width, part.height, 0, 0, part.width, part.height);
    return { cv: part, W: sz.w, H: sz.h };
  }
  // One stamp item drawn the way the PDF writer places it (y up → canvas y down).
  function paintItem(g, m, W, H, k, bmp) {
    g.save();
    g.globalAlpha = m.op ?? 1;
    if (m.t === "txt") {
      g.font = m.size * k + 'px "' + FONT + '", sans-serif';
      const o = S.textAt(m.pos, W, H, g.measureText(m.s).width / k, m.size, m.m, m.a);
      g.translate(o.x * k, (H - o.y) * k);
      g.rotate((-o.angle * Math.PI) / 180);
      g.fillStyle = "rgb(" + m.rgb.map(v => Math.round(v * 255)).join(",") + ")";
      g.fillText(m.s, 0, 0);
    } else if (bmp) {
      const o = S.imageAt(m.pos, W, H, bmp.width, bmp.height, m.scale, m.m, m.a);
      g.translate(o.x * k, (H - o.y) * k);
      g.rotate((-o.angle * Math.PI) / 180);
      g.drawImage(bmp, 0, -o.h * k, o.w * k, o.h * k);
    }
    g.restore();
  }

  function dialog(t) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const pref = Prefs.get("pdfStamp", {}), d = defs(), o = { kind: pref.kind || "num", range: pref.range || "", skip: pref.skip || 0, start: pref.start || 1, margin: pref.margin ?? 12 };
    for (const k of Object.keys(d)) o[k] = { ...d[k], ...(pref[k] || {}) };
    let pic = null, bmp = null, base = null, timer = 0;
    const inp = (type, attrs) => mk("input", type === "number" ? "sj-num" : "pdt-range", null, { type, ...attrs }), lab = (text, ...x) => { const l = mk("label", "sj-opt"); l.append(T(text) + " ", ...x); return l; };
    const kind = mk("select");
    for (const [k, l] of KINDS) kind.append(new Option(T(l), k));
    kind.value = o.kind;
    const text = inp("text", { spellcheck: false }), prefix = inp("text", { spellcheck: false }), digits = inp("number", { min: 1, max: 12 }), size = inp("number", { min: 4, max: 300, step: 1 });
    const color = inp("color", {}), op = inp("number", { min: 5, max: 100, step: 5 }), angle = inp("number", { min: -180, max: 180, step: 5 }), scale = inp("number", { min: 5, max: 100, step: 5 });
    const margin = inp("number", { min: 0, max: 100, step: 1, value: o.margin }), range = inp("text", { value: o.range, spellcheck: false, placeholder: T("tất cả") }), skip = inp("number", { min: 0, max: 9999, value: o.skip }), start = inp("number", { min: 0, max: 999999, value: o.start });
    const posBox = mk("div", "pdt-pos9"), file = mk("input", "", null, { type: "file", accept: "image/png,image/jpeg", hidden: true }), picName = mk("span", "pdt-mn");
    const cv = mk("canvas", "pdt-stamp-cv"), plan = mk("div", "sj-plan");
    for (const p of S.POS) { const b = button(ARROWS[p], () => { o[kind.value].pos = p; sync(); }); b.dataset.pos = p; b.className = "fi-nav"; posBox.append(b); }
    const rows = { text: lab("Nội dung:", text), bates: lab("Tiền tố:", prefix, " " + T("Số chữ số:") + " ", digits), look: lab("Cỡ (pt):", size, " ", color), op: lab("Độ đậm (%):", op, " " + T("Góc (°):") + " ", angle),
      img: lab("Ảnh:", button(T("🖼 Chọn ảnh…"), () => file.click()), picName, " " + T("Rộng (% trang):") + " ", scale), start: lab("Bắt đầu từ số:", start) };
    rows.text.title = T("Biến: {n} số trang · {total} tổng · {date} ngày hôm nay · {file} tên file");
    const body = [lab("Loại:", kind), rows.text, rows.bates, rows.img, rows.look, rows.op, lab("Vị trí:", posBox, " " + T("Lề (mm):") + " ", margin), lab("Trang:", range, " " + T("Bỏ qua") + " ", skip, " " + T("trang đầu")), rows.start, cv, plan, file];
    // Form → settings of kind k (the one the boxes show).
    let shown = kind.value;
    function read(k = shown) {
      const c = o[k];
      if ("text" in c) c.text = text.value;
      if (k === "bates") Object.assign(c, { prefix: prefix.value, digits: +digits.value || 6 });
      if ("size" in c) Object.assign(c, { size: Math.max(4, +size.value || 10), color: color.value });
      if (k === "wmi") c.scale = Math.min(100, Math.max(5, +scale.value || 50));
      Object.assign(c, { op: Math.min(100, Math.max(5, +op.value || 100)), angle: +angle.value || 0 });
      Object.assign(o, { kind: kind.value, range: range.value, skip: Math.max(0, +skip.value || 0), start: +start.value || 0, margin: Math.max(0, +margin.value || 0) });
    }
    // Pages and their marks → { idx, list: [{ at, items }] } or { err }.
    function plan0() {
      read();
      const r = range.value.trim() ? PdfRange.parse(range.value, t.pages.length) : { pages: t.pages.map((_, k) => k) };
      if (r.err) return { err: T("Khoảng trang không hiểu được: “{part}”", { part: r.err }) };
      const c = o[o.kind], nums = S.stampNumbers([...new Set(r.pages)].sort((a, b) => a - b), o.skip, o.start), m = o.margin * MM, date = today();
      const item = x => (o.kind === "wmi" ? { t: "img", id: "wm", pos: c.pos, m, scale: c.scale / 100, a: c.angle, op: c.op / 100 }
        : { t: "txt", s: o.kind === "bates" ? S.stampBates(c.prefix, x.n, c.digits) : S.stampFill(c.text, { n: x.n, total: x.total, date, file: t.doc.name }), size: c.size, rgb: rgb(c.color), op: c.op / 100, pos: c.pos, m, a: c.angle });
      return { list: nums.map(x => ({ at: x.at, items: [item(x)] })) };
    }
    function sync() {
      const c = o[kind.value], k = shown = kind.value;
      if ("text" in c) text.value = c.text;
      prefix.value = c.prefix ?? "";
      digits.value = c.digits ?? 6;
      size.value = c.size ?? 10;
      color.value = c.color ?? "#000000";
      op.value = c.op;
      angle.value = c.angle;
      scale.value = c.scale ?? 50;
      rows.text.hidden = !("text" in c);
      rows.bates.hidden = k !== "bates";
      rows.img.hidden = k !== "wmi";
      rows.look.hidden = k === "wmi";
      rows.start.hidden = !(k === "num" || k === "bates");
      for (const b of posBox.children) b.classList.toggle("on", b.dataset.pos === c.pos);
      draw();
    }
    // Preview: the first stamped page, redrawn a moment after the last change.
    function draw() {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const r = plan0();
        plan.className = "sj-plan" + (r.err || !r.list.length ? " bad" : "");
        plan.textContent = r.err || (r.list.length ? T("→ {n} trang được đóng dấu, ra file PDF mới ở view bên cạnh.", { n: r.list.length }) : T("Không có trang nào để đóng dấu."));
        const first = r.list?.[0], p = first && t.pages[first.at];
        if (!p) return;
        try {
          await font();
          if (base?.k !== p.k) base = { k: p.k, ...(await snap(t, p, 300)) };
          cv.width = base.cv.width;
          cv.height = base.cv.height;
          const g = cv.getContext("2d");
          g.drawImage(base.cv, 0, 0);
          for (const m of first.items) paintItem(g, m, base.W, base.H, cv.width / base.W, bmp);
        } catch (e) { console.warn("One Editor PDF stamp preview:", e); }
      }, 120);
    }
    file.onchange = async () => {
      const f = file.files[0];
      file.value = "";
      if (!f) return;
      if (!/^image\/(png|jpeg)$/.test(f.type)) { plan.textContent = T("Chỉ nhận ảnh PNG hoặc JPEG."); return; }
      pic = f;
      bmp?.close();
      bmp = await createImageBitmap(f).catch(() => null);
      if (!bmp) { pic = null; picName.textContent = ""; plan.className = "sj-plan bad"; plan.textContent = T("Không đọc được ảnh “{name}”.", { name: f.name }); return; }
      picName.textContent = f.name;
      draw();
    };
    for (const x of [text, prefix, digits, size, color, op, angle, scale, margin, range, skip, start]) x.addEventListener("input", draw);
    kind.onchange = () => { read(); sync(); };
    const ui = SplitJoin.dialog(T("🏷 Đóng dấu lên trang"), body, T("Tạo file"), async ui => {
      const r = plan0();
      if (r.err || !r.list.length || (o.kind === "wmi" && !pic) || (o.kind !== "wmi" && !r.list[0].items[0].s.trim())) {
        ui.note.className = "sj-note bad";
        ui.note.textContent = r.err || (!r.list.length ? T("Không có trang nào để đóng dấu.") : o.kind === "wmi" ? T("Chưa chọn ảnh.") : T("Nội dung trống."));
        return false;
      }
      Prefs.set("pdfStamp", o);
      await PdfDocState.ready(t);
      const ex = PdfDocState.extra(t, t.pages, { outline: true }) || {}, at = new Map(r.list.map(x => [x.at, x.items]));
      ex.marks = t.pages.map((_, k) => [...(ex.marks?.[k] || []), ...(at.get(k) || [])]);
      ex.imgs = [...(ex.imgs || []), ...(pic ? [{ id: "wm", blob: pic }] : [])];
      ui.progress(0, 1, T("Đang đóng dấu {n} trang…", { n: r.list.length }));
      const off = PdfLayout.watch(ui);
      const bytes = await PdfBuild.build(PdfEdit.srcList(t), t.pages, PdfEdit.encryptOf(t), ex, PdfEdit.noted(t)).finally(off);
      const name = PdfSplitPlan.base(t.doc.name) + "-" + { num: "numbered", bates: "bates", hf: "stamped", wm: "watermark", wmi: "watermark" }[o.kind] + ".pdf";
      await PdfEdit.toTab(t, bytes, name);
      PdfEdit.report(t, T("Đã tạo “{name}” (chưa lưu).", { name }));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    sync();
  }
  return { dialog };
})();
