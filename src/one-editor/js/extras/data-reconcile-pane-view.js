// Reconciliation pane: right table, 1:1 / grouped, number + date format per side, key pairs, compared columns (kind, rule, tolerance, unit, status map), saved configs · chips (= filter) with groups and rows · totals per status · groups that open to their source rows. Text nodes only.
const PvRecon = {
  create(p) {
    const { mk, button } = PowerUi, O = ReconOp, v = { el: mk("div", "pv-tc pv-rcn"), tools: [], last: null }, id = () => v.last.srcId, OPEN = 200;
    const right = mk("select", "tc-right"), mode = mk("select"), saved = mk("select"), fmt = { L: [mk("select"), mk("select")], R: [mk("select"), mk("select")] };
    const top = mk("div", "tpl-opts"), rightL = mk("label"), modeL = mk("label"), sideL = { L: mk("label"), R: mk("label") }, setup = mk("details", "tc-more rcn-setup", null, { open: true }), setupHead = mk("summary"), keys = mk("div", "rcn-rows"), cols = mk("div", "rcn-rows"), keyT = mk("div", "tc-lab"), colT = mk("div", "tc-lab");
    const go = button("", () => send()), stop = button("", () => O.stop()), sum = button("", () => O.save(id(), "summary")), det = button("", () => O.save(id(), "detail")), xls = button("", () => O.workbook(id(), names.st)), auto = button("", () => O.set(id(), { right: v.last.o.right })), link = button("", () => O.share(id())), keep = button("💾", () => store()), drop = button("🗑", () => remove());
    const acts = mk("div", "sql-actions"), chips = mk("div", "tc-chips"), info = mk("div", "sql-info"), totals = mk("details", "tc-more"), fixes = mk("details", "tc-more"), grid = mk("div", "sql-grid tc-grid");
    go.className = "main";
    acts.append(go, stop, sum, det, xls, auto, saved, keep, drop, link);
    top.append(rightL, modeL, sideL.L, sideL.R);
    setup.append(setupHead, keyT, keys, colT, cols);
    v.el.append(top, setup, acts, chips, info, totals, fixes, grid);
    let names = {}, ready = false;
    const busy = (b, pct) => { stop.disabled = !b; go.disabled = b; [sum, det, xls].forEach(x => { x.disabled = b || !v.last?.stats; }); if (b && pct) info.textContent = T("Đang đối soát… {n}%", { n: Math.round(pct * 100) }); };
    v.destroy = O.onBusy(busy);

    const KIND = () => ({ text: T("Chữ / mã"), status: T("Trạng thái"), number: T("Số"), money: T("Tiền"), date: T("Ngày"), datetime: T("Ngày giờ") });
    const AGG = () => ({ same: T("cùng giá trị"), sum: "SUM", count: "COUNT" });
    const STAT = () => ({ all: T("Tất cả"), check: T("Cần kiểm tra"), diff: T("Lệch"), left: T("Chỉ trái"), right: T("Chỉ phải"), within: T("Trong ngưỡng"), match: T("Khớp") });
    const pick = (list, value, label, cls = "") => { const s = mk("select", cls, null, { "aria-label": label }); s.append(...list.map(([k, t]) => new Option(t, k))); if (!list.some(([k]) => String(k) === String(value)) && value) s.append(new Option("⚠ " + value, value)); s.value = value; s.onchange = send; return s; };
    const colList = s => (v.last.cols?.[s] || []).map(c => [c, c]);

    // Options as the pane shows them now.
    function read() {
      const val = (row, k) => row.querySelector("[data-k=" + k + "]"), g = row => k => val(row, k)?.value;
      return { ...v.last.o, set: true, right: right.value, mode: mode.value, L: { num: fmt.L[0].value, date: fmt.L[1].value }, R: { num: fmt.R[0].value, date: fmt.R[1].value },
        keys: [...keys.querySelectorAll(".rcn-row")].map(r => { const x = g(r); return { l: x("l"), r: x("r"), kind: x("kind"), ci: !!val(r, "ci")?.checked }; }),
        cols: [...cols.querySelectorAll(".rcn-row")].map((r, i) => { const x = g(r); return { ...v.last.o.cols[i], l: x("l"), r: x("r"), kind: x("kind"), agg: x("agg") ?? v.last.o.cols[i]?.agg, tol: x("tol") ?? "0", ul: x("ul") ?? 0, ur: x("ur") ?? 0, ci: !!val(r, "ci")?.checked, map: x("map") ?? "" }; }) };
    }
    function send() {
      if (!v.last) return;
      const bad = [...cols.querySelectorAll("[data-k=tol]")].find(i => { const b = Recon.tolOf(i.value) === null; i.setAttribute("aria-invalid", b); return b; });
      if (bad) { bad.focus(); StatusBar.msg(T("Sai số phải là số ≥ 0, ví dụ 0 hoặc 0.5."), "warn"); return; }
      return O.set(id(), read());
    }
    const change = f => { const o = read(); f(o); O.set(id(), o); };
    const tag = (e, k) => { e.dataset.k = k; return e; };
    const lab = (text, e) => { const l = mk("label", "rcn-f"); l.append(mk("span", "", text), e); return l; };
    const check = (on, text) => { const l = mk("label", "chk"), c = tag(mk("input", "", null, { type: "checkbox", checked: on }), "ci"); c.onchange = send; l.append(c, text); return l; };
    const input = (k, value, attrs) => { const i = tag(mk("input", "rcn-" + k, null, { type: "text", spellcheck: false, value, ...attrs }), k); i.onchange = send; return i; };

    function rowOf(x, i, list) {
      const d = v.last.o, isCol = list === "cols", r = mk("div", "rcn-row"), kinds = Object.entries(names.kind).filter(([k]) => isCol || ["text", "number", "date"].includes(k)), units = [[0, "×1"], [3, "×1.000"], [6, "×1.000.000"], [9, "×10⁹"]];
      r.append(tag(pick(colList("L"), x.l, T("Cột trái")), "l"), mk("span", "rcn-eq", "↔"), tag(pick(colList("R"), x.r, T("Cột phải")), "r"), tag(pick(kinds, x.kind, T("Kiểu so")), "kind"));
      if (isCol && d.mode === "group") r.append(lab(T("Gom"), tag(pick(Object.entries(names.agg).filter(([k]) => k !== "sum" || Recon.isNum(x)), x.agg === "sum" && !Recon.isNum(x) ? "same" : x.agg, T("Cách gom")), "agg")));
      if (isCol && (Recon.isNum(x) || x.kind === "date" || x.kind === "datetime")) r.append(lab(x.kind === "date" ? T("Sai số (ngày)") : x.kind === "datetime" ? T("Sai số (giây)") : T("Sai số"), input("tol", x.tol, { inputMode: "decimal", size: 6 })));
      if (isCol && Recon.isNum(x)) r.append(lab(T("Đơn vị trái"), tag(pick(units, x.ul, T("Đơn vị trái")), "ul")), lab(T("Đơn vị phải"), tag(pick(units, x.ur, T("Đơn vị phải")), "ur")));
      if (isCol && x.kind === "status") r.append(lab(T("Quy đổi"), input("map", x.map, { placeholder: "Done = FILLED; OK = FILLED" })));
      if (x.kind === "text") r.append(check(x.ci, T("Bỏ qua hoa / thường")));
      r.append(Object.assign(button("✕", () => change(o => o[list].splice(i, 1)), T("Bỏ dòng này")), { ariaLabel: T("Bỏ cột {name}", { name: x.l }) }));
      return r;
    }
    function add(list) {
      if (list === "cols" && v.last.o.cols.length >= Recon.MAX_COLS) { StatusBar.msg(T("Tối đa {n} cột so sánh.", { n: Recon.MAX_COLS }), "warn"); return; }
      change(o => {
        const { L, R } = v.last.cols, used = [...o.keys, ...o.cols].map(x => x.l), l = L.find(c => !used.includes(c)) || L[0], same = R.find(c => c.toLowerCase() === l.toLowerCase()) || R[0];
        o[list].push({ l, r: same, kind: "text", agg: "same", tol: "0" });
      });
    }

    async function fillSaved(value = saved.value) {
      let l = [];
      try { l = await O.all(); } catch { /* blocked storage: no saved configs */ }
      saved.replaceChildren(new Option(T("Cấu hình đã lưu…"), ""), ...l.map(x => new Option(x.name, x.name)));
      saved.value = l.some(x => x.name === value) ? value : "";
    }
    saved.onchange = () => { if (saved.value && v.last) O.apply(saved.value, id())?.catch(e => StatusBar.msg(e.message, "bad")); };
    async function store() {
      const name = (prompt(T("Tên cấu hình (chỉ lưu cột và quy tắc, không lưu dữ liệu):"), saved.value) || "").trim().slice(0, 80);
      if (!name) return;
      await O.store(name, id());
      await fillSaved(name);
      StatusBar.msg(T("✔ Đã lưu cấu hình “{name}”.", { name }), "good");
    }
    async function remove() {
      const name = saved.value;
      if (!name || !confirm(T("Xoá cấu hình “{name}”?", { name }))) return;
      await O.drop(name);
      await fillSaved("");
    }

    async function filter(show) { const pg = await O.page(id(), show); v.last.page = pg; v.last.o = { ...v.last.o, show: pg.show }; paint(); }
    function paint() {
      const d = v.last, s = d.stats, n = I18n.num, why = O.WHY();
      const count = o => Object.values(o).reduce((a, b) => a + b, 0), all = { groups: count(s.groups), L: count(s.L), R: count(s.R) };
      chips.replaceChildren(...["all", "check", "diff", "left", "right", "within", "match"].map(k => { const x = k === "all" ? all : { groups: s.groups[k], L: s.L[k], R: s.R[k] }, b = button(names.st[k] + " " + n(x.groups), () => filter(k)); b.append(mk("small", "", " " + T("{l} | {r} dòng", { l: n(x.L), r: n(x.R) }))); b.className = "tc-chip rcn-" + k + (d.o.show === k ? " on" : ""); b.setAttribute("aria-pressed", d.o.show === k); return b; }));
      const pg = d.page, tb = mk("table", "rx-tab sql-tab tc-tab"), head = mk("tr"), label = c => c.l === c.r ? c.l : c.l + " / " + c.r;
      head.append(...[T("Kết quả"), T("Dòng T | P"), ...d.o.keys.map(label), ...d.o.cols.map(label)].map((c, i) => mk("th", i > 1 && i < 2 + d.o.keys.length ? "tc-key" : "", c)));
      tb.append(head);
      grid.replaceChildren(tb);
      const cut = x => { const t = x == null ? "" : String(x); return t.length > 200 ? t.slice(0, 200) + "…" : t; };
      PowerUi.appendSliced(tb, pg.rows, g => {
        const tr = mk("tr", "rcn-" + g.st), st = mk("td", "tc-st"), b = button("▸ " + names.st[g.st], () => toggle(g, tr, b));
        b.className = "rcn-open"; b.setAttribute("aria-expanded", "false"); b.title = T("Mở các dòng gốc của nhóm này");
        st.append(b);
        if (g.why) st.append(mk("small", "", why[g.why] || g.why));
        tr.append(st, mk("td", "sql-num", n(g.nl) + " | " + n(g.nr)), ...g.key.map(k => mk("td", "tc-key", k == null || k === "" ? "∅" : cut(k))));
        for (const c of g.cols) {
          const td = mk("td", c.f === 2 ? "tc-chg" : c.f === 1 ? "rcn-near" : c.f === 3 || c.ak === "bad" || c.bk === "bad" ? "rcn-bad" : ""), show = (t, k) => k === "none" ? "—" : k === "empty" ? "∅" : cut(t);
          if (c.f === 0) td.textContent = show(c.a, c.ak); else td.append(mk("span", "", show(c.a, c.ak)), mk("span", "rcn-eq", " | "), mk("span", "", show(c.b, c.bk)));
          if (c.diff || c.why) td.append(mk("small", "rcn-d", [c.diff && "Δ " + c.diff, c.why && why[c.why]].filter(Boolean).join(" · ")));
          tr.append(td);
        }
        return tr;
      }, grid);
      info.textContent = T("Trái: {l} · Phải: {r}", { l: d.left, r: d.right }) + " · " + T("{n} nhóm", { n: n(pg.total) }) + (pg.total > pg.rows.length ? " · " + T("hiện {n} nhóm đầu — ⬇ để lấy đủ", { n: n(pg.rows.length) }) : "") + (d.big ? " · " + T("chạy trong Worker") : "") + " · " + (all.L === s.rowsL && all.R === s.rowsR ? T("✔ đủ {l} + {r} dòng, mỗi dòng ở đúng 1 nhóm", { l: n(s.rowsL), r: n(s.rowsR) }) : T("✖ tổng dòng không khớp nguồn"));
      paintTotals(d);
      fixes.hidden = !d.fixes.length;
      fixes.replaceChildren(mk("summary", "", T("Chuẩn hoá khi so ({n}) — file nguồn giữ nguyên", { n: d.fixes.length })), ...d.fixes.map(f => mk("div", "dg-badrow", (f.side === "L" ? T("trái") : T("phải")) + " · " + O.fixText(f))));
    }
    function paintTotals(d) {
      const tb = mk("table", "rx-tab"), hd = mk("tr");
      hd.append(...[T("Cột"), T("Phía"), ...["all", ...Recon.ST].map(k => names.st[k])].map(x => mk("th", "", x)));
      tb.append(hd);
      for (const t of d.totals) for (const S of ["L", "R"]) {
        const tr = mk("tr");
        tr.append(mk("td", "", t.name), mk("td", "", S === "L" ? T("trái") : T("phải")), ...["all", ...Recon.ST].map(k => { const b = t[S][k], td = mk("td", "sql-num", b ? b.sum || "—" : "—"); if (b && (b.bad || b.empty)) td.append(mk("small", "rcn-d", T("{bad} không đọc được, {empty} rỗng", { bad: b.bad, empty: b.empty }))); return td; }));
        tb.append(tr);
      }
      const box = mk("div", "dg-scroll");
      box.append(tb);
      totals.hidden = !d.totals.length;
      totals.replaceChildren(mk("summary", "", T("Tổng tiền / số theo kết quả")), box);
    }

    async function toggle(g, tr, b) {
      const open = tr.nextSibling?.classList.contains("rcn-rowsof");
      b.setAttribute("aria-expanded", !open);
      b.textContent = (open ? "▸ " : "▾ ") + names.st[g.st];
      if (open) { tr.nextSibling.remove(); return; }
      const list = await O.rows(id(), g.i, OPEN + 1), box = mk("tr", "rcn-rowsof"), td = mk("td", "", null, { colSpan: 2 + v.last.o.keys.length + v.last.o.cols.length }), tb = mk("table", "rx-tab"), hd = mk("tr");
      if (!tr.isConnected) return;
      hd.append(...[T("Dòng dữ liệu"), ...[...v.last.o.keys, ...v.last.o.cols].map(c => c.l === c.r ? c.l : c.l + " / " + c.r)].map(x => mk("th", "", x)));
      tb.append(hd, ...list.slice(0, OPEN).map(r => {
        const row = mk("tr");
        row.append(mk("td", "", (r.side === "L" ? T("trái") : T("phải")) + " #" + I18n.num(r.row)), ...[...r.key, ...r.cols].map(([raw, s, k]) => { const c = mk("td", k === "bad" ? "rcn-bad" : "", k === "empty" ? "∅" : String(raw)); if (k === "bad") c.append(mk("small", "rcn-d", T("không đọc được"))); else if (k === "ok" && s !== String(raw)) c.append(mk("small", "rcn-d", "→ " + s)); return c; }));
        return row;
      }));
      td.append(tb);
      if (list.length > OPEN) td.append(mk("small", "rcn-d", T("Chỉ hiện {n} dòng đầu — ⬇ Chi tiết để lấy đủ.", { n: OPEN })));
      box.append(td);
      tr.after(box);
    }

    function render() {
      const d = v.last, o = d.o, focus = setup.contains(document.activeElement) ? [...setup.querySelectorAll("select, input, button")].indexOf(document.activeElement) : -1;
      p.type.textContent = T("Đối soát 2 bảng");
      names = { kind: KIND(), agg: AGG(), st: STAT() };
      right.replaceChildren(...d.tabs.map(n => new Option(n, n)));
      right.value = o.right || d.tabs[0] || "";
      mode.value = o.mode;
      for (const s of ["L", "R"]) { fmt[s][0].value = o[s].num; fmt[s][1].value = o[s].date; }
      setup.hidden = !d.cols;
      if (d.cols) {
        keyT.textContent = T("Khoá ghép");
        colT.textContent = T("Cột so sánh");
        keys.replaceChildren(...o.keys.map((x, i) => rowOf(x, i, "keys")), button(T("+ Khoá"), () => add("keys")));
        cols.replaceChildren(...o.cols.map((x, i) => rowOf(x, i, "cols")), button(T("+ Cột so sánh"), () => add("cols")));
        setupHead.textContent = T("Cấu hình: {k} khoá, {c} cột so sánh", { k: o.keys.length, c: o.cols.length });
        if (focus >= 0) [...setup.querySelectorAll("select, input, button")][focus]?.focus();
      }
      busy(false);
      if (d.stats) paint();
      else {
        [chips, grid, totals, fixes].forEach(e => e.replaceChildren());
        totals.hidden = fixes.hidden = true;
        info.textContent = d.none ? d.gone ? T("Không thấy tab “{name}” — mở lại hoặc chọn bảng phải khác.", { name: d.gone }) : T("Mở thêm 1 tab bảng (CSV / TSV / JSON-mảng / xlsx) để so với tab này.") : d.missing?.length ? T("Cột có dấu ⚠ không còn trong bảng — chọn cột khác hoặc bấm “↺ Đoán lại”.") : T("Chưa có khoá ghép — thêm ít nhất 1 cặp cột khoá.");
      }
    }
    v.labels = () => {
      const num = () => [new Option("1,234.5", "."), new Option("1.234,5", ",")], day = () => [new Option(T("ngày/tháng/năm"), "dmy"), new Option(T("tháng/ngày/năm"), "mdy")];
      for (const s of ["L", "R"]) { fmt[s][0].replaceChildren(...num()); fmt[s][1].replaceChildren(...day()); fmt[s].forEach((e, i) => { e.onchange = send; e.setAttribute("aria-label", (i ? T("Dạng ngày") : T("Dạng số")) + " — " + (s === "L" ? T("trái") : T("phải"))); }); sideL[s].replaceChildren((s === "L" ? T("Số / ngày bên trái") : T("Số / ngày bên phải")) + " ", ...fmt[s]); }
      mode.replaceChildren(new Option(T("1:1 — khoá phải duy nhất"), "one"), new Option(T("Gom nhóm 1:N, N:N theo khoá"), "group"));
      right.onchange = mode.onchange = send;
      rightL.replaceChildren(T("Bảng phải") + " ", right);
      modeL.replaceChildren(T("Cách ghép") + " ", mode);
      go.textContent = T("▶ Đối soát"); stop.textContent = T("■ Dừng"); sum.textContent = T("⬇ Tổng hợp"); det.textContent = T("⬇ Chi tiết"); auto.textContent = T("↺ Đoán lại"); link.textContent = T("🔗 Link");
      xls.textContent = "⬇ XLSX"; xls.title = T("File Excel: tổng hợp, khớp, lệch, chỉ một bên, cần kiểm tra — mỗi loại 1 sheet");
      sum.title = T("CSV mỗi nhóm 1 dòng, theo bộ lọc đang chọn"); det.title = T("CSV mỗi dòng gốc 1 dòng, có giá trị gốc và giá trị chuẩn hoá, theo bộ lọc đang chọn"); auto.title = T("Bỏ cấu hình hiện tại, đoán lại khoá và kiểu cột từ dữ liệu");
      keep.title = T("Lưu cấu hình (không lưu dữ liệu)"); drop.title = T("Xoá cấu hình đang chọn"); keep.ariaLabel = keep.title; drop.ariaLabel = drop.title; saved.setAttribute("aria-label", T("Cấu hình đã lưu…"));
      fillSaved();
      if (v.last) render();
    };
    v.show = d => { v.last = { ...d }; if (!ready) { ready = true; setup.open = !d.stats; fillSaved(); } render(); return true; };
    return v;
  },
};
