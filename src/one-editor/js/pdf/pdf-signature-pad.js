// ✍ Signature pad: draw with mouse / pen / finger (transparent background, trimmed to the ink) or pick a PNG / JPEG; ☐ remember it in this browser (IndexedDB, off by default). → { blob, w, h } | null.
const PdfSignPad = (() => {
  const { mk, button } = PowerUi, KEY = "pdfSignature", COLORS = [["#111827", "Mực đen"], ["#1d4ed8", "Mực xanh"]];

  async function dims(blob) { const b = await createImageBitmap(blob); const r = { w: b.width, h: b.height }; b.close(); return r; }
  // Ink area of the pad (+ a small edge) as a PNG.
  function trimmed(cv) {
    const g = cv.getContext("2d"), { data } = g.getImageData(0, 0, cv.width, cv.height);
    let x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (data[(y * cv.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const pad = 6, w = Math.min(cv.width, x1 + pad) - Math.max(0, x0 - pad), h = Math.min(cv.height, y1 + pad) - Math.max(0, y0 - pad), out = Object.assign(document.createElement("canvas"), { width: w, height: h });
    out.getContext("2d").drawImage(cv, Math.max(0, x0 - pad), Math.max(0, y0 - pad), w, h, 0, 0, w, h);
    return new Promise(ok => out.toBlob(b => ok(b ? { blob: b, w, h } : null), "image/png"));
  }

  function ask() {
    return new Promise(done => {
      const cv = mk("canvas", "pdt-pad"), g = cv.getContext("2d", { willReadFrequently: true }), color = mk("select"), keep = mk("input", "", null, { type: "checkbox" });
      const file = mk("input", "", null, { type: "file", accept: "image/png,image/jpeg", hidden: true }), row = mk("div", "pdt-pad-row"), keepL = mk("label", "sj-opt"), hint = mk("div", "sj-plan");
      for (const [v, l] of COLORS) color.append(new Option(T(l), v));
      let picked = null, last = null, inked = false, saved = null;
      const dpr = () => Math.min(window.devicePixelRatio || 1, 3);
      const clear = () => { g.clearRect(0, 0, cv.width, cv.height); picked = null; inked = false; hint.textContent = T("Ký trong khung bằng chuột, bút hoặc ngón tay."); };
      async function show(x) {
        const bmp = await createImageBitmap(x.blob), s = Math.min(cv.width / bmp.width, cv.height / bmp.height, 1);
        g.clearRect(0, 0, cv.width, cv.height);
        g.drawImage(bmp, (cv.width - bmp.width * s) / 2, (cv.height - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
        bmp.close();
        picked = x;
        inked = false;
      }
      const pt = e => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) * cv.width) / r.width, y: ((e.clientY - r.top) * cv.height) / r.height }; };
      cv.onpointerdown = e => { if (picked) clear(); cv.setPointerCapture(e.pointerId); last = pt(e); };
      cv.onpointermove = e => {
        if (!last) return;
        for (const ev of e.getCoalescedEvents?.() || [e]) {
          const p = pt(ev);
          g.strokeStyle = color.value;
          g.lineCap = g.lineJoin = "round";
          g.lineWidth = 2.6 * dpr() * (ev.pointerType === "pen" && ev.pressure ? 0.5 + ev.pressure : 1);
          g.beginPath();
          g.moveTo(last.x, last.y);
          g.lineTo(p.x, p.y);
          g.stroke();
          last = p;
          inked = true;
        }
      };
      cv.onpointerup = cv.onpointercancel = () => { last = null; };
      file.onchange = async () => {
        const f = file.files[0];
        file.value = "";
        if (!f) return;
        if (!/^image\/(png|jpeg)$/.test(f.type)) { hint.textContent = T("Chỉ nhận ảnh PNG hoặc JPEG."); return; }
        try { await show({ blob: f, ...(await dims(f)) }); hint.textContent = T("Ảnh “{name}” — PNG nền trong suốt sẽ đẹp nhất.", { name: f.name }); } catch (e) { hint.textContent = e.message; }
      };
      row.append(button(T("↺ Ký lại"), clear), button(T("🖼 Chọn ảnh…"), () => file.click()), color, file);
      keepL.append(keep, " " + T("Nhớ chữ ký này trong trình duyệt này"));
      const ui = SplitJoin.dialog(T("✍ Chữ ký"), [cv, row, keepL, hint], T("Đặt lên trang"), async () => {
        const r = picked || (inked ? await trimmed(cv) : null);
        if (!r) { ui.note.className = "sj-note bad"; ui.note.textContent = T("Chưa có chữ ký — ký trong khung hoặc chọn ảnh."); return false; }
        // kept: already in this browser by the user's choice ⇒ hot exit may keep it too.
        const sig = { blob: r.blob, w: r.w, h: r.h, kept: !!saved && r === saved };
        if (keep.checked) { if (await NotesDb.putMeta(KEY, { blob: r.blob, w: r.w, h: r.h }).catch(e => { console.warn("One Editor PDF signature remember:", e); return false; })) sig.kept = true; else sig.unkept = true; }
        done(sig);
        return true;
      });
      ui.dlg.classList.add("pdt-dlg");
      ui.dlg.addEventListener("close", () => done(null));
      cv.width = Math.round((cv.clientWidth || 480) * dpr());
      cv.height = Math.round((cv.clientHeight || 180) * dpr());
      clear();
      NotesDb.getMeta(KEY).then(s => {
        if (!(s?.blob instanceof Blob) || !ui.dlg.open) return;
        saved = s;
        const bad = e => { hint.textContent = T("Không đọc được chữ ký đã nhớ: {msg}", { msg: e.message }); };
        const use = button(T("Dùng chữ ký đã nhớ"), () => show(s).then(() => { hint.textContent = T("Chữ ký đã nhớ."); }, bad)), forget = button(T("🗑 Quên chữ ký đã nhớ"), async () => {
          if (!(await NotesDb.delMeta(KEY).catch(() => false))) { hint.textContent = T("Không xoá được chữ ký đã nhớ — thử lại."); return; }
          saved = null;
          use.remove();
          forget.remove();
          if (picked === s) clear();
        });
        row.append(use, forget);
        show(s).then(() => { hint.textContent = T("Chữ ký đã nhớ — ký lại trong khung để thay."); }, bad);
      });
    });
  }
  return { ask };
})();
