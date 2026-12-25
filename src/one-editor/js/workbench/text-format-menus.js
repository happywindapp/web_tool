// Dropdown popovers for the contextual text formatting bar: headings, color swatches, table ops & 6×6 grid, code blocks, image/file upload, more utilities, export & read aloud.
const TextFormatMenus = (() => {
  const mk = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
  const below = (btn, nodes) => { const r = btn.getBoundingClientRect(); TabMenu.show(nodes, r.left, r.bottom + 2); };
  // Mounted on body (not inside TabMenu) so window blur from the OS color dialog never detaches it before onchange fires.
  let customPicker = null, customCb = null;
  function pickCustomColor(curHex, onPick) {
    if (!customPicker) {
      customPicker = Object.assign(document.createElement("input"), { type: "color", hidden: true });
      customPicker.addEventListener("change", () => { if (customCb) customCb(customPicker.value); });
      document.body.append(customPicker);
    }
    customPicker.value = /^#[0-9a-f]{6}$/i.test(curHex) ? curHex : "#0e7490";
    customCb = onPick;
    customPicker.click();
  }

  function heading(g, btn, applyEdit) {
    below(btn, [
      ...[1, 2, 3, 4, 5, 6].map(n => TabMenu.entry(`H${n} · ${"#".repeat(n)} ` + T("Tiêu đề cấp {n}", { n }), "", () => applyEdit(g, (d, f, t) => TextFmt.setHeading(d, f, t, n)))),
      mk("hr", "menu-sep"),
      TabMenu.entry(T("Đoạn văn thường (bỏ #)"), "", () => applyEdit(g, (d, f, t) => TextFmt.setHeading(d, f, t, 0))),
    ]);
  }

  function color(g, btn, kind, curHex, onPick, applyEdit) {
    const isBg = kind === "bg", palette = isBg ? TextFmt.COLORS_BG : TextFmt.COLORS_TEXT;
    const grid = mk("div", "tfb-swatches");
    const apply = hex => {
      if (hex) onPick(hex);
      TabMenu.close();
      applyEdit(g, (d, f, t) => TextFmt.applyColor(d, f, t, kind, hex, T(isBg ? "văn bản nổi bật" : "văn bản màu")));
    };
    for (const [hex, name] of palette) {
      const sw = mk("button", "tfb-sw");
      sw.type = "button"; sw.style.background = hex; sw.title = `${T(name)} (${hex})`;
      sw.onclick = () => apply(hex);
      grid.append(sw);
    }
    below(btn, [
      mk("div", "menu-head", T(isBg ? "Màu nền chữ (highlight)" : "Màu chữ")),
      grid, mk("hr", "menu-sep"),
      TabMenu.entry(T("🎨 Chọn màu tuỳ ý…"), "", () => pickCustomColor(curHex, apply)),
      TabMenu.entry(T(isBg ? "✕ Bỏ màu nền" : "✕ Bỏ màu chữ"), "", () => apply("")),
    ]);
  }

  function table(g, btn, applyEdit) {
    const wrap = mk("div", "tfb-tgrid-wrap"), lbl = mk("div", "tfb-tlbl", T("Chọn kích thước bảng: 3 × 3")), grid = mk("div", "tfb-tgrid");
    const cells = [];
    const paint = (r, c) => {
      lbl.textContent = T("Chèn bảng {r} hàng × {c} cột", { r, c });
      cells.forEach(x => x.el.classList.toggle("on", x.r <= r && x.c <= c));
    };
    const insertTbl = (r, c) => {
      TabMenu.close();
      applyEdit(g, (d, f, t) => {
        const pre = f > 0 && d[f - 1] !== "\n" ? "\n\n" : "", ins = pre + TextFmt.insertTable(r, c) + "\n";
        return { from: f, to: t, insert: ins, selFrom: f + pre.length, selTo: f + ins.length };
      });
    };
    for (let r = 1; r <= 6; r++) for (let c = 1; c <= 6; c++) {
      const b = mk("button", "tfb-tc");
      b.type = "button"; b.title = `${r} × ${c}`;
      b.onmouseenter = b.onfocus = () => paint(r, c);
      b.onclick = () => insertTbl(r, c);
      cells.push({ el: b, r, c }); grid.append(b);
    }
    paint(2, 3);
    wrap.append(lbl, grid);
    below(btn, [
      ...TextExtraMenus.tableSection(g, applyEdit),
      wrap, mk("hr", "menu-sep"),
      TabMenu.entry(T("Bảng tuỳ chỉnh (số hàng × cột)…"), "", () => {
        const raw = prompt(T("Nhập số hàng × số cột (ví dụ 4x3):"), "3x3");
        const m = /^\s*(\d+)\s*[x×, ]\s*(\d+)\s*$/i.exec(raw || "");
        if (m) insertTbl(+m[1], +m[2]);
      }),
      TabMenu.entry(T("Căn thẳng mọi bảng Markdown"), "", () => { Views.focus(g.i); PowerTools.use(() => MdActions.align()); }),
      TabMenu.entry(T("Đổi vùng chọn TSV / CSV → bảng"), "", () => { Views.focus(g.i); PowerTools.use(() => MdActions.toTable()); }),
    ]);
  }

  function codeBlock(g, btn, applyEdit) {
    below(btn, [
      mk("div", "menu-head", T("Chèn khối code (\u0060\u0060\u0060)")),
      ...TextFmt.CODE_LANGS.map(l => TabMenu.entry(l || T("Không chỉ định ngôn ngữ"), "", () => applyEdit(g, (d, f, t) => TextFmt.insertCodeBlock(d, f, t, l)))),
    ]);
  }

  function image(g, btn) {
    below(btn, [
      TabMenu.entry(T("🖼 Chọn ảnh từ máy (nhúng vào tài liệu)…"), "", () => { Views.focus(g.i); TextUpload.pickImage(g.view); }),
      TabMenu.entry(T("🔗 Chèn ảnh từ đường dẫn URL…"), "", () => { Views.focus(g.i); TextUpload.insertImageUrl(g.view); }),
    ]);
  }

  function file(g, btn) {
    below(btn, [
      TabMenu.entry(T("📄 Chèn nội dung file text vào con trỏ…"), "", () => { Views.focus(g.i); TextUpload.pickFile(g.view, false); }),
      TabMenu.entry(T("💻 Chèn file thành khối code (\u0060\u0060\u0060)…"), "", () => { Views.focus(g.i); TextUpload.pickFile(g.view, true); }),
      mk("hr", "menu-sep"),
      TabMenu.entry(T("📂 Mở file thành tab mới…"), "", () => Actions.openFiles()),
    ]);
  }

  function more(g, btn, applyEdit) {
    const doc = Docs.get(g.active), r = btn.getBoundingClientRect();
    const openAlign = () => TabMenu.show([
      mk("div", "menu-head", T("Căn chỉnh đoạn văn")),
      TabMenu.entry(T("⫷ Căn trái (mặc định)"), "", () => applyEdit(g, (d, f, t) => TextAdv.alignBlock(d, f, t, "left", T("Đoạn văn bản")))),
      TabMenu.entry(T("⫶ Căn giữa (<div align=\"center\">)"), "", () => applyEdit(g, (d, f, t) => TextAdv.alignBlock(d, f, t, "center", T("Đoạn căn giữa")))),
      TabMenu.entry(T("⫸ Căn phải (<div align=\"right\">)"), "", () => applyEdit(g, (d, f, t) => TextAdv.alignBlock(d, f, t, "right", T("Đoạn căn phải")))),
    ], r.left, r.bottom + 2);
    const openCallouts = () => TabMenu.show([
      mk("div", "menu-head", T("Hộp ghi chú (Callout)")),
      ...TextFmt.CALLOUTS.map(c => TabMenu.entry(`> [!${c}]`, "", () => applyEdit(g, (d, f, t) => TextFmt.insertCallout(d, f, t, c, T("Nội dung ghi chú"))))),
    ], r.left, r.bottom + 2);

    below(btn, [
      TabMenu.entry(T("— Đường kẻ ngang (---)"), "", () => applyEdit(g, TextFmt.insertHr)),
      TabMenu.entry(T("✓ Đánh dấu / bỏ chọn việc làm ([ ] ⇄ [x])"), "", () => applyEdit(g, (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "taskToggle"))),
      TabMenu.entry(T("📑 Chèn / cập nhật Mục lục (TOC)"), "", () => { Views.focus(g.i); PowerTools.use(() => MdActions.toc()); }),
      TabMenu.entry(T("¹ Chèn chú thích cuối trang (Footnote [^1])"), "", () => applyEdit(g, (d, f, t) => TextAdv.insertFootnote(d, f, t, T("Nội dung chú thích")))),
      TabMenu.entry(T("💬 Bọc / gỡ chú thích ẩn (<!-- -->)"), "", () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "<!-- ", " -->", T("ghi chú ẩn")))),
      TabMenu.entry(T("▸ Chèn khối gập / mở (<details>)"), "", () => applyEdit(g, (d, f, t) => TextAdv.insertToggle(d, f, t, T("Bấm để mở rộng"), T("Nội dung chi tiết")))),
      TabMenu.entry(T("📅 Chèn ngày giờ hiện tại"), "", () => applyEdit(g, (d, f, t) => { const s = TextFmt.formatDateTime(new Date(), true); return { from: f, to: t, insert: s, selFrom: f + s.length, selTo: f + s.length }; })),
      mk("hr", "menu-sep"),
      TabMenu.entry(T("≡ Căn đoạn văn (Trái · Giữa · Phải) ▸"), "", openAlign),
      TabMenu.entry(T("💡 Hộp ghi chú (Callout) ▸"), "", openCallouts),
      TabMenu.entry(T("🧹 Dọn & xử lý văn bản (PDF, sort, dedupe…) ▸"), "", () => TextExtraMenus.cleanup(g, r.left, r.bottom + 2, applyEdit)),
      mk("hr", "menu-sep"),
      TabMenu.entry(T("📊 Thống kê tài liệu chi tiết…"), "", () => TextExtraMenus.showStats(g)),
      TabMenu.entry(T("🌐 Dịch tab ở view kia"), "", () => { Views.focus(g.i); OutputLink.run(doc, "translate"); }),
      TabMenu.entry(T("🔤 Kiểm chính tả English (tab này)"), "", () => Writing.toggleSpell(doc)),
      TabMenu.entry(T("⌨ Typewriter scrolling (dòng gõ ở giữa)"), "", () => Writing.setTypewriter(!Writing.typewriter())),
    ]);
  }

  function exportDoc(g, btn) {
    const doc = Docs.get(g.active);
    below(btn, [
      TabMenu.entry(T("🌐 Xuất HTML độc lập (.html)"), "", () => TextExport.downloadHtml(doc)),
      TabMenu.entry(T("📘 Xuất tài liệu Word (.docx)…"), "", () => PowerTools.use(() => DocxExport.open(doc))),
      TabMenu.entry(T("📝 Xuất Markdown (.md)"), "", () => TextExport.downloadMd(doc)),
      TabMenu.entry(T("📄 Xuất văn bản thuần (.txt — bỏ định dạng)"), "", () => TextExport.downloadPlain(doc)),
      TabMenu.entry(T("⬇ Tải xuống file gốc (giữ đuôi & bảng mã)"), "", () => { Views.focus(g.i); ExportActions.download(false); }),
      mk("hr", "menu-sep"),
      TabMenu.entry(T("📋 Chép HTML đã định dạng (dán Word / Email)"), "", () => TextExport.copyRichMarkdown(doc)),
      TabMenu.entry(T("🖨 In / Lưu PDF (bản đã render)"), "", () => TextExport.printRendered(doc)),
    ]);
  }

  function speech(g, btn, speakDoc) {
    const curRate = String(Prefs.get("tr.rate", 1));
    below(btn, [
      TabMenu.entry(T("🔊 Đọc to cả file"), "", () => speakDoc(g, false)),
      TabMenu.entry(T("🗣 Đọc to vùng chọn"), "", () => speakDoc(g, true)),
      TabMenu.entry(T("■ Dừng đọc to"), "", () => Speech.stop()),
      mk("hr", "menu-sep"),
      mk("div", "menu-head", T("Tốc độ đọc")),
      ...["0.75", "1", "1.25", "1.5"].map(r => TabMenu.entry((r === curRate ? "✓ " : "") + r + "×", "", () => { Prefs.set("tr.rate", +r); StatusBar.msg(T("Tốc độ đọc to: {r}×", { r })); })),
    ]);
  }

  return { heading, color, table, codeBlock, image, file, more, exportDoc, speech };
})();
