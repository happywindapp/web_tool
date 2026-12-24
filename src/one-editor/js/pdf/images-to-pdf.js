// 📕 Pictures → 1 PDF (Explorer "Ảnh ▸ Gộp thành PDF…", demo): order ▲ ▼ ✕, page = the picture's size / A4 / Letter (turned to the picture), margin → a new unsaved PDF tab.
const ImagesToPdf = (() => {
  const { mk, button } = PowerUi, MM = 72 / 25.4;
  const SHEETS = { image: null, a4: [595.28, 841.89], letter: [612, 792] };
  const lab = (...x) => { const l = mk("label", "sj-opt"); l.append(...x); return l; };

  // File → { bytes, png, w, h }: JPEG / PNG kept as they are (an EXIF-turned JPEG is redrawn upright), other formats redrawn as PNG.
  async function prep(file) {
    const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer()), jpg = head[0] === 0xff && head[1] === 0xd8, png = head[0] === 0x89 && head[1] === 0x50;
    const bmp = await createImageBitmap(file);
    try {
      if (png || (jpg && PdfImgPure.jpegOrientation(head) === 1)) return { bytes: await file.arrayBuffer(), png, w: bmp.width, h: bmp.height };
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      c.getContext("2d").drawImage(bmp, 0, 0);
      const blob = await c.convertToBlob(jpg ? { type: "image/jpeg", quality: 0.92 } : { type: "image/png" });
      return { bytes: await blob.arrayBuffer(), png: !jpg, w: bmp.width, h: bmp.height };
    } finally { bmp.close(); }
  }

  // items: [{ name, file }] in order.
  async function open(items) {
    const rows = [], bad = [];
    for (const it of items) {
      try { rows.push({ name: it.name, ...(await prep(it.file)) }); }
      catch (e) { console.warn("One Editor images → PDF:", e); bad.push(T("Không đọc được ảnh “{name}”: {msg}", { name: it.name, msg: e.message })); }
    }
    if (!rows.length) return void StatusBar.msg(bad.join(" · "), "bad");
    const p0 = Prefs.get("imagesToPdf", {}), list = mk("div", "pdt-mlist"), sheet = mk("select"), margin = mk("input", "sj-num", null, { type: "number", min: 0, max: 50, step: 1, value: p0.margin ?? 0 });
    const auto = mk("input", "", null, { type: "checkbox", checked: p0.auto !== false }), autoRow = lab(auto, " " + T("Xoay khổ giấy theo hướng từng ảnh (dọc / ngang)")), plan = mk("div", "sj-plan");
    sheet.append(new Option(T("Theo cỡ ảnh"), "image"), new Option("A4", "a4"), new Option("Letter", "letter"));
    sheet.value = p0.sheet || "image";
    function paint() {
      list.replaceChildren(...rows.map((r, k) => {
        const row = mk("div", "pdt-mrow"), up = button("▲", () => { [rows[k - 1], rows[k]] = [rows[k], rows[k - 1]]; paint(); }, T("Lên")), down = button("▼", () => { [rows[k + 1], rows[k]] = [rows[k], rows[k + 1]]; paint(); }, T("Xuống"));
        const drop = button("✕", () => { rows.splice(k, 1); paint(); }, T("Bỏ ảnh này"));
        up.disabled = !k;
        down.disabled = k === rows.length - 1;
        drop.disabled = rows.length < 2;
        row.append(mk("b", "", (k + 1) + ". " + r.name), mk("span", "pdt-mn", r.w + " × " + r.h), up, down, drop);
        return row;
      }));
      update();
    }
    function update() {
      autoRow.hidden = sheet.value === "image";
      plan.textContent = T("→ {n} trang, tab PDF mới chưa lưu.", { n: rows.length });
    }
    sheet.addEventListener("input", update);
    const ui = SplitJoin.dialog(T("Gộp {n} ảnh thành PDF", { n: rows.length }), [list, lab(T("Khổ trang:"), " ", sheet, " " + T("Lề (mm):") + " ", margin), autoRow, plan], T("Tạo PDF"), async ui => {
      if (rows.reduce((a, r) => a + r.bytes.byteLength, 0) > PdfTab.WRITE_MAX) { ui.note.className = "sj-note bad"; ui.note.textContent = T("Các file nguồn cộng lại lớn hơn {mb} MB — chưa ghi được cỡ này.", { mb: PdfTab.WRITE_MAX >> 20 }); return false; }
      const o = { sheet: sheet.value, margin: Math.min(50, Math.max(0, +margin.value || 0)), auto: auto.checked };
      Prefs.set("imagesToPdf", o);
      const items = rows.map(r => ({ bytes: r.bytes.slice(0), png: r.png, ...PdfImgPure.imgPlace(r.w, r.h, SHEETS[o.sheet], o.margin * MM, o.auto) }));
      const off = PdfLayout.watch(ui);
      const bytes = await PdfBuild.images(items, p => ui.progress(p.done, p.total, T("Đang ghép ảnh {k} / {n}…", { k: p.done, n: p.total }))).finally(off);
      const name = rows[0].name.replace(/\.[^.]+$/, "") + (rows.length > 1 ? "-merged" : "") + ".pdf";
      await PdfEdit.toTab(null, bytes, name);
      StatusBar.msg(T("Đã ghép {n} ảnh thành “{name}” (chưa lưu).", { n: rows.length, name }), "good");
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    if (bad.length) { ui.note.className = "sj-note warn"; ui.note.textContent = bad.join(" · "); }
    paint();
  }

  const fromNodes = async nodes => open(await Promise.all(nodes.map(async n => ({ name: n.name, file: (await n.read()).file }))));
  return { open, fromNodes };
})();
