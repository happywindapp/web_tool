// Wiring: tab → draft → FinRows.analyse (parse + validate + chains) → filtered list, details, banners, status; modes through registerMode (late registration ok).
const FinApp = (() => {
  const S = { tab: "bond", raw: "", a: FinRows.analyse("", "bond"), vis: [], sel: -1, mode: "read", pending: null };
  const modes = new Map();
  let backup = null, dirty = false;

  const flush = () => { if (dirty) { save(S.tab, S.raw); dirty = false; } };
  // localStorage full (big files, quota shared by every file:// tool) or blocked ⇒ say so instead of losing the draft on reload.
  const TOO_BIG = "⚠ Không lưu được nháp (bộ nhớ trình duyệt đầy hoặc bị chặn) — tải lại trang sẽ mất.";
  const save = (tab, text) => { if (!FinTabs.saveDraft(tab, text)) note(T(TOO_BIG), "bad"); };
  const note = (msg, cls = "muted") => { const el = $("note"); el.textContent = msg; el.title = msg; el.className = cls; };
  const msgs = () => S.a.msgs;
  const analyse = (raw, tab) => FinRows.analyse(raw, tab, { fix: FinInput.dropDividers, member: FinMember.get(tab), fmt: I18n.num, lang: I18n.lang, t: T });

  function parse() {
    S.a = analyse(S.raw, S.tab);
    FinInput.paint(msgs(), S.raw);
    refresh();
    banners();
  }

  // After a filter change: visible rows, selection kept when still visible, list + details + status.
  function refresh() {
    FinFilter.bind({ rows: S.a.rows, chains: S.a.chains, msgs: msgs() });
    S.vis = FinFilter.visible();
    // No valid selection (new text, filtered out): the first message with an error, else the first one.
    const fresh = !S.vis.includes(S.sel), bad = S.vis.find(i => S.a.rows[i].e > 0);
    if (fresh) S.sel = bad !== undefined ? bad : S.vis.length ? S.vis[0] : -1;
    S.auto = false;
    FinInput.mark(S.sel);
    FinList.render($("grid"), S.a.rows, S.a.chks, S.vis, S.sel, FinFilter.get().chain);
    if (fresh && bad !== undefined && bad !== S.vis[0]) { FinList.mark($("grid"), bad, true); FinInput.reveal(bad, msgs()[bad].pos); }
    status();
    showDetail();
  }

  function showDetail() {
    const i = S.sel, m = msgs()[i], k = FinFilter.chainOf(i);
    FinDetail.render($("detail"), m ? { msg: m, chk: S.a.chks[i], row: S.a.rows[i], msgs: msgs(), chainSize: k >= 0 ? S.a.chains.chains[k].length : 0, mine: S.a.rows[i].mine, member: FinMember.get(S.tab) } : {});
  }

  // fromInput: picked by the caret, which then stays where the user put it.
  function select(i, fromInput = false) {
    if (!msgs()[i]) return;
    // A message hidden by the filters (link sel, ACK ⇒ original, caret) is shown by dropping them, never left off the list.
    if (!S.vis.includes(i)) { FinFilter.clear(); refresh(); note(T("Đã bỏ bộ lọc để hiện điện #{n}.", { n: i + 1 })); }
    S.sel = i;
    FinList.mark($("grid"), i, true);
    if (fromInput) FinInput.mark(i); else FinInput.reveal(i, msgs()[i].pos);
    showDetail();
  }

  function fromCaret() {
    if (S.auto) return;
    const c = FinInput.caretOffset();
    let i = -1;
    msgs().forEach((m, k) => { if (FinInput.viewOffset(m.pos) <= c) i = k; });
    if (i >= 0 && i !== S.sel) select(i, true);
  }

  const move = d => { const k = S.vis.indexOf(S.sel) + d; if (k >= 0 && k < S.vis.length) select(S.vis[k]); };

  function banners() {
    const other = new Map();
    S.a.chks.forEach(c => { const t = c.identity.other; if (t) other.set(t, (other.get(t) || 0) + 1); });
    const out = [...other].map(([tab, n]) => `<div>${Dom.esc(n === 1 ? T("Điện này thuộc tab {tab} — Chuyển?", { tab: FinTabs.label(tab) }) : T("{n} điện thuộc tab {tab} — Chuyển?", { n, tab: FinTabs.label(tab) }))}`
      + ` <button data-move="${tab}">${Dom.esc(T("Chuyển sang {tab}", { tab: FinTabs.label(tab) }))}</button></div>`);
    if (FixHandoff.has(S.raw)) out.push(FixHandoff.html());
    $("banner").innerHTML = out.join("");
    FixHandoff.fill($("banner"), S.raw);
  }

  function status() {
    const all = S.a.result.issues.concat(S.a.chks.flatMap(c => c.issues)), n = msgs().length, num = I18n.num;
    const file = S.a.result.issues.slice(0, 3).map(x => ` · ${x.line}:${x.col} ${T(x.msg, x.params)}`).join("");
    const shown = S.vis.length < n ? " · " + T("đang hiện {k}", { k: num(S.vis.length) }) : "";
    $("inInfo").textContent = n ? T("{n} điện", { n: num(n) }) : "";
    const e = FinRows.count(all, "error"), w = FinRows.count(all, "warn"), span = (text, cls) => Object.assign(document.createElement("span"), { textContent: text, className: cls });
    $("status").replaceChildren(T("{n} điện", { n: num(n) }) + " · ", span(T("{e} lỗi", { e: num(e) }), e ? "st-bad" : ""), " · ",
      span(T("{w} cảnh báo", { w: num(w) }), w ? "st-warn" : ""), " · " + T("{u} không rõ loại", { u: num(S.a.rows.filter(r => r.unknown).length) }) + shown + file);
  }

  const syncUndo = () => { $("undo").hidden = !backup; };
  // Before a sample / files / a link / a moved text replaces a tab's box, its own unsaved work is kept for ↶.
  function keep(tab) {
    const d = tab === S.tab ? S.raw : FinTabs.draft(tab) || "";
    if (d.trim() && !FinDemos.isSample(d)) { backup = { tab, text: d }; syncUndo(); }
  }

  // text undefined ⇒ the tab's draft (its chain sample when never edited); false ⇒ the given text did not fit in localStorage.
  function load(tab, text, opts = {}) {
    flush();
    if (tab !== S.tab) FinTabs.go(tab, true);
    if (text !== undefined && opts.keep) keep(tab);
    S.tab = tab;
    S.sel = -1;
    const d = text === undefined ? FinTabs.draft(tab) : text;
    S.raw = d === null ? FinDemos.text(FinDemos.forTab(tab)[0]) : d;
    const saved = text === undefined || FinTabs.saveDraft(tab, S.raw);
    $("src").value = S.raw;
    FinLink.fillDemos(tab);
    parse();
    return saved;
  }

  function restore() {
    if (!backup) return;
    // Swap: the text being replaced becomes the new backup, so ↶ never drops work done after the load.
    const b = backup, cur = { tab: b.tab, text: b.tab === S.tab ? S.raw : FinTabs.draft(b.tab) || "" };
    backup = cur.text.trim() && !FinDemos.isSample(cur.text) ? cur : null;
    syncUndo();
    const ok = load(b.tab, b.text);
    note(ok ? T("Đã khôi phục bản trước.") : T(TOO_BIG), ok ? "muted" : "bad");
  }

  function demo(key) {
    if (!FinDemos.has(key)) return note(T("✖ Không có mẫu “{key}”.", { key }), "bad");
    load(FinDemos.tab(key), FinDemos.text(key), { keep: true });
    note(T("Đã nạp mẫu: {name}", { name: T(FinDemos.name(key)) }));
    PhoneLayout.show(1);
  }

  // Share link payload (already type-checked by FinLink): mode not registered yet ⇒ opened when it registers; false ⇒ the draft could not be saved.
  function open(p) {
    const tab = FinCatalog.profile(p.tab) ? p.tab : S.tab;
    const ok = load(tab, p.text, { keep: true });
    FinFilter.set(p.opts);
    refresh();
    if (msgs()[p.sel]) select(p.sel);
    if (modes.has(p.mode)) { setMode(p.mode); restoreMode(p.mode, p.extra); } else { S.pending = { mode: p.mode, extra: p.extra }; if (document.readyState === "complete") missingMode(); }
    PhoneLayout.show(1);
    return ok;
  }
  // Every script has run by "load": a mode still pending does not exist (or its script failed).
  const missingMode = () => { if (S.pending) { note(T("✖ Không có chế độ “{mode}” — đang hiện chế độ Đọc.", { mode: S.pending.mode }), "bad"); S.pending = null; } };
  const restoreMode = (id, extra) => { const d = modes.get(id); if (d && d.restore && extra && Object.keys(extra).length) d.restore(extra); };

  // def: { label (Vietnamese, shown through T), mount(ctx) on every show, unmount?() on every hide, snapshot?({mask}) → extra share fields, restore?(extra) }.
  // ctx = { el: the mode's own <section>, tools: its toolbar slot, tab, app: FinApp } — both elements are created once and kept between shows.
  function registerMode(id, def) {
    if (id !== "read") {
      const old = modes.get(id), el = old ? old.el : Object.assign(document.createElement("section"), { className: "mode-pane", hidden: true });
      const tools = old ? old.tools : Object.assign(document.createElement("span"), { className: "mode-tools", hidden: true });
      if (!old) { $("readMode").after(el); $("modeTools").append(tools); el.dataset.mode = tools.dataset.mode = id; }
      def = { ...def, el, tools };
    }
    modes.set(id, def);
    renderModes();
    if (S.pending && S.pending.mode === id) { const p = S.pending; S.pending = null; setMode(id); restoreMode(id, p.extra); }
    else if (S.mode === id) setMode(id);
  }
  function renderModes() {
    $("modes").hidden = modes.size < 2;
    $("modes").innerHTML = [...modes].map(([id, d]) => `<button data-mode="${id}" class="${id === S.mode ? "on" : ""}" aria-pressed="${id === S.mode}">${Dom.esc(T(d.label))}</button>`).join("");
  }
  function setMode(id) {
    if (!modes.has(id)) return;
    const prev = modes.get(S.mode);
    if (S.mode !== id && prev && prev.unmount) prev.unmount();
    S.mode = id;
    document.body.dataset.mode = id;
    syncModeUrl(id);
    for (const [k, d] of modes) if (d.el) { d.el.hidden = k !== id; if (d.tools) d.tools.hidden = k !== id; }
    renderModes();
    const d = modes.get(id);
    if (d.mount) d.mount({ el: d.el, tools: d.tools, tab: S.tab, app: FinApp });
  }

  function syncModeUrl(id) {
    try { const u = new URL(location.href); if (id === "read") u.searchParams.delete("mode"); else u.searchParams.set("mode", id); history.replaceState(null, "", u); }
    catch { /* file:// may refuse replaceState */ }
  }

  function snapshot(o = {}) {
    const d = modes.get(S.mode);
    return { tab: S.tab, mode: S.mode, text: S.raw, sel: S.sel, extra: S.mode !== "read" && d && d.snapshot ? d.snapshot({ mask: !!o.mask }) : undefined };
  }

  function start() {
    // Read before registerMode("read") syncs the URL (which drops ?mode=).
    const q = new URLSearchParams(location.search).get("mode");
    I18n.init();
    ThemePicker.bind($("theme"), FinStore);
    S.tab = FinTabs.init({ onChange: id => { load(id); const d = modes.get(S.mode); if (d && d.mount && S.mode !== "read") d.mount({ el: d.el, tools: d.tools, tab: id, app: FinApp }); } });
    FinInput.init({ onFiles: (text, ok, bad) => {
      const saved = !ok.length || load(S.tab, text, { keep: true });
      if (ok.length) PhoneLayout.show(1);
      const msg = bad.length ? T("✖ Không đọc được: {names}", { names: bad.join(", ") }) : T("Đã mở {n} file: {names}", { n: ok.length, names: ok.join(", ") });
      note(saved ? msg : msg + " " + T(TOO_BIG), bad.length || !saved ? "bad" : "muted");
    } });
    FinFilter.init({ onChange: refresh });
    FinMember.init({ onChange: () => { parse(); note(T("Đã lưu BIC thành viên (chỉ trên trình duyệt này).")); } });
    registerMode("read", { label: "Đọc", el: $("readMode") });
    I18n.onChange(() => { FinTabs.render(); FinLink.fillDemos(S.tab); renderModes(); parse(); note(""); });
    FinAppEvents.bind({ S, msgs, select, fromCaret, move, load, restore, note, TOO_BIG, setMode, flush, dirty: v => { dirty = v; }, parse });
    if (q && q !== "read") S.pending = { mode: q, extra: null };
    FinLink.init({ snapshot, open, demo, note, analyse, tooBig: TOO_BIG, state: () => ({ tab: S.tab, text: S.raw, a: S.a, vis: S.vis }), loadDefault: () => load(S.tab) });
    addEventListener("load", missingMode);
    setMode("read");
    PhoneLayout.show(1);
  }

  return {
    start, registerMode, setMode, select, reparse: parse, note,
    state: () => ({ tab: S.tab, mode: S.mode, text: S.raw, result: S.a.result, rows: S.a.rows, chks: S.a.chks, chains: S.a.chains, vis: S.vis, sel: S.sel, message: msgs()[S.sel] || null }),
  };
})();
