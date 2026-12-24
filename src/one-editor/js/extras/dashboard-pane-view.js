// Dashboard pane: source + freshness · shared filters · a card per chart (type, axes, group, measure) with its picture, its numbers as a table and the rows behind a mark. Pictures come from DashSvg (escaped), everything else is text nodes.
const PvDash = {
  create(p) {
    const { mk, button } = PowerUi, O = DashOp, D = DashData, X = DashExport, v = { el: mk("div", "pv-dash"), tools: [], last: null }, ROWS = 200;
    const top = mk("div", "tpl-opts"), srcL = mk("label"), src = mk("select"), saved = mk("select"), acts = mk("div", "sql-actions"), stale = mk("div", "dash-stale", null, { role: "status" }), filters = mk("div", "rcn-rows"), info = mk("div", "sql-info"), grid = mk("div", "dash-grid"), drill = mk("section", "dash-drill"), tip = mk("div", "dash-tip", null, { hidden: true });
    const again = button("", () => O.refresh(v.last.srcId)), addF = button("", () => change(o => o.filters.push({ col: v.last.table.cols[0], op: "eq", v: "" }))), addC = button("", () => change(o => o.charts.push({ ...D.guess(v.last.table).charts.find(c => c.type === "bar") }))), html = button("⇢ HTML", () => exportHtml()), link = button("", () => O.share(v.last.srcId)), keep = button("💾", () => store()), drop = button("🗑", () => remove());
    top.append(srcL); acts.append(again, addC, addF, html, saved, keep, drop, link);
    v.el.append(top, stale, acts, filters, info, drill, grid, tip);
    let cards = [], idx = [], width = 0;

    const change = f => { const o = structuredClone(v.last.o); f(o); v.last.o = D.clean({ ...o, set: true }); O.keep(v.last.srcId, v.last.o); draw(); };
    const cols = () => v.last.table.cols.map(c => [c, c]);
    const pick = (list, value, label, fn, none) => { const s = mk("select", "", null, { "aria-label": label, title: label }); if (none !== undefined) s.append(new Option(none, "")); s.append(...list.map(([k, t]) => new Option(t, k))); if (value && !list.some(([k]) => k === value)) s.append(new Option("⚠ " + value, value)); s.value = value; s.onchange = () => fn(s.value); return s; };
    const TYPE = () => ({ bar: T("Cột"), line: T("Đường"), pie: T("Tròn"), scatter: T("Phân tán"), table: T("Bảng tổng hợp") });
    const OP = () => ({ eq: "=", ne: "≠", has: T("chứa"), gt: ">", ge: "≥", lt: "<", le: "≤", empty: T("trống"), filled: T("không trống") });
    const ERR = r => ({ missing: T("Cột không còn trong bảng: {list} — chọn cột khác.", { list: (r.gone || []).join(", ") }), nox: T("Chọn cột cho trục X."), noy: T("Chọn cột giá trị."), norows: T("Không có dòng nào khớp bộ lọc."), negative: T("Có giá trị âm — biểu đồ tròn không vẽ được, xem bảng số liệu hoặc đổi sang cột."), zero: T("Tổng bằng 0 — không có gì để vẽ."), nonum: T("Không có cặp X, Y nào là số.") })[r.error];

    function filterRow(f, i) {
      const r = mk("div", "rcn-row"), set = (k, x) => change(o => { o.filters[i][k] = x; }), val = mk("input", "dash-val", null, { type: "text", value: f.v, spellcheck: false, "aria-label": T("Giá trị lọc") });
      val.onchange = () => set("v", val.value);
      r.append(pick(cols(), f.col, T("Cột lọc"), x => set("col", x)), pick(Object.entries(OP()), f.op, T("Phép lọc"), x => set("op", x)), ...(D.BARE.includes(f.op) ? [] : [val]), Object.assign(button("✕", () => change(o => o.filters.splice(i, 1)), T("Bỏ bộ lọc này")), { ariaLabel: T("Bỏ bộ lọc này") }));
      return r;
    }

    function card(c, i) {
      const el = mk("section", "dash-card"), head = mk("div", "dash-head"), name = mk("input", "dash-title", null, { type: "text", value: c.title, placeholder: X.title(c), maxLength: 100, "aria-label": T("Tiêu đề biểu đồ") }), set = (k, x) => change(o => { o.charts[i][k] = x; }), row = mk("div", "dash-opts"), body = mk("div", "dash-body");
      name.onchange = () => set("title", name.value.trim());
      const move = (d, text, label) => Object.assign(button(text, () => change(o => { const [x] = o.charts.splice(i, 1); o.charts.splice(i + d, 0, x); }), label), { ariaLabel: label, disabled: i + d < 0 || i + d >= v.last.o.charts.length });
      head.append(name, move(-1, "↑", T("Lên trước")), move(1, "↓", T("Xuống sau")), Object.assign(button("✕", () => change(o => o.charts.splice(i, 1)), T("Bỏ biểu đồ này")), { ariaLabel: T("Bỏ biểu đồ này") }));
      const lab = (t, e) => { const l = mk("label", "rcn-f"); l.append(mk("span", "", t), e); return l; };
      row.append(pick(Object.entries(TYPE()), c.type, T("Loại biểu đồ"), x => set("type", x)), lab("X", pick(cols(), c.x, T("Trục X"), x => set("x", x))));
      if (c.type !== "scatter") row.append(pick(D.AGG.map(a => [a, a.toUpperCase()]), c.agg, T("Phép gộp"), x => set("agg", x)));
      row.append(lab("Y", pick(cols(), c.y, T("Giá trị"), x => set("y", x), c.type === "scatter" ? "—" : T("(số dòng)"))));
      if (c.type !== "pie") row.append(lab(T("Nhóm"), pick(cols(), c.g, T("Nhóm theo"), x => set("g", x), "—")));
      if (["bar", "table", "pie"].includes(c.type)) row.append(lab(T("Sắp"), pick([["value", T("lớn trước")], ["label", T("theo tên")], ["source", T("như nguồn")]], c.sort, T("Sắp xếp"), x => set("sort", x))));
      el.append(head, row, body);
      paint(body, c, i);
      return el;
    }

    function paint(body, c, i) {
      const r = D.chart(v.last.table, idx, c), n = I18n.num, kids = [];
      cards[i] = { c, r };
      if (r.error) kids.push(mk("div", "dash-err", ERR(r)));
      if (r.points) {
        if (!r.error && c.type !== "table") kids.push(picture(r, c, i));
        const facts = [c.type === "scatter" ? T("{n} điểm", { n: n(r.rows) }) : T("Toàn bộ {n} dòng: {agg} = {v}", { n: n(r.rows), agg: c.agg.toUpperCase(), v: r.total == null ? "—" : X.num(r.total) }), ...r.notes.map(X.note)];
        kids.push(mk("div", "dash-note", facts.join(" · ")));
        if (r.points.length || r.dots?.length) {
          const d = mk("details", "tc-more", null, { open: c.type === "table" || !!r.error }), box = mk("div", "dg-scroll");
          d.append(mk("summary", "", T("Bảng số liệu")), box);
          const fill = () => { if (d.open && !box.firstChild) box.append(numbers(r, c)); };
          d.ontoggle = fill; fill();
          kids.push(d);
        }
      }
      body.replaceChildren(...kids);
    }
    function numbers(r, c) {
      const [head, ...rows] = D.rowsTable(r, c, X.label), tb = mk("table", "rx-tab"), h = mk("tr");
      h.append(...head.map(x => mk("th", "", x))); tb.append(h);
      PowerUi.appendSliced(tb, rows, (row, k) => {
        const tr = mk("tr");
        row.forEach((x, j) => {
          const td = mk("td", typeof x === "number" ? "sql-num" : x == null ? "rx-none" : "");
          if (c.type !== "scatter" && j && x != null) { const b = button(X.num(x), () => open(r, c, r.points[k], j - 1), T("Xem các dòng tạo thành số này")); b.className = "dash-num"; td.append(b); } else td.textContent = x == null ? "—" : typeof x === "number" ? X.num(x) : x;
          tr.append(td);
        });
        return tr;
      });
      return tb;
    }

    // One tab stop per picture: arrows walk the marks, Enter opens the rows.
    function picture(r, c) {
      const box = mk("div", "dash-pic", null, { tabIndex: 0, role: "group", "aria-label": X.title(c) + " — " + T("phím ← → đi từng điểm, Enter xem dòng nguồn") }), w = Math.max(260, (cardWidth() || 560) - 26), d = X.draw(r, c, w, DashSvg.VARS), svg = new DOMParser().parseFromString(d.svg, "image/svg+xml").documentElement;
      svg.querySelectorAll("title").forEach(t => t.remove());
      box.append(document.importNode(svg, true));
      let on = -1;
      const at = k => { box.querySelector(".on")?.classList.remove("on"); on = k; if (k < 0) { tip.hidden = true; return; } const m = d.marks[k], e = box.querySelector("[data-m='" + k + "']"), b = box.firstChild.getBoundingClientRect(), z = v.el.getBoundingClientRect(), s = b.width / (box.firstChild.viewBox.baseVal.width || 1); e?.classList.add("on"); tip.textContent = m.tip; tip.hidden = false; tip.style.left = Math.max(4, Math.min(z.width - tip.offsetWidth - 16, b.left - z.left + m.x * s + 10)) + "px"; tip.style.top = b.top - z.top + v.el.scrollTop + m.y * s - tip.offsetHeight - 8 + "px"; };
      const near = e => { const hit = e.target.closest?.("[data-m]"); if (hit) return +hit.dataset.m; const b = box.firstChild.getBoundingClientRect(), s = b.width / box.firstChild.viewBox.baseVal.width, x = (e.clientX - b.left) / s, y = (e.clientY - b.top) / s; let best = -1, far = 24 * 24; if (r.type === "line" || r.type === "scatter") d.marks.forEach((m, k) => { const q = (m.x - x) ** 2 + (m.y - y) ** 2; if (q < far) { far = q; best = k; } }); return best; };
      box.onpointermove = e => { const k = near(e); if (k !== on) at(k); };
      box.onpointerleave = box.onblur = () => at(-1);
      box.onclick = e => { const k = near(e); if (k >= 0) { at(k); return open(r, c, d.marks[k].p, d.marks[k].s); } };
      box.onkeydown = e => {
        const n = d.marks.length, go = { ArrowRight: on + 1, ArrowDown: on + 1, ArrowLeft: on < 0 ? n - 1 : on - 1, ArrowUp: on < 0 ? n - 1 : on - 1, Home: 0, End: n - 1 }[e.key];
        if (go !== undefined) { e.preventDefault(); at((go + n) % n); } else if (e.key === "Enter" && on >= 0) { e.preventDefault(); open(r, c, d.marks[on].p, d.marks[on].s); } else if (e.key === "Escape") at(-1);
      };
      return box;
    }

    function open(r, c, pt, s) {
      const t = v.last.table, list = r.type === "scatter" ? [pt.row] : D.rowsOf(t, idx, c, r, pt, r.series[s].k), n = I18n.num, head = mk("div", "trc-head"), tb = mk("table", "rx-tab"), h = mk("tr"), box = mk("div", "dg-scroll");
      const what = r.type === "scatter" ? X.title(c) : X.label(pt.k) + (r.series.length > 1 ? " · " + X.label(r.series[s].k) : "");
      head.append(mk("h3", "", what), mk("span", "lp-muted", T("{n} dòng nguồn", { n: n(list.length) }) + (list.length > ROWS ? " · " + T("hiện {n} dòng đầu", { n: n(ROWS) }) : "")), button(T("⧉ Mở thành tab"), () => Views.open(Docs.create({ kind: "temp", name: "dashboard-rows.csv", lang: "CSV", text: SqlTabsPure.toCsv(t.cols, list.map(i => t.rows[i])) }), Views.other(Views.where(p.doc)), true)), Object.assign(button("✕", () => drill.replaceChildren(), T("Đóng")), { ariaLabel: T("Đóng") }));
      h.append(mk("th", "", "#"), ...t.cols.map(x => mk("th", "", x)));
      tb.append(h, ...list.slice(0, ROWS).map(i => { const tr = mk("tr"); tr.append(mk("td", "sql-num", n(i + 1)), ...t.rows[i].map(x => mk("td", x == null ? "rx-none" : "", x == null ? "∅" : String(x).slice(0, 200)))); return tr; }));
      box.append(tb);
      tip.hidden = true;
      drill.replaceChildren(head, box);
      drill.scrollIntoView({ block: "nearest" });
    }

    const svgOf = i => X.draw(cards[i].r, cards[i].c, 900, DashSvg.LIGHT).svg, file = (c, e) => X.title(c).replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "_").slice(0, 80) + "." + e;
    function exportHtml() {
      const ok = cards.filter(x => x.r.points && (!x.r.error)), live = v.last.o.filters.filter(f => D.isLive(v.last.table, f)).length, used = [...new Set(ok.flatMap(x => [x.c.x, x.c.y, x.c.g].filter(Boolean)))];
      if (!ok.length) { StatusBar.msg(T("Chưa có biểu đồ nào vẽ được."), "warn"); return; }
      const info = T("{n} dòng sau lọc", { n: I18n.num(idx.length) }) + (live ? " · " + T("{n} bộ lọc", { n: live }) : "");
      Views.open(Docs.create({ kind: "temp", name: "dashboard.html", lang: "HTML", text: X.page(ok, info) }), Views.other(Views.where(p.doc)), true);
      StatusBar.msg(T("Đã mở trang để xem trước — file mang theo số liệu của {k} biểu đồ, từ các cột: {list}. Bấm 💾 Lưu để xuất.", { k: ok.length, list: used.join(", ") }) + (ok.some(x => x.c.type === "scatter") ? " " + T("Biểu đồ phân tán mang giá trị gốc của từng điểm.") : ""), "warn");
    }

    async function fillSaved(value = saved.value) {
      let l = [];
      try { l = await O.saved.all(); } catch { /* blocked storage: no saved configs */ }
      saved.replaceChildren(new Option(T("Cấu hình đã lưu…"), ""), ...l.map(x => new Option(x.name, x.name)));
      saved.value = l.some(x => x.name === value) ? value : "";
    }
    saved.onchange = async () => { if (!saved.value || !v.last?.table) return; try { const cfg = await O.saved.get(saved.value); if (cfg) change(o => Object.assign(o, cfg)); } catch (e) { StatusBar.msg(e.message, "bad"); } };
    async function store() {
      const name = (prompt(T("Tên cấu hình (lưu tên cột, tiêu đề và giá trị bộ lọc — không lưu dòng dữ liệu):"), saved.value) || "").trim().slice(0, 80);
      if (!name) return;
      await O.saved.store(name, O.config(v.last.o));
      await fillSaved(name);
      StatusBar.msg(T("✔ Đã lưu cấu hình “{name}”.", { name }), "good");
    }
    async function remove() {
      const name = saved.value;
      if (!name || !confirm(T("Xoá cấu hình “{name}”?", { name }))) return;
      await O.saved.drop(name);
      await fillSaved("");
    }

    function check() {
      if (!v.last) return;
      const s = O.state(v.last);
      stale.hidden = !s;
      stale.textContent = { "": "", gone: T("Tab nguồn đã đóng — biểu đồ đang dùng dữ liệu cũ, chọn nguồn khác ở trên."), changed: T("Dữ liệu nguồn đã đổi — bấm ↻ Làm mới."), sql: T("Câu SQL hoặc bảng nó đọc đã đổi — chạy lại SQL rồi bấm 📊 Dashboard ở đó.") }[s];
      again.classList.toggle("main", s === "changed"); again.disabled = s === "gone";
    }
    const cardWidth = () => { const w = grid.clientWidth || 584; return w > 1000 ? (w - 36) / 2 : w - 24; };
    function draw() {
      const d = v.last, keepAt = v.el.scrollTop, all = [...v.el.querySelectorAll("select, input, button, .dash-pic")], focus = all.indexOf(document.activeElement);
      drill.replaceChildren(); tip.hidden = true; cards = [];
      [addF, addC, html, keep, drop, link].forEach(b => { b.disabled = !d.table; });
      addC.disabled ||= d.o.charts.length >= D.MAX.charts; addF.disabled ||= d.o.filters.length >= D.MAX.filters;
      if (!d.table) { filters.replaceChildren(); grid.replaceChildren(); info.textContent = T("Cần tab CSV / TSV / JSON-mảng hoặc xlsx để dựng dashboard."); return; }
      const f = D.filter(d.table, d.o.filters);
      idx = f.idx;
      filters.replaceChildren(...d.o.filters.map(filterRow));
      info.textContent = T("{name} · bản {hash} lúc {time}", { name: d.label, hash: String(d.hash).split(":")[0], time: new Date(d.time).toLocaleTimeString(I18n.lang === "vi" ? "vi-VN" : "en-GB") }) + " · " + T("{n} / {all} dòng sau lọc", { n: I18n.num(idx.length), all: I18n.num(d.table.rows.length) }) + (f.gone.length ? " · ⚠ " + T("bộ lọc bị bỏ vì không còn cột: {list}", { list: f.gone.join(", ") }) : "");
      width = grid.clientWidth;
      grid.replaceChildren(...d.o.charts.map(card));
      d.o.charts.forEach((c, i) => { if (c.type === "table" || cards[i].r.error) return; const foot = mk("div", "dash-foot"); foot.append(button("⬇ SVG", () => Dom.download(svgOf(i), file(c, "svg"), "image/svg+xml")), button("⬇ PNG", async () => Dom.download(await X.png(svgOf(i)), file(c, "png"), "image/png"))); grid.children[i].append(foot); });
      v.el.scrollTop = keepAt;
      if (focus >= 0) v.el.querySelectorAll("select, input, button, .dash-pic")[focus]?.focus({ preventScroll: true });
      check();
    }
    function render() {
      const d = v.last;
      p.type.textContent = "Dashboard";
      src.replaceChildren(new Option(d.name, d.srcId), ...d.tabs.filter(t => t.id !== d.srcId).map(t => new Option(t.name, t.id)));
      src.value = d.srcId;
      draw();
    }
    // The list of tabs may have grown since the last run.
    src.onpointerdown = src.onfocus = () => { const d = v.last, have = new Set([...src.options].map(o => +o.value || o.value)); for (const t of SqlOp.dataTabs(null)) if (!have.has(t.id) && !have.has(String(t.id))) src.append(new Option(t.name, t.id)); void d; };
    src.onchange = () => { const id = SqlOp.dataTabs(null).find(t => String(t.id) === src.value)?.id ?? v.last.tabs.find(t => String(t.id) === src.value)?.id; if (id !== undefined) O.retarget(v.last.o, id); };
    v.labels = () => {
      srcL.replaceChildren(T("Nguồn") + " ", src);
      again.textContent = T("↻ Làm mới"); again.title = T("Đọc lại tab nguồn"); addF.textContent = T("+ Bộ lọc"); addC.textContent = T("+ Biểu đồ"); link.textContent = T("🔗 Link");
      html.title = T("Mở trang HTML độc lập để xem trước: chỉ có số liệu trên biểu đồ, không có cột khác");
      keep.title = T("Lưu cấu hình (không lưu dữ liệu)"); drop.title = T("Xoá cấu hình đang chọn"); keep.ariaLabel = keep.title; drop.ariaLabel = drop.title; saved.setAttribute("aria-label", T("Cấu hình đã lưu…"));
      fillSaved();
      if (v.last) render();
    };
    const fit = () => { if (v.last?.table && grid.clientWidth && Math.abs(grid.clientWidth - width) > 20) draw(); }, later = Dom.debounce(fit, 200), size = new ResizeObserver(() => width ? later() : fit());
    size.observe(grid);
    const clock = setInterval(() => { if (v.el.isConnected) check(); }, 1000);
    v.destroy = () => { size.disconnect(); clearInterval(clock); };
    v.show = d => { v.last = { ...d }; render(); return true; };
    return v;
  },
};
