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
  function refresh(opts = {}) {
    FinFilter.bind({ rows: S.a.rows, chains: S.a.chains, msgs: msgs(), chks: S.a.chks });
    const rawVis = FinFilter.visible();
    S.vis = FinList.sortVis(rawVis, S.a.rows);
    // No valid selection (new text, filtered out): the first message with an error, else the first one.
    const fresh = !S.vis.includes(S.sel), bad = S.vis.find(i => S.a.rows[i].e > 0);
    if (fresh) S.sel = bad !== undefined ? bad : S.vis.length ? S.vis[0] : -1;
    S.auto = false;
    FinInput.mark(S.sel);
    const newSet = typeof FinFolderWatch !== "undefined" ? FinFolderWatch.getNewSet() : null;
    FinList.render($("grid"), S.a.rows, S.a.chks, S.vis, S.sel, FinFilter.get().chain, newSet);
    if (!opts.quiet && fresh && bad !== undefined && bad !== S.vis[0]) { FinList.mark($("grid"), bad, true); FinInput.reveal(bad, msgs()[bad].pos); }
    FinStatus.render(S.a, S.vis);
    FinQuickFixUi.sync(S.raw, S.a);
    const mineWrap = $("onlyMineWrap");
    if (mineWrap) mineWrap.hidden = !FinMember.get(S.tab);
    showDetail();
  }

  function showDetail() {
    const i = S.sel, m = msgs()[i], k = FinFilter.chainOf(i);
    FinDetail.render($("detail"), m ? { msg: m, chk: S.a.chks[i], row: S.a.rows[i], msgs: msgs(), raw: S.raw, chainSize: k >= 0 ? S.a.chains.chains[k].length : 0, mine: S.a.rows[i].mine, member: FinMember.get(S.tab), tab: S.tab } : {});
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
    if (typeof FinLogExtract !== "undefined") {
      const hit = FinLogExtract.detect(S.raw);
      if (hit) out.push(`<div>${Dom.esc(T("Phát hiện {n} điện bị escape / bọc trong log — Rút & giải mã?", { n: I18n.num(hit.count) }))} <button data-extract="1">${Dom.esc(T("Rút điện từ log"))}</button></div>`);
    }
    if (FixHandoff.has(S.raw)) out.push(FixHandoff.html());
    $("banner").innerHTML = out.join("");
    FixHandoff.fill($("banner"), S.raw);
    if (typeof FinFolderWatch !== "undefined") FinFolderWatch.syncUi();
  }

  const syncUndo = () => { $("undo").hidden = !backup; };
  // Before a sample / files / a link / a moved text replaces a tab's box, its own unsaved work is kept for ↶.
  function keep(tab) {
    const d = tab === S.tab ? S.raw : FinTabs.draft(tab) || "";
    if (d.trim() && !FinDemos.isSample(d)) { backup = { tab, text: d }; syncUndo(); }
  }

  function syncFileAccept(tab) {
    const inp = $("file");
    if (inp) inp.accept = tab === "ccp" ? ".fin,.txt,.ack,.nak,.out,.zip,.csv" : ".fin,.txt,.ack,.nak,.out,.zip";
  }

  // text undefined ⇒ the tab's draft (its chain sample when never edited); opts.quiet preserves selection by raw + scroll positions (used by folder watch).
  function load(tab, text, opts = {}) {
    flush();
    const quiet = !!opts.quiet && tab === S.tab;
    const prevSel = quiet && typeof FinFolderWatch !== "undefined" ? FinFolderWatch.rawOccurrence(msgs(), S.sel) : null;
    const gridBox = $("gridBox"), detailBox = $("detail"), srcBox = $("src"), modePane = quiet ? document.querySelector(`.mode-pane[data-mode="${S.mode}"]`) : null;
    const scroll = quiet ? { gT: gridBox ? gridBox.scrollTop : 0, gL: gridBox ? gridBox.scrollLeft : 0, dT: detailBox ? detailBox.scrollTop : 0, sT: srcBox ? srcBox.scrollTop : 0, mT: modePane ? modePane.scrollTop : 0 } : null;
    const caret = quiet && srcBox && document.activeElement === srcBox ? { text: srcBox.value, a: srcBox.selectionStart, b: srcBox.selectionEnd } : null;
    const tabChanged = tab !== S.tab;
    if (tabChanged) FinTabs.go(tab, true);
    if (text !== undefined && opts.keep) keep(tab);
    S.tab = tab;
    S.sel = -1;
    const d = text === undefined ? FinTabs.draft(tab) : text;
    S.raw = d === null ? FinDemos.text(FinDemos.forTab(tab)[0]) : d;
    const saved = text === undefined || FinTabs.saveDraft(tab, S.raw);
    $("src").value = S.raw;
    syncFileAccept(tab);
    FinLink.fillDemos(tab);
    FinFolder.syncUi();
    if (quiet && prevSel && prevSel.raw) {
      S.a = analyse(S.raw, S.tab);
      S.sel = FinFolderWatch.findSelectedIndex(S.a.msgs, prevSel.raw, prevSel.occ);
      FinInput.paint(msgs(), S.raw);
      refresh({ quiet: true });
      banners();
    } else {
      parse();
    }
    if (tabChanged && typeof FinFolderWatch !== "undefined") FinFolderWatch.onTabChange(tab);
    if (quiet) refreshMode(); else remount();
    if (caret) srcBox.setSelectionRange(...[caret.a, caret.b].map(at => FinFolderWatch.mapCaret(caret.text, srcBox.value, at)));
    if (scroll) {
      if (srcBox) srcBox.scrollTop = scroll.sT;
      if (gridBox) { gridBox.scrollTop = scroll.gT; gridBox.scrollLeft = scroll.gL; }
      if (detailBox) detailBox.scrollTop = scroll.dT;
      if (modePane) modePane.scrollTop = scroll.mT;
    }
    return saved;
  }

  // Modes other than Đọc render from the loaded data, so they redraw when it (or the member BIC) changes.
  function remount() {
    const dm = S.mode !== "read" && modes.get(S.mode);
    if (dm && dm.mount) dm.mount({ el: dm.el, tools: dm.tools, tab: S.tab, app: FinApp });
  }

  // Background reload of the same tab: only modes that show the loaded data redraw, so a form being filled keeps its focus.
  function refreshMode() {
    const dm = S.mode !== "read" && modes.get(S.mode);
    if (dm && dm.refresh) dm.refresh();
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
    const pair = FinDemos.pair(key);
    if (pair) {
      load(FinDemos.tab(key));
      const extra = { a: pair.a, b: pair.b, ignoreTech: false };
      if (modes.has("diff")) { setMode("diff"); restoreMode("diff", extra); } else S.pending = { mode: "diff", extra };
      note(T("Đã nạp mẫu: {name}", { name: T(FinDemos.name(key)) }));
      return;
    }
    const tab = FinDemos.tab(key);
    const demoFiles = FinDemos.files(key);
    if (tab === "ccp" && typeof FinAttach !== "undefined") {
      if (demoFiles.length) FinAttach.set("ccp", demoFiles);
      else FinAttach.clear("ccp");
    }
    load(tab, FinDemos.text(key), { keep: true });
    const targetMode = FinDemos.mode(key);
    if (targetMode !== "read") {
      if (modes.has(targetMode)) setMode(targetMode); else S.pending = { mode: targetMode, extra: null };
    }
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

  // def: { label (Vietnamese, shown through T), mount(ctx) on every show, unmount?() on every hide, refresh?() when the loaded data changes in the background, snapshot?({mask}) → extra share fields, restore?(extra) }.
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
    FinModeSwitcher.render(modes, S.mode);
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
    S.tab = FinTabs.init({ onChange: id => load(id) });
    FinInput.init({
      tab: () => S.tab,
      onFiles: (text, ok, bad, csvMeta) => {
        const csvItems = csvMeta && csvMeta.csvItems ? csvMeta.csvItems : [];
        const ignoredCsv = csvMeta ? csvMeta.ignoredCsv || 0 : 0;
        const oversizedCsv = csvMeta && csvMeta.oversizedCsv ? csvMeta.oversizedCsv : [];
        if (S.tab === "ccp" && typeof FinAttach !== "undefined") {
          if (csvItems.length) {
            if (ok.length) FinAttach.set("ccp", csvItems);
            else FinAttach.add("ccp", csvItems);
          }
        }
        const saved = !ok.length || load(S.tab, text, { keep: true });
        if (!ok.length && csvItems.length) remount();
        if (ok.length) PhoneLayout.show(1);
        const parts = [];
        if (bad.length) parts.push(T("✖ Không đọc được: {names}", { names: bad.join(", ") }));
        else if (ok.length) parts.push(T("Đã mở {n} file: {names}", { n: ok.length, names: ok.join(", ") }));
        if (csvItems.length) parts.push(T("Đã nạp {n} file CSV ký quỹ (chỉ ở RAM).", { n: I18n.num(csvItems.length) }));
        if (ignoredCsv) parts.push(T("Bỏ qua {n} file CSV không nhận ra header.", { n: I18n.num(ignoredCsv) }));
        if (oversizedCsv.length) parts.push(T("File CSV vượt trần 5 MB: {names}", { names: oversizedCsv.join(", ") }));
        const msg = parts.join(" · ");
        const cls = bad.length || oversizedCsv.length || !saved ? "bad" : ignoredCsv ? "warn" : "muted";
        note(saved ? msg : msg + " " + T(TOO_BIG), cls);
      },
    });
    FinModeSwitcher.init({ onSelect: setMode });
    FinFilter.init({ onChange: refresh });
    FinSearchBox.init({ onChange: q => FinFilter.setQuery(q) });
    FinFolder.init({
      tab: () => S.tab,
      onFolder: (text, o) => {
        if ((o.tab || S.tab) === "ccp" && typeof FinAttach !== "undefined" && Array.isArray(o.csvItems)) {
          FinAttach.set("ccp", o.csvItems);
        }
        const ok = load(o.tab || S.tab, text, { keep: o.keep !== false, quiet: !!o.quiet });
        if (!o.isRescan && !o.quiet && S.mode === "read") PhoneLayout.show(1);
        return ok;
      },
      note, tooBig: TOO_BIG,
    });
    if (typeof FinFolderWatch !== "undefined") {
      FinFolderWatch.init({ tab: () => S.tab, state: () => ({ text: S.raw, result: S.a.result, rows: S.a.rows }), note, relist: () => refresh({ quiet: true }) });
    }
    FinMember.init({ onChange: () => { parse(); remount(); note(T("Đã lưu BIC thành viên (chỉ trên trình duyệt này).")); } });
    FinQuickFixUi.init({ raw: () => S.raw, analyse: t => analyse(t, S.tab), applyRaw: t => { S.raw = t; dirty = false; const ok = FinTabs.saveDraft(S.tab, S.raw); parse(); return ok; }, note, tooBig: TOO_BIG });
    registerMode("read", { label: "Đọc", el: $("readMode") });
    I18n.onChange(() => { FinTabs.render(); FinLink.fillDemos(S.tab); renderModes(); parse(); note(""); });
    FinAppEvents.bind({ S, msgs, select, fromCaret, move, load, restore, note, TOO_BIG, setMode, flush, dirty: v => { dirty = v; }, parse, refresh, analyse });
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
