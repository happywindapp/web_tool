// 📕 PDF split (✂ in the tab, Explorer "PDF ▸ Tách…") → ZIP or files in a folder; merge (Explorer "PDF ▸ Gộp…", demo) → a new unsaved PDF tab.
const PdfSplitMerge = (() => {
  const { mk, button } = PowerUi;
  const radio = (name, v, on) => mk("input", "", null, { type: "radio", name, value: v, checked: on });
  const lab = (...x) => { const l = mk("label", "sj-opt"); l.append(...x); return l; };

  // Bookmarks to depth 2 → [{ title, at (position in the tab's page list), depth }]; a destination that does not resolve is left out.
  async function marks(t) {
    const pdf = t.srcs[0].pdf, pos = new Map(), out = [];
    t.pages.forEach((p, k) => { if (p.s === 0 && !pos.has(p.i)) pos.set(p.i, k); });
    async function walk(items, depth) {
      for (const it of items || []) {
        let at = -1;
        try {
          const d = typeof it.dest === "string" ? await pdf.getDestination(it.dest) : it.dest;
          if (Array.isArray(d)) at = pos.get(typeof d[0] === "number" ? d[0] : await pdf.getPageIndex(d[0])) ?? -1;
        } catch (e) { console.warn("One Editor PDF bookmark:", e); }
        if (at >= 0) out.push({ title: it.title, at, depth });
        if (depth < 2) await walk(it.items, depth + 1);
      }
    }
    await walk(await pdf.getOutline().catch(() => null), 1);
    return out;
  }

  // Files into dir (a folder node with a handle); none may exist already; a failure removes what was written. → handles.
  async function writeAll(dir, names, outs) {
    await LocalFs.writable(dir.handle);
    const taken = [];
    for (const n of names) if (await LocalFs.exists(dir.handle, n)) taken.push(n);
    if (taken.length) throw new Error(T("Đã có {n} file cùng tên trong folder ({names}) — đổi tên / xoá trước rồi chạy lại.", { n: taken.length, names: taken.slice(0, 3).join(", ") }));
    const made = [];
    try { for (const [k, n] of names.entries()) { const h = await dir.handle.getFileHandle(n, { create: true }); made.push(h); await LocalFs.writeHandle(h, outs[k]); } }
    catch (e) { for (const h of made) await dir.handle.removeEntry(h.name).catch(() => {}); throw e; }
    return made;
  }

  // o.dir: the file's folder node in the Explorer (writable) ⇒ "write next to the file" with one Ctrl+Z.
  async function split(t, o = {}) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const n = t.pages.length, p = Prefs.get("pdfSplit", {}), bm = await marks(t), half = Math.ceil(n / 2);
    const mode = [radio("pdf-sm", "ranges", true), radio("pdf-sm", "every", false), radio("pdf-sm", "each", false), radio("pdf-sm", "m1", false), radio("pdf-sm", "m2", false)];
    if (p.mode) mode.forEach(r => { r.checked = r.value === p.mode; });
    const ranges = mk("input", "pdt-range", null, { type: "text", value: p.ranges || (n > 1 ? "1-" + half + ", " + (half + 1) + "-" : "1"), spellcheck: false });
    const every = mk("input", "sj-num", null, { type: "number", min: 1, max: Math.max(1, n), step: 1, value: p.every || 2 });
    const m1 = bm.filter(m => m.depth === 1).length;
    mode[3].disabled = !m1;
    mode[4].disabled = bm.length === m1;
    const outs = [radio("pdf-so", "zip", true), ...(o.dir ? [radio("pdf-so", "here", false)] : []), ...(LocalFs.canDir ? [radio("pdf-so", "pick", false)] : [])];
    if (p.out) outs.forEach(r => { r.checked = r.value === p.out; });
    if (!outs.some(r => r.checked)) outs[0].checked = true;
    const plan = mk("div", "sj-plan"), val = list => list.find(r => r.checked)?.value;
    function parts() {
      const m = val(mode);
      if (m === "ranges") { const r = PdfSplitPlan.ranges(ranges.value, n); return r.err ? { err: T("Khoảng trang không hiểu được: “{part}”", { part: r.err }) } : { list: r.parts.map(pages => ({ pages })) }; }
      if (m === "every" || m === "each") return { list: PdfSplitPlan.every(n, m === "each" ? 1 : +every.value).map(pages => ({ pages })) };
      return { list: PdfSplitPlan.byMarks(bm.filter(x => x.depth <= (m === "m1" ? 1 : 2)), n) };
    }
    function preview() {
      const r = parts();
      plan.className = "sj-plan" + (r.err || !r.list?.length ? " bad" : "");
      if (r.err || !r.list.length) { plan.textContent = r.err || T("Không có trang nào để tách."); return; }
      const names = PdfSplitPlan.names(t.doc.name, r.list);
      plan.textContent = T("→ {n} file: {names}", { n: names.length, names: names.slice(0, 4).join(", ") + (names.length > 4 ? ", …" : "") });
    }
    for (const x of [...mode, ranges, every]) x.addEventListener("input", preview);
    const outLabels = { zip: T("1 file ZIP (tải xuống / chọn nơi lưu)"), here: T("Ghi vào folder của file (Ctrl+Z trong Explorer để bỏ)"), pick: T("Ghi vào folder khác…") };
    const body = [lab(mode[0], " " + T("Theo khoảng (mỗi phần cách nhau dấu phẩy = 1 file):") + " ", ranges), lab(mode[1], " " + T("Mỗi") + " ", every, " " + T("trang")), lab(mode[2], " " + T("Mỗi trang 1 file")),
      lab(mode[3], " " + T("Theo bookmark cấp 1 ({n})", { n: m1 })), lab(mode[4], " " + T("Theo bookmark cấp 1 + 2 ({n})", { n: bm.length })), mk("hr", "menu-sep"), ...outs.map(r => lab(r, " " + outLabels[r.value])), plan];
    const ui = SplitJoin.dialog(T("Tách “{name}” ({n} trang)", { name: t.doc.name, n }), body, T("Tách"), async ui => {
      const r = parts();
      if (r.err || !r.list?.length) { ui.note.className = "sj-note bad"; ui.note.textContent = r.err || T("Không có trang nào để tách."); return false; }
      const out = val(outs);
      Prefs.set("pdfSplit", { mode: val(mode), ranges: ranges.value, every: +every.value || 2, out });
      PdfBuild.check(PdfEdit.srcList(t), t.pages);
      // Pickers first: they need the click's user activation, which is gone after a long build.
      const names = PdfSplitPlan.names(t.doc.name, r.list), dir = out === "here" ? o.dir : out === "pick" ? await LocalFs.pickDirectory() : null;
      const zip = out === "zip" ? await LocalFs.saveTarget(PdfSplitPlan.base(t.doc.name) + "-split.zip") : null;
      if ((out === "pick" && !dir) || (out === "zip" && !zip)) return false;
      const off = PdfLayout.watch(ui);
      const lists = r.list.map(x => x.pages.map(k => t.pages[k]));
      const files = await PdfBuild.parts(PdfEdit.srcList(t), lists, PdfEdit.encryptOf(t), k => ui.progress(k, names.length, T("Đang tạo {k} / {n}…", { k, n: names.length })), PdfDocState.extra(t, null, { parts: lists }), PdfEdit.noted(t)).finally(off);
      if (!dir) {
        await LocalFs.writeTarget(zip, await Zip.create(names.map((name, k) => ({ name, data: files[k] }))));
        PdfEdit.report(t, T("✔ Đã tách thành {n} file trong “{name}”.", { n: names.length, name: zip.name }));
        return true;
      }
      const made = await writeAll(dir, names, files);
      if (out === "here") {
        try { ExplorerDisk.reload(dir); ExplorerUndo.created(T("Tách “{name}” thành {n} file", { name: t.doc.name, n: made.length }), made.map(h => ({ handle: h, parent: dir.handle, path: dir.path }))); }
        catch (e) { StatusBar.msg(T("Không ghi được bước hoàn tác: {msg}", { msg: e.message }), "warn"); return true; }
      }
      PdfEdit.report(t, T("✔ Đã tách thành {n} file trong folder “{name}”.", { n: made.length, name: dir.name }));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    preview();
  }

  // items: [{ name, file }] in order; o: { interleave, reverse } preset (demo).
  async function merge(items, o = {}) {
    const rows = [];
    for (const it of items) {
      try { const x = await PdfEdit.openFile(it.file); if (x) rows.push({ ...it, ...x, range: mk("input", "pdt-range", null, { type: "text", placeholder: T("tất cả"), spellcheck: false }) }); }
      catch (e) { StatusBar.msg(T("Không đọc được PDF “{name}”: {msg}", { name: it.name, msg: e.message }), "bad"); }
    }
    if (!rows.length) return;
    const list = mk("div", "pdt-mlist"), mix = mk("input", "", null, { type: "checkbox", checked: !!o.interleave }), rev = mk("input", "", null, { type: "checkbox", checked: o.reverse !== false });
    const mixRow = lab(mix, " " + T("Xen kẽ trang 2 file (scan 2 mặt: file 2 là mặt sau)")), revRow = lab(rev, " " + T("Mặt sau theo thứ tự ngược (trang cuối scan trước)"));
    const plan = mk("div", "sj-plan");
    function paint() {
      list.replaceChildren(...rows.map((r, k) => {
        const row = mk("div", "pdt-mrow"), up = button("▲", () => { [rows[k - 1], rows[k]] = [rows[k], rows[k - 1]]; paint(); }, T("Lên")), down = button("▼", () => { [rows[k + 1], rows[k]] = [rows[k], rows[k + 1]]; paint(); }, T("Xuống"));
        const drop = button("✕", () => { PdfEngine.close(rows.splice(k, 1)[0].pdf); paint(); }, T("Bỏ file này"));
        up.disabled = !k;
        down.disabled = k === rows.length - 1;
        drop.disabled = rows.length < 2;
        row.append(mk("b", "", (k + 1) + ". " + r.name), mk("span", "pdt-mn", T("{n} trang", { n: r.n }) + (r.password != null ? " 🔒" : "")), r.range, up, down, drop);
        return row;
      }));
      mixRow.hidden = revRow.hidden = rows.length !== 2;
      update();
    }
    // Plan line only (typing in a range box must not rebuild the rows).
    function update() {
      revRow.classList.toggle("off", !mix.checked);
      const r = pages();
      plan.className = "sj-plan" + (r.err ? " bad" : "");
      plan.textContent = r.err || T("→ {n} trang, tab PDF mới chưa lưu.", { n: r.list.length }) + (rows.some(x => x.password != null) ? " " + T("Bản gộp không đặt mật khẩu.") : "");
    }
    function pages() {
      const per = [];
      for (const [s, r] of rows.entries()) {
        const x = PdfRange.parse(r.range.value.trim() || "all", r.n);
        if (x.err) return { err: T("“{name}”: khoảng trang không hiểu được “{part}”", { name: r.name, part: x.err }), list: [] };
        per.push(x.pages.map(i => ({ s, i, r: 0 })));
      }
      return { list: rows.length === 2 && mix.checked ? PdfModel.alternate(per[0], rev.checked ? per[1].slice().reverse() : per[1]) : per.flat() };
    }
    for (const x of [list, mix, rev]) x.addEventListener("input", update);
    const ui = SplitJoin.dialog(T("Gộp PDF ({n} file)", { n: rows.length }), [list, mixRow, revRow, plan], T("Gộp"), async ui => {
      const r = pages();
      if (r.err || !r.list.length) return false;
      const off = PdfLayout.watch(ui);
      ui.progress(0, 1, T("Đang gộp…"));
      const bytes = await PdfBuild.build(rows.map(x => ({ blob: x.file, password: x.password })), r.list).finally(off);
      const name = PdfSplitPlan.base(rows[0].name) + "-merged.pdf";
      await PdfEdit.toTab(null, bytes, name);
      StatusBar.msg(T("Đã gộp {n} file thành “{name}” (chưa lưu).", { n: rows.length, name }), "good");
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    ui.dlg.addEventListener("close", () => rows.forEach(r => PdfEngine.close(r.pdf)));
    paint();
  }

  const fromNodes = async nodes => merge(await Promise.all(nodes.map(async n => ({ name: n.name, file: (await n.read()).file }))));
  // Explorer "Tách…": the file opens in a PDF tab first (the split works on what the tab shows).
  async function splitNode(node) {
    const { file, handle } = await node.read(), doc = await PdfTab.open(file, { name: node.name, handle });
    const t = await PdfView.ready(doc.id);
    if (t) split(t, { dir: ExplorerOps.writableNode(node) && node.parent?.handle ? node.parent : null });
    else StatusBar.msg(T("Mở được tab PDF rồi mới tách được (cần mật khẩu / quyền đọc?)."), "warn");
  }
  return { split, merge, fromNodes, splitNode, marks };
})();
