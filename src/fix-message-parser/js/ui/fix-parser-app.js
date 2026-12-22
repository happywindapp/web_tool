// Wiring: input → extract → analyse (dialect) → chains → timeline + detail; notes, column filters/layout, saved analyses, dialogs, exports, VI/EN relang.
const FixApp = (() => {
  const KEEP = ["dialect", "tz", "cols", "hideAdmin", "hideBc", "order", "hideHdr"];
  let saved = null;
  const S = { msgs: [], dict: null, dialect: "fix44", chain: null, vis: [], sel: -1, skipped: 0, us: "", venueId: "" };

  const opts = () => Dom.readOpts();
  const cols = () => opts().cols.split(/[\s,;]+/).filter(t => /^\d+$/.test(t)).slice(0, 8);
  const ctx = () => ({ dict: S.dict, tz: opts().tz, cols: cols(), layout: ColView.layout(), inbound: m => !!S.us && m.get("49") !== S.us });
  const venueName = () => S.venueId || T("Server Sàn");
  const dictLabel = () => S.dialect === "venue" ? `${venueName()} FIX 4.4` : "FIX 4.4";

  // keepChain: only open() keeps the chain / family pick, and only if it still exists after re-parsing.
  function parse(keepChain = false) {
    const text = $("src").value, ex = FixLog.extract(text), want = opts().dialect;
    S.dialect = want === "auto" ? (ex.items.some(FixVenue.isVenue) ? "venue" : "fix44") : want;
    S.dict = FixDict.get(S.dialect);
    S.msgs = ex.items.map(it => FixCheck.analyse(it, S.dict));
    S.skipped = ex.skipped;
    S.chain = FixChain.link(S.msgs, Settings.linkTags());
    Notes.bind(S.msgs);
    const out = S.msgs.find(m => /\b(OUT|outgoing|sent)\b|->|>>/i.test(m.prefix));
    S.us = (out || S.msgs[0] || { get: () => "" }).get("49");
    S.venueId = FixVenue.idOf(S.msgs);
    if (!keepChain) ChainPick.clear();
    ChainPick.bind({ msgs: S.msgs, chain: S.chain, dict: S.dict });
    fillTypes();
    ChainPick.fill($("chains"));
    InputView.paint(S.msgs);
    refresh();
    FinHandoff.render($("banner"), text);
  }

  function fillTypes() {
    const el = $("type"), cur = el.value, counts = new Map();
    S.msgs.forEach(m => counts.set(m.type, (counts.get(m.type) || 0) + 1));
    el.innerHTML = `<option value="">${Dom.esc(T("Mọi loại message"))}</option>` + [...counts].map(([t, n]) =>
      `<option value="${Dom.esc(t)}">${Dom.esc(`${t} · ${FixDict.msgName(S.dict, t) || "?"} (${n})`)}</option>`).join("");
    el.value = counts.has(cur) ? cur : "";
  }

  function refresh() {
    const o = opts();
    FixKnow.setVenue(venueName());
    S.vis = Timeline.visible(S.msgs, { ...o, only: ChainPick.members() }, ctx());
    if (!S.vis.includes(S.sel)) S.sel = S.vis.length ? S.vis[0] : -1;
    Timeline.render($("grid"), S.msgs, S.vis, S.sel, ctx());
    InputView.mark(S.sel);
    $("count").textContent = T("{shown}/{total} message", { shown: I18n.num(S.vis.length), total: I18n.num(S.msgs.length) });
    const chip = $("chainChip"), text = ChainPick.chip();
    chip.hidden = !text;
    if (text) chip.innerHTML = `${Dom.esc(text)}<button title="${Dom.esc(T("Bỏ lọc chuỗi"))}">✕</button>`;
    showDetail();
    status();
  }

  function showDetail() {
    const m = S.msgs[S.sel], o = opts();
    Detail.render($("detail"), m, { ...ctx(), index: S.sel, order: o.order, hideHdr: o.hideHdr, dictLabel: dictLabel(), note: Notes.get(S.sel), chainSize: ChainPick.chainSize(S.sel), familySize: ChainPick.familySize(S.sel) });
  }

  function status() {
    const n = lv => S.msgs.filter(m => m.level === lv).length;
    const delims = [...new Set(S.msgs.map(m => FixLog.label(m.delim) || "?"))].join(", ") || "—";
    $("inInfo").textContent = S.msgs.length ? T("{n} message", { n: I18n.num(S.msgs.length) }) : "";
    $("status").textContent = T("{n} message · lỗi: {e} · cảnh báo: {w} · từ điển {dict}{auto} · dấu phân cách {delims} · bỏ qua {s} dòng không phải FIX", {
      n: I18n.num(S.msgs.length), e: n("error"), w: n("warn"), dict: dictLabel(), auto: opts().dialect === "auto" ? " " + T("(tự nhận)") : "", delims, s: I18n.num(S.skipped) });
  }

  // fromInput: picked by the caret in the paste box, which then stays where the user put it.
  function select(i, scroll, fromInput = false) {
    S.sel = i;
    document.querySelectorAll("#grid tr.sel").forEach(r => r.classList.remove("sel"));
    const row = document.querySelector(`#grid tr[data-i="${i}"]`);
    if (row) { row.classList.add("sel"); if (scroll) row.scrollIntoView({ block: "nearest" }); }
    if (fromInput || !S.msgs[i]) InputView.mark(i); else InputView.reveal(i, S.msgs[i].line);
    showDetail();
  }

  // Click / tap / arrow keys in the paste box: the message starting at or before the caret line.
  function fromCaret() {
    const line = InputView.caretLine();
    let i = -1;
    S.msgs.forEach((m, k) => { if (m.line <= line) i = k; });
    if (i >= 0 && i !== S.sel) select(i, true, true);
  }

  const move = d => { const k = S.vis.indexOf(S.sel) + d; if (k >= 0 && k < S.vis.length) select(S.vis[k], true); };

  async function act(name) {
    const m = S.msgs[S.sel];
    if (!m) return;
    if (name === "chain" || name === "family") { ChainPick.follow(name, S.sel); return refresh(); }
    const wire = fields => FixCodec.toWire(fields, name === "soh" ? FixCodec.SOH : "|");
    const text = name === "json" ? JSON.stringify(Detail.json(m, S.dict, opts().tz, Notes.get(S.sel)), null, 2) : name === "fix" ? wire(FixCodec.rebuild(m.fields.filter(f => f.tag !== null))) : wire(m.fields);
    LinkIO.note(await Dom.copy(text) ? T("✔ Đã chép.") : T("✖ Trình duyệt chặn sao chép."), "good");
  }

  // Payload for share links / saved analyses / ↶ restore; open() is its inverse.
  const snapshot = () => ({ text: $("src").value, opts: opts(), sel: S.sel, chain: ChainPick.save(), notes: Notes.all(), ...ColView.get() });
  function open(p) {
    Dom.writeOpts(p.opts);
    Notes.load(p.notes);
    ColView.set(p);
    $("src").value = p.text;
    ChainPick.load(p.chain);
    parse(true);
    if (Number.isInteger(p.sel) && S.vis.includes(p.sel)) select(p.sel, true);
  }

  function readFile(f) {
    const r = new FileReader();
    r.onload = () => { LinkIO.keep(); open({ text: String(r.result).replace(/^﻿/, ""), opts: {}, chain: null }); LinkIO.note(T("Đã mở {name}", { name: f.name })); };
    r.onerror = () => LinkIO.note(T("✖ Không đọc được file {name}", { name: f.name }), "bad");
    r.readAsText(f);
  }

  function bind() {
    $("src").addEventListener("input", Dom.debounce(() => parse(), 250));
    $("src").addEventListener("click", fromCaret);
    $("src").addEventListener("keyup", fromCaret);
    $("dialect").addEventListener("change", () => parse());
    for (const id of ["tz", "type", "hideAdmin", "hideBc", "onlyBad", "onlyNotes", "order", "hideHdr"]) $(id).addEventListener("change", refresh);
    for (const id of ["q", "cols"]) $(id).addEventListener("input", Dom.debounce(refresh, 200));
    document.addEventListener("change", e => { if (KEEP.includes(e.target.id)) Store.set("opts", Object.fromEntries(KEEP.map(k => [k, opts()[k]]))); });
    $("grid").addEventListener("click", e => { const tr = e.target.closest("tr[data-i]"); if (tr) { select(+tr.dataset.i); PhoneLayout.show(2); } });
    $("chainChip").addEventListener("click", e => { if (e.target.closest("button")) { ChainPick.clear(); refresh(); } });
    $("chains").onchange = e => { const v = e.target.value; e.target.value = ""; if (v) { ChainPick.choose(v); refresh(); } };
    $("resetCols").onclick = () => ColView.resetLayout();
    $("detail").addEventListener("input", e => {
      if (!e.target.matches("textarea.anno") || S.sel < 0) return;
      Notes.set(S.sel, e.target.value);
      const td = document.querySelector(`#grid tr[data-i="${S.sel}"] td[data-col="n"]`);
      if (td) td.innerHTML = Timeline.numCell(S.sel);
    });
    TagInfo.bind($("detail"), tr => Detail.tip(tr));
    $("detail").addEventListener("click", e => {
      const b = e.target.closest("button[data-act]"), li = e.target.closest("li[data-tag]");
      if (b) act(b.dataset.act); else if (li) Detail.flash($("detail"), li.dataset.tag);
    });
    document.addEventListener("keydown", e => {
      const inGrid = e.target === document.body || e.target.closest("#gridBox, #detail");
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (e.ctrlKey || inGrid)) { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); }
    });
    $("toggleIn").onclick = () => { const c = document.querySelector(".left").classList.toggle("collapsed"); $("toggleIn").textContent = c ? "▾" : "▴"; };
    const viewPref = (id, el, cls, def = false) => { const f = () => { el.classList.toggle(cls, $(id).checked); Store.set(id, $(id).checked); }; $(id).checked = Store.get(id, def) === true; f(); $(id).onchange = f; };
    viewPref("cols3", document.querySelector(".work"), "c3");
    viewPref("wrap", document.body, "wrap", true);
    $("file").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) readFile(f); };
    $("clear").onclick = () => { LinkIO.keep(); saved.forget(); open({ text: "", opts: { q: "" }, chain: null }); };
    $("csv").onclick = () => Dom.download(Timeline.csv(S.msgs, S.vis, ctx()), "fix-messages.csv", "text/csv;charset=utf-8");
    $("json").onclick = () => Dom.download(JSON.stringify(S.vis.map(i => Detail.json(S.msgs[i], S.dict, opts().tz, Notes.get(i))), null, 2), "fix-messages.json", "application/json");
    const body = document.body;
    body.addEventListener("dragover", e => { e.preventDefault(); body.classList.add("drop"); });
    body.addEventListener("dragleave", e => { if (!e.relatedTarget) body.classList.remove("drop"); });
    body.addEventListener("drop", e => { e.preventDefault(); body.classList.remove("drop"); const f = e.dataTransfer.files[0]; if (f) readFile(f); });
  }

  function mask(cats, extra) {
    const r = FixMask.apply($("src").value, FixLog.extract($("src").value).items, S.dialect, cats, extra);
    if (!r.count) return LinkIO.note(T("Không có giá trị nhạy cảm nào để che."));
    LinkIO.keep();
    const notes = Notes.byIndex();
    open({ ...snapshot(), text: r.text });
    Notes.setByIndex(notes);
    refresh();
    LinkIO.note(T("✔ Đã che {n} giá trị (tính lại 9/10 cho message hợp lệ).", { n: r.count }), "good");
  }

  const suggestName = () => { const m = S.msgs.find(x => x.get("55")) || S.msgs[0]; return [m && m.get("55"), m && (m.get("52") || "").slice(0, 8), dictLabel()].filter(Boolean).join(" · "); };

  function start() {
    I18n.init();
    Dom.writeOpts(Store.get("opts", {}));
    I18n.onChange(() => { LinkIO.note(""); LinkIO.fillDemos(); saved.fill(); fillTypes(); ChainPick.fill($("chains")); ColView.set(ColView.get()); refresh(); FinHandoff.render($("banner"), $("src").value); });
    ColView.init({ columns: () => Timeline.columns(ctx()), onChange: refresh, select: i => select(i),
      extras: () => [
        ...(ChainPick.chainSize(S.sel) > 1 ? [{ label: "⛓ " + T("Theo chuỗi lệnh"), run: () => act("chain") }] : []),
        ...(ChainPick.familySize(S.sel) > ChainPick.chainSize(S.sel) ? [{ label: "🌳 " + T("Theo lệnh cha + con"), run: () => act("family") }] : []),
      ] });
    ColView.bindTable($("grid"));
    Settings.init({ mask, dictChanged: () => { if (S.chain) parse(true); } });
    InputView.init((mi, fi) => { const m = S.msgs[mi], f = m && m.fields[fi]; return f && f.tag !== null ? TagInfo.tooltip(S.dict, m, f, opts().tz) : ""; });
    saved = SavedSessions({ select: $("saved"), saveBtn: $("saveBtn"), delBtn: $("delSaved"), store: Store, key: "analyses",
      snapshot, open, suggestName, note: LinkIO.note, keep: LinkIO.keep });
    bind();
    LinkIO.init({ snapshot, open });
  }

  return { start };
})();
