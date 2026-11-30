// Explorer "Ảnh ▸ Nén / Đổi định dạng / Đổi cỡ…" (phase 15e): pictures → WebP / JPEG / PNG, quality, longest edge; decoded + encoded one by one in a Blob Worker (OffscreenCanvas, EXIF orientation applied); preview before → after; new files by default, overwrite ⇒ old ones in the recycle bin; one Ctrl+Z.
const ImgConv = (() => {
  const { mk } = PowerUi, MAX = 64 << 20, F = ImgPlan.FORMATS;
  const size = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? (n / 1024).toFixed(1) + " KB" : n + " B");
  const pct = (a, b) => { const s = ImgPlan.saving(a, b); return (s > 0 ? "−" : s < 0 ? "+" : "") + I18n.num(Math.abs(s)) + "%"; };

  // Worker side (stringified, with ImgPlan.fit): one picture per call.
  function handlers() {
    return {
      async convert({ file, type, quality, max }) {
        if (typeof OffscreenCanvas === "undefined") throw new Error("OffscreenCanvas");
        const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }), s = fit(bmp.width, bmp.height, max);
        const c = new OffscreenCanvas(s.w, s.h), g = c.getContext("2d");
        // JPEG has no alpha: transparent pixels become white, not black.
        if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, s.w, s.h); }
        g.imageSmoothingQuality = "high";
        g.drawImage(bmp, 0, 0, s.w, s.h);
        const w0 = bmp.width, h0 = bmp.height;
        bmp.close();
        return { blob: await c.convertToBlob({ type, quality: quality / 100 }), w0, h0, w: s.w, h: s.h, resized: s.resized };
      },
    };
  }
  const worker = BlobWorker.create({ libs: [], code: () => "const fit = " + ImgPlan.fit + ";\nconst HANDLERS = (" + handlers + ")();" });

  async function one(node, o) {
    const { file } = await node.read();
    if (file.size > MAX) throw new Error(T("Ảnh lớn hơn {max} — bỏ qua.", { max: size(MAX) }));
    const animated = /\.gif$/i.test(node.name) && ImgPlan.gifFrames(new Uint8Array(await file.arrayBuffer())) > 1;
    const r = await worker.call("convert", { file, type: F[o.fmt].type, quality: o.quality, max: o.max }, { timeout: 60000 }).catch(e => {
      throw new Error(e.message === "OffscreenCanvas" ? T("Trình duyệt không có OffscreenCanvas trong Worker.") : T("Không đọc được ảnh: {msg}", { msg: e.message }));
    });
    return { node, name: node.name, out: ImgPlan.outName(node.name, o.fmt, r), before: file.size, after: r.blob.size, type: r.blob.type, blob: r.blob, dims: r.w0 + "×" + r.h0 + " → " + r.w + "×" + r.h, animated };
  }

  function noteText(n, fmt) {
    const names = n.names ? " (" + n.names.slice(0, 3).join(", ") + (n.names.length > 3 ? "…" : "") + ")" : "";
    if (n.code === "exif") return [T("Ảnh ghi lại qua canvas: EXIF / metadata (GPS, máy ảnh) bị xoá; hướng xoay EXIF đã áp vào ảnh."), ""];
    if (n.code === "gif") return [T("GIF động chỉ còn khung đầu: {n} file", { n: n.n }) + names, "warn"];
    if (n.code === "type") return [T("Trình duyệt không xuất được {fmt} — {n} file bỏ qua", { fmt: fmt.toUpperCase(), n: n.n }) + names, "bad"];
    if (n.code === "png") return [T("PNG không nhỏ đi đáng kể (trình duyệt không tối ưu nén PNG) — chọn WebP / JPEG để giảm cỡ."), "warn"];
    if (n.code === "bigger") return [T("{n} file lớn hơn bản gốc", { n: n.n }) + names, "warn"];
    return [T("JPEG không có nền trong suốt: vùng trong suốt thành màu trắng."), ""];
  }

  // nodes: picture files; mode: compress | format | resize (only the field that gets the focus and the resize default).
  function open(nodes, mode = "compress") {
    const p = ImgPlan.clean(Prefs.get("imgConv", {})), writable = nodes.every(n => ExplorerOps.writableNode(n) && n.parent);
    if (mode === "resize" && !p.max) p.max = 1600;
    const fmt = mk("select"), quality = mk("input", "", null, { type: "range", min: 1, max: 100, step: 1, value: p.quality }), qOut = mk("b", "ic-q", String(p.quality));
    const max = mk("input", "sj-num", null, { type: "number", min: 0, max: 32768, step: 1, value: p.max || "", placeholder: T("giữ cỡ") }), over = mk("input", "", null, { type: "checkbox" });
    for (const k of Object.keys(F)) fmt.append(new Option(k === "jpeg" ? "JPEG" : k.toUpperCase(), k));
    fmt.value = p.fmt;
    const rFmt = mk("label", "sj-opt"), rQ = mk("label", "sj-opt"), rMax = mk("label", "sj-opt"), rOver = mk("label", "sj-opt");
    rFmt.append(T("Định dạng:") + " ", fmt);
    rQ.append(T("Chất lượng:") + " ", quality, qOut);
    rMax.append(T("Cạnh dài tối đa:") + " ", max, " " + T("px (giữ tỉ lệ, không phóng to; trống = giữ cỡ)"));
    rOver.append(over, " " + T("Ghi đè file gốc (bản cũ vào thùng rác, Ctrl+Z khôi phục)"));
    const body = mk("tbody"), table = mk("table", "ic-table"), wrap = mk("div", "ic-wrap"), total = mk("div", "sj-plan"), notes = mk("ul", "qr-notes");
    const head = mk("tr");
    for (const h of ["File", "Cỡ ảnh", "Dung lượng", "Tiết kiệm"]) head.append(mk("th", "", T(h)));
    table.append(mk("thead"), body);
    table.tHead.append(head);
    wrap.append(table);
    const ro = writable ? [] : [mk("div", "sj-note warn", T("Folder chỉ đọc — chỉ xem trước được; mở folder có quyền ghi (📂 Mở folder) để ghi file."))];
    const read = () => ImgPlan.clean({ fmt: fmt.value, quality: quality.value, max: max.value, overwrite: over.checked });

    let gen = 0, cache = { key: "", rows: [] }, timer = 0;
    const key = o => o.fmt + "|" + o.quality + "|" + o.max;
    function paint(o, rows) {
      body.replaceChildren(...rows.map(r => {
        const tr = mk("tr", r.error || r.type !== F[o.fmt].type ? "bad" : "");
        tr.append(mk("td", "", r.name + (r.out ? " → " + r.out : "")), mk("td", "", r.dims || ""), mk("td", "", r.error ? r.error : size(r.before) + " → " + size(r.after)), mk("td", r.after > r.before ? "warn" : "", r.error ? "" : pct(r.before, r.after)));
        return tr;
      }));
      const ok = rows.filter(r => !r.error && r.type === F[o.fmt].type), a = ok.reduce((s, r) => s + r.before, 0), b = ok.reduce((s, r) => s + r.after, 0);
      total.textContent = rows.length < nodes.length ? T("Đang xem trước {k} / {n}…", { k: rows.length, n: nodes.length })
        : T("Tổng {n} ảnh: {a} → {b} ({p})", { n: ok.length, a: size(a), b: size(b), p: pct(a, b) });
      notes.replaceChildren(...ImgPlan.notes(rows.filter(r => !r.error), o.fmt).map(n => { const [t, cls] = noteText(n, o.fmt); return mk("li", cls, t); }));
    }
    // → rows for o (cached per option set); a newer call stops this one.
    async function compute(o) {
      const g = ++gen, k = key(o);
      if (cache.key !== k) cache = { key: k, rows: [] };
      for (let i = cache.rows.length; i < nodes.length; i++) {
        const r = await one(nodes[i], o).catch(e => ({ node: nodes[i], name: nodes[i].name, error: e.message }));
        if (g !== gen) return null;
        cache.rows[i] = r;
        paint(o, cache.rows);
      }
      paint(o, cache.rows);
      return cache.rows;
    }
    const preview = () => { clearTimeout(timer); timer = setTimeout(() => compute(read()).catch(e => { total.textContent = e.message; }), 250); };
    const sync = () => { const png = fmt.value === "png"; quality.disabled = png; rQ.classList.toggle("off", png); qOut.textContent = quality.value; };
    fmt.addEventListener("input", () => { sync(); preview(); });
    quality.addEventListener("input", () => { qOut.textContent = quality.value; preview(); });
    max.addEventListener("input", preview);
    sync();

    const ui = SplitJoin.dialog(T("Ảnh: nén / đổi định dạng / đổi cỡ — {n} file", { n: nodes.length }), [rFmt, rQ, rMax, rOver, wrap, total, notes, ...ro], T("Ghi file"), async ui => {
      if (!writable) { ui.note.textContent = T("Folder chỉ đọc — chỉ xem trước được; mở folder có quyền ghi (📂 Mở folder) để ghi file."); return false; }
      const o = read();
      Prefs.set("imgConv", { fmt: o.fmt, quality: o.quality, max: o.max });
      const rows = await compute(o);
      if (!rows) return false;
      const good = rows.filter(r => !r.error && r.type === F[o.fmt].type);
      if (!good.length) { ui.note.textContent = T("Không có ảnh nào ghi được."); return false; }
      if (o.overwrite && !confirm(T("Ghi đè {n} file gốc? Bản cũ chuyển vào thùng rác (Ctrl+Z trong Explorer khôi phục).", { n: good.length }))) return false;
      return write(good, o, ui, rows.length - good.length);
    });
    ui.dlg.classList.add("ic-dlg");
    ui.dlg.querySelector("button.main").disabled = !writable;
    (mode === "resize" ? max : mode === "format" ? fmt : quality).focus();
    preview();
  }

  // Originals → the recycle bin in batches under its per-delete cap (each batch keeps the earlier ones); a failure purges what was kept, nothing is overwritten. → { ids (by row), dropped }.
  async function keepOld(rows) {
    const total = rows.reduce((s, r) => s + r.before, 0);
    if (total > TrashQuota.TOTAL) throw new Error(T("Ảnh gốc tổng {mb} MB vượt dung lượng thùng rác ({max} MB) — chọn ít ảnh hơn hoặc ghi ra file mới.", { mb: Math.ceil(total / TrashQuota.MB), max: TrashQuota.TOTAL / TrashQuota.MB }));
    const batches = [];
    for (const r of rows) {
      const b = batches.at(-1);
      if (b && TrashQuota.fits(b.bytes + r.before, b.rows.length + 1)) { b.rows.push(r); b.bytes += r.before; } else batches.push({ rows: [r], bytes: r.before });
    }
    const ids = [];
    let dropped = 0;
    try {
      for (const b of batches) { const k = await TrashStore.put(b.rows.map(r => r.node), ids); ids.push(...k.ids); dropped += k.dropped; }
    } catch (e) {
      if (ids.length) await TrashStore.purge(ids).catch(() => {});
      throw new Error(T("Không giữ được bản cũ trong thùng rác ({why}) — chưa ghi đè gì.", { why: e.message }));
    }
    return { ids, dropped };
  }

  async function write(rows, o, ui, skipped = 0) {
    const parents = [...new Set(rows.map(r => r.node.parent))];
    for (const p of parents) await LocalFs.writable(p.handle);
    let kept = null;
    if (o.overwrite) kept = await keepOld(rows);
    const made = [], ids = [], bad = [], docs = [], failed = new Set();
    for (const [k, r] of rows.entries()) {
      ui.progress(k, rows.length, T("Đang ghi {k} / {n}: {name}", { k: k + 1, n: rows.length, name: r.out }));
      const dir = r.node.parent.handle;
      try {
        // Overwrite with the same name writes into the old file; a new name is written first, the old file leaves after.
        const same = o.overwrite && r.out.toLowerCase() === r.name.toLowerCase();
        const h = same ? r.node.handle : await dir.getFileHandle(await ExplorerOps.freeName(dir, r.out, false), { create: true });
        const w = await h.createWritable();
        try { await w.write(r.blob); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; }
        made.push({ handle: h, parent: dir, path: r.node.parent.path });
        if (o.overwrite && !same) { docs.push(...await ExplorerDisk.openDocsOf(r.node.handle)); await LocalFs.remove(r.node); }
        if (kept) ids.push(kept.ids[k]);
      } catch (e) { failed.add(r); bad.push("“" + r.name + "”: " + e.message); if (kept) await TrashStore.purge([kept.ids[k]]).catch(() => {}); }
    }
    docs.forEach(d => Docs.update(d, { handle: null, dirty: true, stale: false }, "dirty"));
    parents.forEach(p => ExplorerDisk.reload(p));
    const label = T("Ảnh: ghi {n} file", { n: made.length });
    const step = !made.length ? null : o.overwrite ? ExplorerUndo.push(label, async () => {
      const back = made.map(m => ExplorerUndo.like(m.handle, m.parent, m.path)), removed = await ExplorerDisk.remove(back, { undoable: false, keep: ids });
      if (ids.length) await TrashStore.restoreIds(ids);
      parents.forEach(p => ExplorerDisk.reload(p));
      if (!removed) throw ExplorerUndo.shown();
    }) : ExplorerUndo.created(label, made);
    const ok = rows.filter(r => !failed.has(r)), a = ok.reduce((s, r) => s + r.before, 0), b = ok.reduce((s, r) => s + r.after, 0);
    const msg = T("✔ Đã ghi {n} ảnh ({a} → {b}, {p}).", { n: made.length, a: size(a), b: size(b), p: pct(a, b) }) + (bad.length ? " " + T("Lỗi: {list}", { list: bad.join(" · ") }) : "") + (step ? " " + T("Ctrl+Z trong Explorer ⇒ hoàn tác.") : "") + (kept?.dropped ? " " + T("Thùng rác đầy — đã bỏ {n} mục cũ nhất.", { n: kept.dropped }) : "") + (skipped ? " " + T("Bỏ qua {n} ảnh không đọc / xuất được (dòng đỏ ở bảng xem trước).", { n: skipped }) : "");
    StatusBar.msg(msg, bad.length ? "bad" : kept?.dropped || skipped ? "warn" : "good", step ? () => ExplorerUndo.undo(step) : null, step ? T("Bấm để hoàn tác") : "");
    ui.progress(rows.length, rows.length, msg);
    return !bad.length;
  }

  return { open, worker };
})();
