// Trace pane: sources + field names + signs · latency per service · chips (= filter) · error lines and traces (click ⇒ the trace) · one trace as a waterfall and as a table, every row leads to its source line · report. Text nodes only.
const PvTrace = {
  create(p) {
    const { mk, button } = PowerUi, O = TraceOp, v = { el: mk("div", "pv-lp pv-trc"), tools: [], last: null }, id = () => v.last.srcId;
    const setup = mk("details", "tc-more"), setupHead = mk("summary"), srcBox = mk("div", "lm-src"), fields = mk("div", "tpl-opts trc-fields"), acts = mk("div", "sql-actions"), info = mk("div", "dg-info"), lat = mk("details", "tc-more", null, { open: true }), chips = mk("div", "tc-chips"), bar = mk("div", "tpl-opts"), body = mk("div", "trc-body"), detail = mk("section", "trc-one"), list = mk("div", "trc-list");
    const input = {}, labels = {}, q = mk("input", "lp-q", null, { type: "text", spellcheck: false }), sort = mk("select"), sortL = mk("label"), rawL = mk("label", "chk"), raw = mk("input", "", null, { type: "checkbox" }), rawT = mk("span");
    for (const k of [...O.FIELDS, ...O.SIGNS]) { input[k] = mk("input", "trc-in", null, { type: "text", spellcheck: false, maxLength: 500 }); labels[k] = mk("label"); input[k].onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); send(); } }; fields.append(labels[k]); }
    const here = () => Views.other(Views.where(p.doc));
    const go = button("", () => send()), stop = button("", () => O.stop()), pats = button("", () => { const s = Docs.get(id()); if (s) return OutputLink.run(s, "log-patterns"); }), md = button("⇢ Markdown", () => O.report(v.last, "markdown", raw.checked, here())), html = button("⇢ HTML", () => O.report(v.last, "html", raw.checked, here())), link = button("", () => O.share(id())), reset = button("", () => O.set(id(), LogTrace.DEF));
    go.className = "main";
    rawL.append(raw, rawT);
    acts.append(go, stop, pats, md, html, rawL, link);
    setup.append(setupHead, srcBox, fields, reset);
    bar.append(q, sortL);
    body.append(detail, list);
    v.el.append(setup, acts, info, lat, chips, bar, body);
    stop.disabled = true;
    v.destroy = O.onBusy(b => { go.disabled = b; stop.disabled = !b; });
    let mode = "traces", token = 0;

    function send() {
      const sources = [...srcBox.querySelectorAll(".lm-srow")].filter(r => r.querySelector("input[type=checkbox]").checked).map(r => ({ n: r.dataset.name, fmt: r.dataset.fmt, off: r.querySelector(".lm-off").value.trim() }));
      return O.set(id(), { sources, ...Object.fromEntries(Object.entries(input).map(([k, i]) => [k, i.value.trim()])) });
    }
    function sources(d) {
      const on = new Map(d.sources.map((s, k) => [s.id, { ...s, k }]));
      srcBox.replaceChildren(...[...d.sources, ...d.all.filter(x => !on.has(x.id))].map(t => {
        const s = on.get(t.id), r = mk("div", "lm-srow"), c = mk("input", "", null, { type: "checkbox", checked: !!s, disabled: t.id === d.srcId }), off = mk("input", "lm-off", null, { type: "text", spellcheck: false, placeholder: "+0s", value: s?.off || "", title: T("Lệch giờ cộng vào nguồn này: +7h, -150ms, 2s") }), l = mk("label", "lm-name"), st = s && d.v.sum.sources[s.k];
        r.dataset.name = t.name; r.dataset.fmt = s?.fmt || "";
        off.setAttribute("aria-label", off.title + " — " + t.name);
        l.append(c, mk("span", "lm-tag lm-s" + (s ? s.k : "x"), s ? String.fromCharCode(65 + s.k) : "·"), mk("span", "", t.name));
        r.append(l, off, mk("span", "lm-stat" + (st && !st.hits ? " rx-bad" : ""), st ? T("{fmt} · {hits} / {n} dòng có giờ", { fmt: st.fmt || "—", hits: I18n.num(st.hits), n: I18n.num(st.lines) }) : ""));
        return r;
      }));
    }

    function jump(s, line) {
      const d = v.last, src = Docs.get(d.sources[s].id);
      if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
      Views.revealLine(src, line);
      PhoneLayout.show(Views.where(src.id) + 1);
      if (O.docOf(src) !== d.docs[s]) StatusBar.msg(T("Log đã đổi sau lần phân tích — số dòng có thể lệch, bấm ▶ Phân tích lại."), "warn");
    }
    const ms = TraceReport.ms, clock = t => t == null ? "—" : new Date(t).toISOString().slice(11, 23);
    const at = (s, line) => { const b = button(String.fromCharCode(65 + s) + ":" + line, () => jump(s, line), T("Mở dòng nguồn")); b.className = "trc-at lm-s" + s; return b; };
    const table = (head, rows, cls = "") => { const t = mk("table", "rx-tab " + cls), h = mk("tr"); h.append(...head.map(x => mk("th", "", x))); t.append(h, ...rows); const box = mk("div", "dg-scroll"); box.append(t); return box; };
    const tr = (cells, cls = "") => { const r = mk("tr", cls); r.append(...cells.map(c => { const td = mk("td", typeof c === "string" && /^[\d.,-]+( ms)?$/.test(c) ? "sql-num" : ""); td.append(c); return td; })); return r; };

    function latency(d) {
      const s = d.v.sum.stats, n = I18n.num, st = TraceReport.STATUS(), why = o => Object.entries(o).filter(([, x]) => x).map(([k, x]) => st[k] + " " + n(x)).join(" · ");
      lat.replaceChildren(mk("summary", "", T("Độ trễ (n = {n}, loại {k})", { n: n(s.all.n), k: n(s.all.excluded) })), table([T("Service"), "n", "P50", "P95", "P99", "max", T("Bị loại"), "Retry"], [{ ...s.all, service: T("Tất cả") }, ...s.rows].slice(0, 200).map(r => tr([r.service, n(r.n), ...(r.n ? [ms(r.p50), ms(r.p95), ms(r.p99), ms(r.max)] : [T("thiếu dữ liệu"), "—", "—", "—"]), n(r.excluded) + (r.excluded ? " — " + why(r.out) : ""), n(r.retry)]))));
    }

    const CHIP = () => ({ errors: T("Dòng ERROR"), all: "Trace", err: T("Có lỗi"), timeout: "Timeout", noresp: T("Thiếu response"), retry: "Retry", unclear: T("Không rõ / lệch giờ"), slow: "≥ P95" });
    function paintChips() {
      const d = v.last, f = d.v.sum.flags, l = CHIP();
      chips.replaceChildren(...Object.keys(l).map(k => { const on = k === "errors" ? mode === "errors" : mode === "traces" && d.o.filter === k, b = button(l[k] + " " + I18n.num(k === "errors" ? d.v.sum.errors : f[k]), () => { if (k === "errors") mode = "errors"; else { mode = "traces"; d.o = { ...d.o, filter: k }; O.keep(id(), { filter: k }); } return page(); }); b.className = "tc-chip trc-" + k + (on ? " on" : ""); b.setAttribute("aria-pressed", String(on)); return b; }));
      bar.hidden = mode === "errors";
    }
    let ran = {};
    async function page(from = 0) {
      const d = v.last, my = ++token, r = mode === "errors" ? await O.ask(d.owner, "errors", { from, n: O.PAGE }) : await O.ask(d.owner, "traces", { filter: d.o.filter, sort: d.o.sort, q: q.value, from, n: O.PAGE });
      if (my !== token || d !== v.last) return;
      paintChips();
      paintList(r, from);
    }
    function paintList(r, from) {
      const rows = mode === "errors" ? r.rows.map(errorRow) : r.rows.map(traceRow), next = from + r.rows.length;
      list.querySelector(".lp-more")?.remove();
      if (!from) list.replaceChildren();
      list.append(...rows);
      if (!next) list.append(mk("div", "rp-none", T("Không có mục nào khớp.")));
      if (next < r.total) { const b = button(T("Xem thêm (còn {n} dòng)", { n: I18n.num(r.total - next) }), () => page(next)); b.className = "lp-more"; list.append(b); }
    }
    function errorRow(e) {
      const r = mk("div", "trc-row trc-err"), t = button(e.trace || T("(không có ID)"), () => show(e.tr, e.g));
      t.className = "trc-id"; t.disabled = e.tr < 0;
      r.append(at(e.s, e.line), mk("span", "lp-at", clock(e.ts)), mk("span", "trc-svc", e.svc), t, mk("span", "lp-tpl", e.text));
      return r;
    }
    function traceRow(x) {
      const r = button("", () => show(x.i)), f = LogTrace.F, l = CHIP();
      r.className = "trc-row" + (x.flags & f.err ? " trc-err" : ""); r.dataset.i = x.i;
      r.append(mk("b", "trc-id", x.id), mk("span", "lp-muted", (x.kind === "trace" ? "" : x.kind + " · ") + T("{n} sự kiện · {c} lần gọi · {s} service", { n: I18n.num(x.events), c: I18n.num(x.calls), s: x.svcs })), mk("span", "lp-at", ms(x.d)), ...Object.keys(f).filter(k => x.flags & f[k]).map(k => mk("span", "trc-flag trc-f-" + k, k === "err" ? x.err + " ERROR" : l[k])));
      return r;
    }

    async function show(i, focus = -1) {
      const d = v.last, x = await O.ask(d.owner, "trace", { i });
      if (d !== v.last || !x) return;
      const n = I18n.num, st = TraceReport.STATUS(), head = mk("div", "trc-head"), close = button("✕", () => { detail.replaceChildren(); list.querySelector("[data-i='" + i + "']")?.focus(); }, T("Đóng trace"));
      close.ariaLabel = T("Đóng trace");
      head.append(mk("h3", "", x.id), mk("span", "lp-muted", T("{n} sự kiện · {e} ERROR · bắt đầu {t} · dài {d}", { n: n(x.events), e: n(x.err), t: TraceReport.stamp(x.t0), d: ms(x.d) })), close);
      const span = Math.max(1, x.t1 - x.t0), wf = mk("div", "trc-wf", null, { role: "list", "aria-label": "Waterfall" });
      for (const c of x.calls) {
        const line = c.a || c.b, b = button("", () => jump(line.s, line.line)), track = mk("span", "trc-track"), fill = mk("span", "trc-bar trc-s-" + c.st), t0 = c.t0 ?? c.t1, left = t0 == null ? 0 : (Math.min(t0, c.t1 ?? t0) - x.t0) / span * 100, wide = c.t1 == null ? 100 - left : Math.abs(c.t1 - (c.t0 ?? c.t1)) / span * 100;
        fill.style.left = Math.max(0, Math.min(99, left)) + "%"; fill.style.width = Math.max(0.6, Math.min(100 - left, wide)) + "%";
        track.append(fill);
        b.className = "trc-call"; b.setAttribute("role", "listitem");
        b.title = [c.svc, c.req, st[c.st], clock(c.t0) + " → " + clock(c.t1)].filter(Boolean).join(" · ");
        b.append(mk("span", "trc-svc", c.svc + (c.att > 1 ? " · " + T("lần {n}", { n: c.att }) : "")), track, mk("span", "lp-at", c.d == null ? st[c.st] + (TraceReport.GUESS.has(c.st) ? " (" + T("suy đoán") + ")" : "") : ms(c.d)));
        wf.append(b);
      }
      if (!x.calls.length) wf.append(mk("div", "rp-none", T("Trace này không có sự kiện bắt đầu / kết thúc — xem bảng sự kiện bên dưới.")));
      const kinds = k => [k & 1 && T("bắt đầu"), k & 2 && T("kết thúc"), k & 4 && "timeout", k & 8 && "retry"].filter(Boolean).join(", ") || "—";
      const evs = table([T("Dòng"), T("Thời điểm"), "Δ", T("Service"), T("Loại sự kiện"), T("Nội dung")], x.evs.map(e => {
        const t = mk("span", "trc-text", e.text + (e.more ? "  " + T("(+{n} dòng dưới)", { n: n(e.more) }) : ""));
        const cell = document.createDocumentFragment();
        cell.append(t);
        if (e.sql) { const b = button(T("SQL ⇢"), () => O.openSql(v.last, e.g, here()), T("Dựng câu SQL chạy được từ dòng này (chỉ là văn bản)")); b.className = "trc-sql"; cell.append(b); }
        return tr([at(e.s, e.line), clock(e.ts), e.ts == null || x.t0 == null ? "—" : "+" + n(Math.round(e.ts - x.t0)), e.svc, kinds(e.kind), cell], (e.lvl === 2 ? "trc-err" : "") + (e.g === focus ? " trc-focus" : ""));
      }), "trc-evs");
      detail.replaceChildren(head, wf, ...(x.callN > x.calls.length ? [mk("div", "rp-none", T("Hiện {n} / {all} lần gọi đầu.", { n: n(x.calls.length), all: n(x.callN) }))] : []), evs, ...(x.events > x.evs.length ? [mk("div", "rp-none", T("Hiện {n} / {all} sự kiện đầu.", { n: n(x.evs.length), all: n(x.events) }))] : []));
      detail.scrollIntoView({ block: "nearest" });
      detail.querySelector(".trc-focus")?.scrollIntoView({ block: "nearest" });
    }

    function render() {
      const d = v.last, s = d.v.sum, n = I18n.num;
      p.type.textContent = "Trace";
      sources(d);
      for (const [k, i] of Object.entries(input)) if (document.activeElement !== i) i.value = d.o[k];
      setupHead.textContent = T("Cấu hình: {n} nguồn, tên trường, dấu hiệu", { n: d.sources.length });
      sort.value = d.o.sort;
      const facts = [T("{n} sự kiện không có ID nên không thuộc trace nào.", { n: n(s.events - s.keyed) }) + (s.looseErr ? " " + T("Trong đó {n} dòng ERROR.", { n: n(s.looseErr) }) : "")];
      if (s.sql) facts.push(T("{n} sự kiện có SQL, {k} không có ID nên không gắn vào trace.", { n: n(s.sql), k: n(s.looseSql) }));
      info.replaceChildren(...facts.map(f => mk("div", "lp-muted", f)), ...(s.stats.skew < 0 ? [mk("div", "dg-warn", T("⚠ Có cặp thời gian âm (tới {ms}) — đồng hồ các nguồn lệch nhau, đặt lại offset.", { ms: ms(s.stats.skew) }))] : []));
      latency(d);
      detail.replaceChildren();
      paintChips();
      if (mode === "traces" && !q.value && d.o.filter === ran.filter && d.o.sort === ran.sort) paintList(d.v.traces, 0); else page().catch(e => StatusBar.msg(e.message, "bad"));
    }
    q.oninput = Dom.debounce(() => { if (v.last) page().catch(e => StatusBar.msg(e.message, "bad")); }, 250);
    sort.onchange = () => { v.last.o = { ...v.last.o, sort: sort.value }; O.keep(id(), { sort: sort.value }); page().catch(e => StatusBar.msg(e.message, "bad")); };
    v.labels = () => {
      const L = { trace: T("Trường trace"), request: T("Trường ID lần gọi"), order: T("Trường ID lệnh"), service: T("Trường service"), start: T("Bắt đầu (regex)"), end: T("Kết thúc (regex)"), timeout: "Timeout (regex)", retry: "Retry (regex)" };
      for (const k of Object.keys(L)) labels[k].replaceChildren(L[k] + " ", input[k]);
      go.textContent = T("▶ Phân tích"); stop.textContent = T("■ Dừng"); pats.textContent = T("Gom mẫu log"); pats.title = T("Xem các mẫu dòng log, tần suất và dòng gốc của tab nguồn"); link.textContent = T("🔗 Link"); reset.textContent = T("↺ Tên trường mặc định");
      md.title = html.title = T(DataMasking.on() ? "Mở báo cáo thành tab để xem trước: ID đổi thành bí danh, mặc định không kèm nội dung log" : "Mở báo cáo thành tab để xem trước"); rawT.textContent = T(DataMasking.on() ? "kèm dòng lỗi (đã che)" : "kèm dòng lỗi");
      q.placeholder = T("tìm ID…"); q.setAttribute("aria-label", q.placeholder);
      sortL.replaceChildren(T("Sắp theo") + " ", sort);
      sort.replaceChildren(new Option(T("có vấn đề trước"), "problem"), new Option(T("thời gian"), "time"), new Option(T("dài nhất"), "long"));
      if (v.last) render();
    };
    v.show = d => { v.last = d; ran = d.o; mode = "traces"; token++; render(); return true; };
    return v;
  },
};
