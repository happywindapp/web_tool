// Detail pane tabs: switch panels, lazy-load each tab's data once per symbol, drop stale responses after a symbol change.
const DetailTabs = (() => {
  const TABS = [["overview", "Tổng quan"], ["valuation", "Định giá"], ["chart", "Kỹ thuật"], ["trades", "Khớp lệnh"], ["news", "Tin tức"], ["finance", "Tài chính"],
    ["events", "Sự kiện"], ["profile", "Hồ sơ"], ["recs", "Khuyến nghị"]];
  const IDS = new Set(TABS.map(x => x[0]));
  // VNDirect has no candles, ratios, news or statements for bonds.
  const BOND_TABS = new Set(["overview", "trades"]);
  const PANEL = { overview: "dRatios", valuation: "dValuation", chart: "dOutlook", trades: "dPutThrough", news: "dNews", finance: "dFinance", events: "dEvents", profile: "dProfile", recs: "dRecs" };
  let tab = IDS.has(Prefs.get("dtab")) ? Prefs.get("dtab") : "overview", sym = "", seq = 0, last = 0, quote = null, data = {}, loaded = {}, newsBusy = false;
  const req = {};
  const tabs = () => Feed.isBond(sym) ? TABS.filter(x => BOND_TABS.has(x[0])) : TABS;
  // The chosen tab comes back when a share is opened again.
  const cur = () => tabs().some(x => x[0] === tab) ? tab : "overview";

  function bar() {
    const on = cur();
    $("dTabs").innerHTML = tabs().map(([k, l]) => `<button data-dtab="${k}"${k === on ? ' class="on"' : ""}>${Dom.esc(T(l))}</button>`).join("");
    document.querySelectorAll("#detail .dpanel").forEach(p => { p.hidden = p.dataset.tab !== on; });
  }

  // Bonds have no valuation tab: their notes sit in the overview.
  function withNotes(el, rest) { const keep = PersonalUI.noteDraft(sym); el.innerHTML = PersonalUI.notesHtml(sym, last) + rest; PersonalUI.restoreDraft(keep); }
  function saveNote(k) { const saved = Notes.set(sym, $("noteText").value, parseFloat($("noteTarget").value)); render(k); Board.draw(true); Controls.say(saved ? "good" : "bad", saved ? "✔ Đã lưu ghi chú." : Portfolio.FAIL.storage); }

  function render(k) {
    const el = $(PANEL[k]), d = data[k], lang = I18n.lang;
    if (!el) return;
    if (d === undefined) el.innerHTML = k === "finance" ? FinView.html(null, lang, T("Đang tải…")) : TabHtml.empty(T("Đang tải…"));
    else if (d === null && k === "valuation") el.innerHTML = PersonalUI.notesHtml(sym, last) + TabHtml.empty(T("Không tải được dữ liệu từ VNDirect. Thử lại sau."));
    else if (d === null) el.innerHTML = k === "finance" ? FinView.html(null, lang, T("Không tải được dữ liệu từ VNDirect. Thử lại sau.")) : TabHtml.empty(T("Không tải được dữ liệu từ VNDirect. Thử lại sau."));
    else if (k === "chart") el.innerHTML = OutlookView.html(d);
    else if (k === "overview" && d.bond) withNotes(el, "");
    else if (k === "overview") el.innerHTML = TabHtml.ratios(d.r, quote) + OverviewExtra.html(d.x);
    else if (k === "valuation") withNotes(el, ValTab.html(d, last));
    else if (k === "trades") el.innerHTML = PtView.symbolHtml(sym, d, quote);
    else if (k === "news") el.innerHTML = TabHtml.news(d.list, d.list.length < d.total);
    else if (k === "finance") el.innerHTML = FinView.html(d, lang);
    else if (k === "events") el.innerHTML = TabHtml.dividends(d.divs, last) + TabHtml.events(d.list);
    else if (k === "profile") el.innerHTML = TabHtml.profile(d.p, d.h, lang);
    else if (k === "recs") el.innerHTML = TradePlanView.html(d, quote) + (d.tech && d.tech.bars ? PlanBacktestView.html(sym) : "") + SignalBacktestView.html(d.bt) + TabHtml.recs(d.list, last);
  }

  const FETCH = {
    overview: async s => { if (Feed.isBond(s)) return { bond: true }; const [r, x] = await Promise.all([Finfo.ratios(s), OverviewExtra.load(s)]); return { r, x }; },
    valuation: s => ValTab.load(s),
    chart: s => OutlookView.load(s),
    trades: async s => Feed.isFuture(s) ? { off: true } : Feed.isBond(s) ? { ses: PtStore.session(), days: await PtStore.load() } : { ses: PtStore.session(), days: (await Promise.all([Finfo.putThroughHistory(s).catch(err => { console.warn("DetailTabs.trades - get put-through history fail", s, err); return null; }), PtStore.load()]))[0] },
    news: async s => { const r = await Finfo.news(s, 1); return { list: r.data, total: r.total, page: 1 }; },
    finance: s => FinView.load(s),
    events: async s => { const [list, divs] = await Promise.all([Finfo.events(s, I18n.lang), Finfo.dividends(s).catch(() => [])]); return { list, divs }; },
    profile: async s => { const [p, h] = await Promise.all([Finfo.profile(s), Finfo.shareholders(s)]); return { p, h }; },
    // Reuses the Kỹ thuật / Định giá data when those tabs were opened; only the analyst list is required.
    recs: async s => {
      const opt = (v, f) => v ? Promise.resolve(v) : f(s).catch(err => { console.warn("DetailTabs.recs - optional part fail", s, err); return null; });
      const [list, tech, val] = await Promise.all([Finfo.recommendations(s), opt(data.chart, OutlookView.load), opt(data.valuation, ValTab.load)]);
      return { list, tech, val, bt: tech && tech.bars ? SignalBacktest.run(SignalState.completed(tech.bars, QuoteModel.vnDate(), Infinity)) : null };
    },
  };

  async function load(k = cur(), force = false) {
    if (!sym || !FETCH[k] || (!force && loaded[k] === sym)) return;
    // seq: symbol changed; req[k]: a newer load of the same tab (quick kind/period clicks, language switch) was started.
    const my = seq, s = sym, tok = req[k] = (req[k] || 0) + 1;
    loaded[k] = s; delete data[k]; render(k);
    let v;
    try { v = await FETCH[k](s); } catch (err) { console.warn("DetailTabs.load - get finfo fail", k, s, err); v = null; }
    if (my !== seq || tok !== req[k]) return;
    data[k] = v;
    if (v === null) loaded[k] = "";
    render(k);
  }

  async function moreNews() {
    const d = data.news, my = seq;
    if (!d || newsBusy) return;
    newsBusy = true;
    try {
      const r = await Finfo.news(sym, d.page + 1);
      if (my !== seq) return;
      Object.assign(d, { list: d.list.concat(r.data), total: r.total, page: d.page + 1 });
    } catch (err) { console.warn("DetailTabs.moreNews - get news fail", sym, err); }
    finally { newsBusy = false; }
    if (my === seq) render("news");
  }

  function show(k) {
    if (!IDS.has(k)) return;
    tab = k; Prefs.set("dtab", k); bar();
    ChartCtl.setActive(cur() === "chart");
    load();
  }

  function setSymbol(s) {
    if (s === sym) return;
    const was = cur();
    sym = s; seq++; data = {}; loaded = {}; last = 0; quote = null; PlanBacktestView.cancel();
    bar();
    if (cur() !== was) ChartCtl.setActive(cur() === "chart");
    load("overview");
    if (cur() !== "overview") load();
  }

  function init() {
    bar();
    ChartCtl.setActive(tab === "chart");
    $("dTabs").addEventListener("click", e => { const b = e.target.closest("button[data-dtab]"); if (b) show(b.dataset.dtab); });
    $("dFinance").addEventListener("click", e => { const b = e.target.closest("button[data-act]"), r = b && FinView.act(b); if (r === "reload") load("finance", true); else if (r === "render") render("finance"); });
    $("dRatios").addEventListener("click", e => { const b = e.target.closest("button[data-act]"); if (b?.dataset.act === "saveNote") saveNote("overview"); else if (b && data.overview && OverviewExtra.act(b)) render("overview"); });
    $("dValuation").addEventListener("click", e => {
      if (e.target.closest('[data-act="saveNote"]')) { saveNote("valuation"); return; }
      const tr = e.target.closest("tr[data-sym]"); if (tr && tr.dataset.sym !== sym) Board.select(tr.dataset.sym, false);
    });
    $("dValuation").addEventListener("change", e => { const el = e.target.closest('input[data-act="dcf"]'); if (el && ValTab.edit(data.valuation, el)) render("valuation"); });
    $("dNews").addEventListener("click", e => { if (e.target.closest('[data-act="moreNews"]')) moreNews(); });
    $("dRecs").addEventListener("click", e => { const t = data.recs && data.recs.tech; if (t && t.bars && e.target.closest('[data-act="planBt"]')) PlanBacktestView.start(sym, SignalState.completed(t.bars, QuoteModel.vnDate(), Infinity), quote && quote.ex); });
    $("dPutThrough").addEventListener("toggle", e => PtView.setOpen(e.target.open), true);
    PtStore.onChange(() => { if (data.trades) render("trades"); });
    // Events come per locale → refetch; the rest only re-render from memory.
    I18n.onChange(() => { bar(); delete data.events; loaded.events = ""; Object.keys(data).forEach(render); if (cur() === "events") load("events"); });
  }

  return { init, show, setSymbol, reload: k => load(k, true), onQuote: q => { if (q && q.sym === sym) { last = q.last || q.ref; quote = q; if (tab === "trades" && !q.fut) { if (data.trades && data.trades.ses !== PtStore.session()) load("trades", true); else PtStore.load(); } } }, get: () => tab, IDS };
})();
