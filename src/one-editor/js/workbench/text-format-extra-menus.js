// Extra popovers for the formatting bar: Change Case, Special Characters, in-table Row/Col/Align/Sort/Transpose/CSV ops, Text Cleanup, Paragraph Align, Callouts & Word Count stats.
const TextExtraMenus = (() => {
  const mk = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
  const below = (btn, nodes) => { const r = btn.getBoundingClientRect(); TabMenu.show(nodes, r.left, r.bottom + 2); };

  function runTableOp(g, applyEdit, action, arg, warnMsg) {
    let ok = false;
    applyEdit(g, (d, f) => {
      const r = MdTableOps.edit(d, f, action, arg);
      if (r) ok = true;
      return r;
    });
    if (!ok && warnMsg) StatusBar.msg(T(warnMsg), "warn");
  }

  function tableSection(g, applyEdit) {
    const pos = g.view.state.selection.main.head, text = g.view.state.doc.toString();
    const loc = MdTableOps.locate(text, pos);
    if (!loc) return [];
    const strip = btns => {
      const row = mk("div", "tfb-tstrip");
      for (const [label, tip, fn] of btns) {
        const b = mk("button", "tfb-tsb", label);
        b.type = "button"; b.title = T(tip);
        b.onclick = () => { TabMenu.close(); fn(); };
        row.append(b);
      }
      return row;
    };
    const op = (a, arg, w) => () => runTableOp(g, applyEdit, a, arg, w);
    const copyTsv = async () => {
      const tsv = MdTableOps.toDelimited(g.view.state.doc.toString(), g.view.state.selection.main.head, "\t");
      if (!tsv) return;
      const ok = await Dom.copy(tsv);
      StatusBar.msg(ok ? T("✔ Đã chép bảng dạng TSV — dán thẳng vào Excel / Sheets.") : T("Không chép được — trình duyệt chặn clipboard."), ok ? "good" : "bad");
    };
    const exportCsv = () => {
      const csv = MdTableOps.toDelimited(g.view.state.doc.toString(), g.view.state.selection.main.head, ",");
      if (!csv) return;
      const doc = Docs.get(g.active), base = OutputOps.baseName(doc?.name || "table");
      Dom.download("\ufeff" + csv, base + "-table.csv", "text/csv;charset=utf-8");
      StatusBar.msg(T("✔ Đã xuất bảng ra “{name}”.", { name: base + "-table.csv" }), "good");
    };
    const rowNum = loc.rowIdx === 0 ? T("Tiêu đề") : loc.rowIdx < 0 ? T("Đường phân cách") : T("Hàng {r}", { r: loc.rowIdx });
    return [
      mk("div", "menu-head", T("Bảng tại con trỏ · {row} · Cột {c}/{n}", { row: rowNum, c: loc.colIdx + 1, n: loc.cols })),
      strip([
        ["+⬆", "Thêm hàng phía trên", op("addRowAbove")],
        ["+⬇", "Thêm hàng phía dưới", op("addRowBelow")],
        ["⧉", "Nhân đôi hàng hiện tại", op("dupRow")],
        ["⬆", "Dời hàng lên trên", op("moveRowUp", null, "Không thể dời hàng này lên nữa.")],
        ["⬇", "Dời hàng xuống dưới", op("moveRowDown", null, "Không thể dời hàng này xuống nữa.")],
        ["🗑H", "Xoá hàng hiện tại", op("delRow", null, "Không thể xoá dòng tiêu đề.")],
      ]),
      strip([
        ["+⬅", "Thêm cột bên trái", op("addColLeft")],
        ["+➡", "Thêm cột bên phải", op("addColRight")],
        ["⬅", "Dời cột sang trái", op("moveColLeft", null, "Cột đã ở ngoài cùng bên trái.")],
        ["➡", "Dời cột sang phải", op("moveColRight", null, "Cột đã ở ngoài cùng bên phải.")],
        ["🗑C", "Xoá cột hiện tại", op("delCol", null, "Bảng cần còn ít nhất 1 cột.")],
      ]),
      strip([
        ["⫷", "Căn trái cột hiện tại (:---)", op("alignCol", "left")],
        ["⫶", "Căn giữa cột hiện tại (:---:)", op("alignCol", "center")],
        ["⫸", "Căn phải cột hiện tại (---:)", op("alignCol", "right")],
        ["↑AZ", "Sắp xếp bảng tăng dần theo cột này", op("sortCol", "asc", "Cần ít nhất 2 hàng dữ liệu để sắp xếp.")],
        ["↓ZA", "Sắp xếp bảng giảm dần theo cột này", op("sortCol", "desc", "Cần ít nhất 2 hàng dữ liệu để sắp xếp.")],
        ["⇄", "Chuyển vị bảng (đổi hàng ⇄ cột)", op("transpose")],
      ]),
      TabMenu.entry(T("📋 Chép bảng dạng TSV (dán vào Excel)"), "", copyTsv),
      TabMenu.entry(T("⬇ Xuất bảng hiện tại ra CSV (.csv)"), "", exportCsv),
      TabMenu.entry(T("⬇ Xuất bảng hiện tại ra Excel (.xlsx)"), "", () => PowerTools.use(() => XlsxOut.markdownTable(Docs.get(g.active), text.slice(loc.start, loc.end)))),
      mk("hr", "menu-sep"),
    ];
  }

  function changeCase(g, btn, applyEdit) {
    const run = kind => () => applyEdit(g, (d, f, t) => {
      const all = f === t, a = all ? 0 : f, b = all ? d.length : t, out = TextAdv.changeCase(d.slice(a, b), kind);
      return { from: a, to: b, insert: out, selFrom: a, selTo: a + out.length };
    });
    below(btn, [
      mk("div", "menu-head", T("Đổi kiểu chữ (vùng chọn hoặc cả tab)")),
      TabMenu.entry(T("Sentence case — Viết hoa đầu câu"), "", run("sentence")),
      TabMenu.entry(T("lowercase — chữ thường"), "", run("lower")),
      TabMenu.entry(T("UPPERCASE — CHỮ HOA"), "", run("upper")),
      TabMenu.entry(T("Title Case — Viết Hoa Đầu Từ"), "", run("title")),
      TabMenu.entry(T("tOGGLE cASE — Đảo hoa / thường"), "", run("toggle")),
      mk("hr", "menu-sep"),
      TabMenu.entry("camelCase", "", run("camel")),
      TabMenu.entry("snake_case", "", run("snake")),
      TabMenu.entry("kebab-case", "", run("kebab")),
      TabMenu.entry(T("Slug — bỏ dấu tiếng Việt"), "", run("slug")),
    ]);
  }

  function symbols(g, btn, applyEdit) {
    const nodes = [];
    for (const grp of TextAdv.SYMBOLS) {
      nodes.push(mk("div", "menu-head", T(grp.group)));
      const grid = mk("div", "tfb-syms");
      for (const ch of grp.items) {
        const b = mk("button", "tfb-sym", ch);
        b.type = "button"; b.title = ch;
        b.onclick = () => {
          TabMenu.close();
          applyEdit(g, (d, f, t) => ({ from: f, to: t, insert: ch, selFrom: f + ch.length, selTo: f + ch.length }));
        };
        grid.append(b);
      }
      nodes.push(grid);
    }
    below(btn, nodes);
  }

  function cleanup(g, x, y, applyEdit) {
    const transform = (fn, msg) => () => {
      applyEdit(g, (d, f, t) => {
        const all = f === t, a = all ? 0 : f, b = all ? d.length : t, out = fn(d.slice(a, b));
        return { from: a, to: b, insert: out, selFrom: a, selTo: a + out.length };
      });
      if (msg) StatusBar.msg(T(msg), "good");
    };
    TabMenu.show([
      mk("div", "menu-head", T("Dọn & xử lý văn bản (vùng chọn / cả tab)")),
      TabMenu.entry(T("🔗 Nối dòng bị ngắt cứng (PDF → đoạn liền)"), "", transform(TextAdv.unwrapLines, "✔ Đã nối dòng bị ngắt cứng — Ctrl+Z để hoàn tác.")),
      TabMenu.entry(T("✨ Gộp khoảng trắng & dòng trống thừa"), "", transform(TextAdv.cleanSpaces, "✔ Đã dọn khoảng trắng và dòng trống thừa.")),
      TabMenu.entry(T("🔢 Đánh số lại danh sách (1. 2. 3.)"), "", transform(TextAdv.renumberList, "✔ Đã đánh số lại các danh sách.")),
      TabMenu.entry(T("“” Đổi dấu ngoặc đẹp & gạch ngang (— …)"), "", transform(TextAdv.smartPunctuation, "✔ Đã chuyển sang dấu ngoặc thông minh.")),
      mk("hr", "menu-sep"),
      TabMenu.entry(T("↑ Sắp xếp dòng A → Z"), "", transform(s => TextAdv.sortLines(s, "asc"))),
      TabMenu.entry(T("↓ Sắp xếp dòng Z → A"), "", transform(s => TextAdv.sortLines(s, "desc"))),
      TabMenu.entry(T("🔢 Sắp xếp dòng theo số tự nhiên"), "", transform(s => TextAdv.sortLines(s, "num"))),
      TabMenu.entry(T("✂ Bỏ các dòng trùng lặp (Dedupe)"), "", transform(TextAdv.dedupeLines, "✔ Đã bỏ các dòng trùng lặp.")),
      mk("hr", "menu-sep"),
      TabMenu.entry(T("→ Tăng thụt lề dòng"), "", () => applyEdit(g, (d, f, t) => TextFmt.indentLines(d, f, t, false))),
      TabMenu.entry(T("← Giảm thụt lề dòng"), "", () => applyEdit(g, (d, f, t) => TextFmt.indentLines(d, f, t, true))),
      TabMenu.entry(T("🧹 Xoá định dạng Markdown"), "", transform(TextFmt.clearFormat, "✔ Đã xoá định dạng Markdown.")),
    ], x, y);
  }

  function showStats(g) {
    const st = g.view.state, sel = st.selection.main;
    const selText = sel.empty ? "" : st.sliceDoc(sel.from, sel.to);
    const s = TextAdv.stats(st.doc.toString(), selText), n = I18n.num;
    const dlg = mk("dialog", "qp tfb-stats-dlg");
    dlg.setAttribute("aria-label", T("Thống kê tài liệu"));
    const rows = [
      [T("Số từ"), n(s.words)], [T("Ký tự (có khoảng trắng)"), n(s.chars)], [T("Ký tự (không khoảng trắng)"), n(s.charsNoSpace)],
      [T("Số dòng"), n(s.lines)], [T("Số đoạn văn"), n(s.paragraphs)], [T("Số câu (ước tính)"), n(s.sentences)],
      [T("Tiêu đề (#) / Bảng"), `${n(s.headings)} / ${n(s.tables)}`],
      [T("Thời gian đọc (~200 từ/phút)"), T("~{m} phút", { m: n(s.readMin) })],
      [T("Thời gian đọc to (~130 từ/phút)"), T("~{m} phút", { m: n(s.speakMin) })],
    ];
    if (selText) rows.unshift([T("Vùng đang chọn"), T("{w} từ · {c} ký tự", { w: n(s.selWords), c: n(s.selChars) })]);
    const head = mk("h3", "", T("📊 Thống kê tài liệu"));
    const tbl = mk("table", "tfb-stats-tbl");
    for (const [k, v] of rows) {
      const tr = mk("tr"), td1 = mk("td", "", k), td2 = mk("td", "num", v);
      tr.append(td1, td2); tbl.append(tr);
    }
    const close = mk("button", "main", T("Đóng"));
    close.type = "button"; close.onclick = () => dlg.close();
    const foot = mk("div", "pw-acts"); foot.append(close);
    dlg.append(head, tbl, foot);
    dlg.addEventListener("close", () => { dlg.remove(); g.view.focus(); });
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    dlg.showModal();
  }

  return { tableSection, runTableOp, changeCase, symbols, cleanup, showStats };
})();
