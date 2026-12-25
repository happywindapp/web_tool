// Table compare pane: right table · key / compared / fill columns · trim, ignore case, tolerance · summary chips (= filter) · grid with changed cells marked (first 1000 rows) · ⬇ CSV · ⧉ tab · ⇢ Match & Fill · 🔗 link. Text nodes only.
const PvTableCmp = {
  create(p) {
    const { mk, button } = PowerUi, CELL = 200, KIND = { same: "khớp", diff: "khác nhau", left: "chỉ trái", right: "chỉ phải" };
    const v = { el: mk("div", "pv-tc"), tools: [], last: null };
    const right = mk("select", "tc-right"), tol = mk("input", "tc-tol", null, { type: "number", min: "0", step: "any", inputMode: "decimal" });
    const check = () => mk("input", "", null, { type: "checkbox" }), trim = check(), ci = check();
    const keys = mk("div", "tc-cols"), cmp = mk("div", "tc-cols"), fillCols = mk("div", "tc-cols");
    const cmpBox = mk("details", "tc-more"), fillBox = mk("details", "tc-more"), cmpHead = mk("summary"), fillHead = mk("summary");
    cmpBox.append(cmpHead, cmp);
    fillBox.append(fillHead, fillCols);
    const lab = (cls, ...x) => { const l = mk("label", cls); l.append(...x); return l; };
    const rightL = lab("sql-f"), keysL = mk("div", "tc-row"), trimL = lab("chk"), ciL = lab("chk"), tolL = lab("sql-f tc-tolf");
    const opts = mk("div", "tc-opts");
    opts.append(rightL, keysL, trimL, ciL, tolL);
    const runB = button("", () => send()), csvB = button("", () => save()), xlsxB = button("", () => xlsx()), tabB = button("", () => asTab()), fillB = button("", () => fill()), linkB = button("", () => v.last && TableCmpOp.share(v.last.srcId));
    runB.className = "main";
    const actions = mk("div", "sql-actions");
    actions.append(runB, csvB, xlsxB, tabB, fillB, linkB);
    const chips = mk("div", "tc-chips"), info = mk("div", "sql-info"), grid = mk("div", "sql-grid tc-grid");
    v.el.append(opts, cmpBox, fillBox, actions, chips, info, grid);
    const picked = box => [...box.querySelectorAll("input:checked")].map(c => c.value);

    // Every control re-runs the compare with what the pane shows now.
    function read() {
      const d = v.last, all = [...cmp.querySelectorAll("input")];
      return { ...d.o, right: right.value, keys: picked(keys), cols: all.length && all.every(c => c.checked) ? [] : picked(cmp), fill: picked(fillCols), trim: trim.checked, ci: ci.checked, tol: +tol.value || 0 };
    }
    const send = () => { if (v.last) TableCmpOp.set(v.last.srcId, read()); };
    [right, trim, ci].forEach(x => { x.onchange = send; });
    tol.onchange = send;

    function boxes(box, names, on, hint) {
      box.replaceChildren(...names.map(n => { const c = check(); c.value = n; c.checked = on(n); c.onchange = send; return lab("chk", c, n); }));
      if (!names.length) box.append(mk("span", "rp-none", T(hint)));
    }
    const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

    async function save() {
      try { Dom.download(await TableCmpOp.csvOf(v.last.srcId, v.last.o.show), "table-compare-" + v.last.o.show + ".csv", "text/csv"); } catch (e) { StatusBar.msg(T("Không xuất được: {msg}", { msg: e.message }), "bad"); }
    }
    function xlsx() {
      const { srcId, o: { show } } = v.last;
      return XlsxOut.save("table-compare-" + show, async () => [{ name: show, lang: "TABLE", typed: false, text: await TableCmpOp.csvOf(srcId, show, true) }]);
    }
    async function asTab() {
      try { Views.open(Docs.create({ kind: "temp", name: "table-compare-" + v.last.o.show + ".csv", lang: "CSV", text: await TableCmpOp.csvOf(v.last.srcId, v.last.o.show) }), Views.other(Views.where(p.doc)), true); }
      catch (e) { StatusBar.msg(T("Không mở được thành tab: {msg}", { msg: e.message }), "bad"); }
    }
    async function fill() {
      try { const r = await TableCmpOp.fill(v.last.srcId, Views.other(Views.where(p.doc))); info.textContent = T("Match & Fill: {n} dòng, {filled} ô được điền, {miss} dòng không khớp.", { n: I18n.num(r.rows), filled: I18n.num(r.filled), miss: I18n.num(r.unmatchedN) }); }
      catch (e) { StatusBar.msg(T("Match & Fill lỗi: {msg}", { msg: e.message }), "bad"); }
    }
    async function filter(show) {
      try { const pg = await TableCmpOp.page(v.last.srcId, show); v.last.page = pg; v.last.o.show = pg.show; paintChips(); paintGrid(); } catch (e) { StatusBar.msg(e.message, "bad"); }
    }

    function paintChips() {
      const d = v.last, s = d.stats;
      if (!s) { chips.replaceChildren(); return; }
      const n = I18n.num, list = [["all", T("Tất cả {n}", { n: n(s.same + s.diff + s.left + s.right) })], ["diff", T("Khác {n}", { n: n(s.diff) })], ["same", T("Khớp {n}", { n: n(s.same) })],
        ["left", T("Chỉ trái {n}", { n: n(s.left) })], ["right", T("Chỉ phải {n}", { n: n(s.right) })], ["dup", T("Khoá trùng {l} / {r}", { l: n(s.dupL), r: n(s.dupR) })]];
      chips.replaceChildren(...list.map(([k, text]) => { const b = button(text, () => filter(k)); b.className = "tc-chip tc-" + k + (d.o.show === k ? " on" : ""); b.setAttribute("aria-pressed", d.o.show === k); return b; }));
    }

    function paintGrid() {
      const d = v.last, pg = d.page;
      const head = mk("tr");
      [T("Trạng thái"), ...d.keys, ...d.cmp].forEach((c, i) => head.append(mk("th", i && i <= d.keys.length ? "tc-key" : "", c)));
      const tb = mk("table", "rx-tab sql-tab tc-tab");
      tb.append(head);
      grid.replaceChildren(tb);
      const cut = x => { const s = x == null ? "" : String(x); return s.length > CELL ? s.slice(0, CELL) + "…" : s; };
      PowerUi.appendSliced(tb, pg.rows, r => {
        const tr = mk("tr", "tc-" + r.kind), st = mk("td", "tc-st", T(KIND[r.kind]) + (r.dup ? " · " + T("trùng khoá") : ""));
        st.title = T("dòng trái {l} · dòng phải {r}", { l: r.line[0] || "—", r: r.line[1] || "—" });
        tr.append(st, ...r.key.map(k => mk("td", "tc-key", cut(k))));
        r.vals.forEach(([a, b], i) => {
          if (r.diff.includes(i)) { const td = mk("td", "tc-chg"); td.append(mk("del", "", cut(a)), mk("ins", "", cut(b))); td.title = T("trái: {a}\nphải: {b}", { a: cut(a), b: cut(b) }); tr.append(td); }
          else { const x = r.kind === "right" ? b : a; tr.append(mk("td", typeof x === "number" || SqlTabsPure.NUM.test(String(x ?? "")) ? "sql-num" : "", cut(x))); }
        });
        return tr;
      }, grid);
      const total = pg.total;
      info.textContent = T("Trái: {l} · Phải: {r}", { l: d.left, r: d.right }) + " · " + T("{n} dòng", { n: I18n.num(total) }) + (total > pg.rows.length ? " · " + T("hiện {n} dòng đầu — ⬇ CSV để lấy đủ", { n: I18n.num(pg.rows.length) }) : "") + (d.big ? " · " + T("chạy trong Worker") : "");
      if (d.dups?.length) info.append(mk("div", "rp-none", T("Khoá trùng: {list}", { list: d.dups.slice(0, 8).map(x => x.key + " ×" + x.n + " (" + T(x.side === "L" ? "trái" : "phải") + ")").join(", ") + (d.dups.length > 8 ? "…" : "") })));
    }

    function render() {
      const d = v.last, o = d.o;
      p.type.textContent = T("So sánh bảng");
      right.replaceChildren(...d.tabs.map(n => mk("option", "", n, { value: n })));
      right.value = o.right;
      trim.checked = o.trim; ci.checked = o.ci; tol.value = String(o.tol || 0);
      const L = d.cols?.L || [], R = d.cols?.R || [], both = L.filter(c => R.some(r => same(r, c)));
      boxes(keys, both, n => (d.keys || o.keys).some(k => same(k, n)), "Hai bảng không có cột nào trùng tên.");
      const cmpNames = both.filter(n => !(d.keys || o.keys).some(k => same(k, n)));
      boxes(cmp, cmpNames, n => !o.cols.length || o.cols.some(k => same(k, n)), "Không còn cột chung nào ngoài khoá.");
      boxes(fillCols, R.filter(n => !(d.keys || o.keys).some(k => same(k, n))), n => o.fill.some(k => same(k, n)), "Bảng phải không có cột nào ngoài khoá.");
      cmpHead.textContent = T("Cột so sánh ({n}/{all})", { n: I18n.num(o.cols.length || cmpNames.length), all: I18n.num(cmpNames.length) });
      fillHead.textContent = T("Match & Fill: cột lấy từ bảng phải ({n})", { n: o.fill.length ? I18n.num(o.fill.length) : T("cột bảng trái chưa có") });
      [csvB, xlsxB, tabB].forEach(b => { b.disabled = !d.stats; });
      fillB.disabled = d.none || !!d.error;
      if (d.none) { chips.replaceChildren(); grid.replaceChildren(); info.textContent = T("Mở thêm 1 tab bảng (CSV / TSV / JSON-mảng / xlsx) để so với tab này."); return; }
      if (d.error || !d.page) { chips.replaceChildren(); grid.replaceChildren(); info.textContent = T("Chọn cột khoá (có ở cả 2 bảng) rồi bấm ▶ So sánh."); return; }
      paintChips();
      paintGrid();
    }

    v.labels = () => {
      rightL.replaceChildren(mk("span", "", T("Bảng phải")), right);
      keysL.replaceChildren(mk("span", "tc-lab", T("Khoá:")), keys);
      trimL.replaceChildren(trim, T("Bỏ khoảng trắng đầu / cuối"));
      ciL.replaceChildren(ci, T("Bỏ qua hoa / thường"));
      tolL.replaceChildren(mk("span", "", T("Sai số số học")), tol);
      runB.textContent = T("▶ So sánh"); runB.title = T("So 2 bảng theo khoá với các tuỳ chọn đang chọn");
      csvB.textContent = "⬇ CSV"; csvB.title = T("Tải các dòng của bộ lọc đang chọn (đủ, không giới hạn 1000)");
      xlsxB.textContent = "⬇ XLSX"; xlsxB.title = T("Tải các dòng của bộ lọc đang chọn thành file Excel");
      tabB.textContent = T("⧉ Mở thành tab"); tabB.title = T("Mở các dòng của bộ lọc đang chọn thành tab CSV");
      fillB.textContent = T("⇢ Match & Fill"); fillB.title = T("Điền cột từ bảng phải sang bảng trái theo khoá (như VLOOKUP, lấy dòng khớp đầu tiên) → tab CSV mới");
      linkB.textContent = T("🔗 Link"); linkB.title = T("Chép link chia sẻ: 2 bảng + tuỳ chọn so sánh");
      if (v.last) render();
    };
    v.show = d => {
      v.last = d;
      render();
      return true;
    };
    return v;
  },
};
