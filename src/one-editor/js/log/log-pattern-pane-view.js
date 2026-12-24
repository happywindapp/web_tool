// Log pattern pane: baseline + similarity · chips (level, change) · filter · sort · one row per pattern (count, %, sparkline, times); a row opens to the values behind each <*> and its source lines (click ⇒ that line). Text nodes only.
const PvLogPattern = {
  create(p) {
    const { mk, button } = PowerUi, STEP = 300, LINES = 100, NS = "http://www.w3.org/2000/svg";
    const v = { el: mk("div", "pv-lp"), tools: [], last: null }, view = { chip: "all", sort: "count", q: "", max: STEP };
    const id = () => v.last.srcId, O = LogPatternOp;
    const base = mk("select"), th = mk("select"), sort = mk("select"), q = mk("input", "lp-q", null, { type: "text", spellcheck: false });
    const baseL = mk("label", "sql-f"), thL = mk("label", "sql-f"), sortL = mk("label", "sql-f");
    const go = button("", () => v.last && O.set(id(), {})), stop = button("", () => O.stop());
    const tab = (ext, lang, make) => () => { const src = Docs.get(id()); Views.open(Docs.create({ kind: "temp", name: (src ? src.name.replace(/\.[^.]*$/, "") : "log") + "-patterns." + ext, lang, text: make(v.last.v, shown()) }), Views.other(Views.where(p.doc)), true); };
    const csvB = button("⇢ CSV", tab("csv", "CSV", O.csv)), mdB = button("⇢ Markdown", tab("md", "Markdown", O.markdown)), linkB = button("", () => O.share(id()));
    const opts = mk("div", "tpl-opts"), acts = mk("div", "sql-actions"), chips = mk("div", "tc-chips"), info = mk("div", "sql-info"), list = mk("div", "lp-list");
    go.className = "main";
    opts.append(baseL, thL, sortL, q);
    acts.append(go, stop, csvB, mdB, linkB);
    v.el.append(opts, acts, chips, info, list);
    v.dispose = O.onBusy(b => { go.disabled = b; stop.disabled = !b; });
    stop.disabled = true;
    base.onchange = () => O.set(id(), { base: base.value });
    th.onchange = () => O.set(id(), { th: +th.value });
    const repaint = () => { view.max = STEP; paint(); };
    sort.onchange = () => { view.sort = sort.value; repaint(); };
    q.oninput = Dom.debounce(() => { view.q = q.value; if (v.last) repaint(); }, 200);

    const cmp = () => v.last.v.srcs.length > 1, all = r => r.n[0] + (r.n[1] || 0);
    const CHIP = { all: () => true, error: r => r.lvl === 2, warn: r => r.lvl === 1, new: r => r.kind === "new", gone: r => r.kind === "gone", up: r => r.kind === "up", down: r => r.kind === "down" };
    const lastAt = r => Math.max(...r.last.map(x => isFinite(x) ? x : -Infinity)), firstAt = r => Math.min(...r.first.map(x => isFinite(x) ? x : Infinity)), RANK = { new: 0, up: 1, gone: 2, down: 3 };
    const SORT = { count: (a, b) => all(b) - all(a), last: (a, b) => lastAt(b) - lastAt(a) || 0, first: (a, b) => firstAt(b) - firstAt(a) || 0, level: (a, b) => b.lvl - a.lvl || all(b) - all(a), change: (a, b) => (RANK[a.kind] ?? 4) - (RANK[b.kind] ?? 4) || b.lvl - a.lvl || all(b) - all(a) };
    function shown() {
      const words = view.q.toLowerCase().split(/\s+/).filter(Boolean);
      return v.last.v.list.filter(r => CHIP[view.chip](r) && words.every(x => r.tpl.toLowerCase().includes(x))).sort((a, b) => (a.id < 0) - (b.id < 0) || SORT[view.sort](a, b));
    }

    function spark(bars, s) {
      const max = Math.max(...bars, 1), svg = document.createElementNS(NS, "svg"), title = document.createElementNS(NS, "title");
      svg.setAttribute("viewBox", "0 0 " + bars.length * 4 + " 16"); svg.setAttribute("class", "lp-spark");
      title.textContent = s.byTime ? T("Số lần theo thời gian, từ đầu tới cuối log") : T("Số lần theo vị trí trong file");
      svg.append(title);
      bars.forEach((n, i) => { if (!n) return; const h = Math.max(1.5, n / max * 16), x = document.createElementNS(NS, "rect"); for (const [k, val] of Object.entries({ x: i * 4, y: 16 - h, width: 3, height: h })) x.setAttribute(k, val); svg.append(x); });
      return svg;
    }

    function jump(k, line) {
      const d = v.last, src = Docs.get(d.sources[k].id);
      if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
      Views.revealLine(src, line);
      PhoneLayout.show(Views.where(src.id) + 1);
      if (O.docOf(src) !== d.docs[k]) StatusBar.msg(T("Log đã đổi sau lần gom — số dòng có thể lệch, bấm ▶ Gom lại."), "warn");
    }

    async function detail(r, box) {
      const d = v.last;
      box.replaceChildren(mk("div", "rp-none", T("Đang đọc…")));
      try {
        const [vals, ...pages] = await Promise.all([r.id < 0 ? [] : O.values(id(), r.id), ...d.sources.map((s, k) => r.n[k] ? O.rows(id(), { id: r.id, src: k, from: 0, n: LINES }) : null)]);
        if (d !== v.last) return;
        box.replaceChildren();
        vals.forEach((s, i) => { const row = mk("div", "lp-vals"); row.append(mk("b", "", "<*> " + (i + 1)), mk("span", "lp-muted", T("{n} giá trị", { n: (s.capped ? "≥ " : "") + I18n.num(s.distinct) })), ...s.top.map(([x, n]) => { const c = mk("span", "lp-val", x || "∅"); c.append(mk("i", "", " ×" + I18n.num(n))); return c; })); box.append(row); });
        pages.forEach((pg, k) => { if (!pg) return; if (d.sources.length > 1) box.append(mk("div", "lp-src", d.sources[k].name)); lines(box, r, k, pg, 0); });
      } catch (e) { if (d === v.last) box.replaceChildren(mk("div", "rp-none rx-bad", e.message)); }
    }
    function lines(box, r, k, pg, from) {
      const wrap = mk("div", "lp-lines"), d = v.last;
      for (const x of pg.rows) {
        const b = mk("button", "lp-line", null, { type: "button" });
        b.append(mk("span", "lp-no", String(x.line)), mk("span", "lm-t", x.text + (x.more ? "  " + T("(+{n} dòng dưới)", { n: I18n.num(x.more) }) : "")));
        b.onclick = () => jump(k, x.line);
        wrap.append(b);
      }
      box.append(wrap);
      const next = from + pg.rows.length;
      if (next < pg.total) { const more = button(T("Xem thêm (còn {n} dòng)", { n: I18n.num(pg.total - next) }), async () => { const pg2 = await O.rows(id(), { id: r.id, src: k, from: next, n: LINES }); if (d !== v.last) return; const part = document.createDocumentFragment(); lines(part, r, k, pg2, next); more.replaceWith(part); }); more.className = "lp-more"; box.append(more); }
    }

    function row(r) {
      const d = v.last, k = r.n[0] ? 0 : d.v.srcs.length - 1, s = d.v.srcs[k], n = I18n.num, wrap = mk("div", "lp-item"), head = mk("div", "lp-row" + (r.lvl === 2 ? " lp-err" : r.lvl === 1 ? " lp-warn" : ""), null, { role: "button", tabIndex: 0 });
      const pct = s.entries ? r.n[k] / s.entries * 100 : 0, box = mk("div", "lp-detail");
      head.setAttribute("aria-expanded", "false");
      box.hidden = true;
      const count = mk("span", "lp-n", n(r.n[0]) + (cmp() ? " / " + n(r.n[1]) : ""));
      if (cmp()) count.title = T("log này / log gốc");
      head.append(count, mk("span", "lp-pct", (pct < 0.1 && pct ? "<0.1" : pct.toFixed(1)) + "%"), spark(r.bars[k], s));
      if (r.lvl) head.append(mk("span", "lp-lvl", O.LVL[r.lvl]));
      if (cmp() && r.kind && r.kind !== "same") head.append(mk("span", "lp-kind lp-" + r.kind, T(O.KIND[r.kind]) + (r.ratio ? " ×" + (r.ratio < 0.1 ? "<0.1" : r.ratio.toFixed(1)) : "")));
      const a = O.when(r.first[k], s), b = O.when(r.last[k], s), at = mk("span", "lp-at", a ? a + (b !== a ? " → " + (b.slice(0, 10) === a.slice(0, 10) && b.length > 10 ? b.slice(11) : b) : "") : "");
      at.title = T("Lần đầu → lần cuối (log có múi giờ thì đổi sang UTC)");
      head.append(at, mk("span", "lp-tpl", r.id < 0 ? T("(khác: {n} mẫu ít gặp)", { n: n(d.v.other) }) : r.tpl));
      const toggle = () => { box.hidden = !box.hidden; head.setAttribute("aria-expanded", String(!box.hidden)); if (!box.hidden && !box.firstChild) detail(r, box); };
      head.onclick = () => { if (!String(getSelection()).trim()) toggle(); };
      head.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
      wrap.append(head, box);
      return wrap;
    }

    function paint() {
      const d = v.last, n = I18n.num, names = { all: T("Tất cả"), error: "ERROR", warn: "WARN", new: T("Mới"), gone: T("Mất"), up: T("Tăng"), down: T("Giảm") };
      chips.replaceChildren(...Object.keys(names).filter(k => cmp() || ["all", "error", "warn"].includes(k)).map(k => { const b = button(names[k] + " " + n(d.v.list.filter(CHIP[k]).length), () => { view.chip = k; repaint(); }); b.className = "tc-chip lp-c-" + k + (view.chip === k ? " on" : ""); b.setAttribute("aria-pressed", String(view.chip === k)); return b; }));
      const rows = shown(), more = rows.length - view.max;
      info.textContent = T("{n} mẫu · {m} dòng log", { n: n(rows.length), m: n(rows.reduce((a, r) => a + r.n[0], 0)) }) + (cmp() ? " · " + T("so với {name}, tỉ lệ đã tính theo cỡ mỗi log", { name: d.sources[1].name }) : "");
      list.replaceChildren(...rows.slice(0, view.max).map(row));
      if (!rows.length) list.append(mk("div", "rp-none", T("Không có mẫu nào khớp.")));
      if (more > 0) { const b = button(T("Hiện thêm mẫu (còn {n})", { n: n(more) }), () => { b.remove(); const from = view.max; view.max += STEP; list.append(...rows.slice(from, view.max).map(row)); if (rows.length > view.max) list.append(b); b.textContent = T("Hiện thêm mẫu (còn {n})", { n: n(rows.length - view.max) }); }); b.className = "lp-more"; list.append(b); }
    }

    function render() {
      const d = v.last, names = !d.o.base || d.tabs.includes(d.o.base) ? d.tabs : [d.o.base, ...d.tabs];
      base.replaceChildren(new Option(T("(không so)"), ""), ...names.map(x => new Option(x, x)));
      base.value = d.o.base;
      th.value = String(d.o.th);
      if (!cmp() && !["all", "error", "warn"].includes(view.chip)) view.chip = "all";
      if (!cmp() && view.sort === "change") view.sort = "count";
      sort.querySelector("[value=change]").disabled = !cmp();
      sort.value = view.sort;
      paint();
    }

    v.labels = () => {
      p.type.textContent = T("Gom mẫu log");
      baseL.replaceChildren(T("So với log gốc") + " ", base); base.title = T("Log lúc bình thường (hôm qua, trước khi deploy…) — mẫu chỉ có ở log này được đánh dấu Mới");
      thL.replaceChildren(T("Độ giống") + " ", th); th.title = T("Thấp: gộp nhiều, ít mẫu · cao: tách kỹ, nhiều mẫu");
      th.replaceChildren(...[3, 4, 5, 6, 7, 8, 9].map(x => new Option((x / 10).toFixed(1), String(x / 10))));
      sortL.replaceChildren(T("Sắp theo") + " ", sort);
      sort.replaceChildren(...[["count", T("số lần")], ["last", T("gặp gần nhất")], ["first", T("xuất hiện muộn nhất")], ["level", T("mức độ")], ["change", T("thay đổi")]].map(([k, l]) => new Option(l, k)));
      q.placeholder = T("lọc mẫu…"); q.setAttribute("aria-label", T("lọc mẫu…"));
      go.textContent = T("▶ Gom lại"); stop.textContent = T("■ Dừng"); stop.title = T("Dừng gom mẫu (huỷ Worker)"); linkB.textContent = T("🔗 Link");
      csvB.title = mdB.title = T("Mở các mẫu đang hiện (theo chip + ô lọc) thành tab");
      if (v.last) render();
    };
    v.show = d => {
      if (d.v.srcs.length > 1 && !(v.last && v.last.o.base === d.o.base)) view.sort = "change";
      view.max = STEP;
      v.last = d;
      render();
      return true;
    };
    return v;
  },
};
