// App state + polling loop: resolve the tab's symbols, poll quotes + indices, feed the views, load trades for the selected symbol.
const Board = (() => {
  const TABS = [
    { id: "watch", label: "★ Danh mục" }, { id: "market", label: "Thị trường" }, { id: "screener", label: "Bộ lọc" }, { id: "flows", label: "Dòng tiền" }, { id: "earnings", label: "Mùa BCTC" }, { id: "strength", label: "Sức mạnh" }, { id: "VN30" }, { id: "VN100" }, { id: "hose", label: "HOSE" },
    { id: "upcom", label: "UPCOM" }, { id: "ETF" }, { id: "BOND", label: "Trái phiếu" }, { id: "CW", label: "Chứng quyền" }, { id: "PS", label: "Phái sinh" },
  ];
  const MORE = ["VNMID", "VNSML", "VNDIAMOND", "VNFINLEAD", "VNX50"];
  const TAB_IDS = new Set([...TABS.map(t => t.id), ...MORE]);
  const validTab = t => TAB_IDS.has(t) || GONE.has(t) || /^icb:\d{4}$/.test(t);
  // Old links and saved tabs: HNX shares moved to HOSE on 2026-12-28.
  const GONE = new Set(["hnx", "HNX30"]);
  const S = { tab: "watch", syms: [], quotes: new Map(), sel: "", pin: "", day: "", relist: false, selQuote: null, missing: [], bad: [], gen: 0, seq: 0, timer: 0, at: null, error: false, loading: true, trades: null };
  const lists = new Map();
  let opts = {}, filterText = "", futOpts = { base: null, o: null }, cwOpts = { base: null, o: null }, bondOpts = { base: null, o: null }, cwFilter = { und: "", iss: "" }, cwHtml = "";
  // Futures / CW / bond tabs add their own columns; the object is reused so the table only rebuilds when options change.
  const viewOpts = () => {
    if (S.tab === "PS") return futOpts.base === opts ? futOpts.o : (futOpts = { base: opts, o: { ...opts, fut: true } }).o;
    if (S.tab === "CW") return cwOpts.base === opts ? cwOpts.o : (cwOpts = { base: opts, o: { ...opts, cw: true } }).o;
    if (S.tab === "BOND") return bondOpts.base === opts ? bondOpts.o : (bondOpts = { base: opts, o: { ...opts, bond: true } }).o;
    return opts;
  };

  async function symbolsFor(tab) {
    if (tab === "watch") return Watch.all();
    if (MarketTabs.own(tab)) return MarketTabs.symbols(tab);
    if (MarketTabs.is(tab)) return Market.allSymbols();
    if (tab.startsWith("icb:")) return Market.sectorCodes(tab.slice(4));
    if (lists.has(tab)) return lists.get(tab);
    let syms;
    if (tab === "ETF" || tab === "CW" || tab === "PS" || tab === "BOND") {
      if (Universe.stale()) await Universe.load().catch(e => { if (!Universe.ready()) throw e; });
      syms = Universe.ofType(tab === "ETF" ? "E" : tab === "PS" ? "D" : tab === "BOND" ? "T" : "W");
      // The directory keeps expired warrants → keep only those still trading.
      if (tab === "CW") {
        const today = QuoteModel.vnDate(), qs = (await Feed.quotes(syms)).filter(q => q.cw && q.cw.lastTrade >= today);
        syms = qs.map(q => q.sym).sort();
      }
      // Of ~390 bonds in the directory only those still trading have a quote.
      if (tab === "BOND") syms = (await Feed.quotes(syms.filter(Feed.isBond))).filter(q => q.bond).map(q => q.sym).sort();
    } else syms = await Feed.list(tab);
    if (syms.length) lists.set(tab, syms);
    return syms;
  }

  async function setTab(tab) {
    if (GONE.has(tab)) { tab = "hose"; Controls.say("muted", "Cổ phiếu HNX đã chuyển sang niêm yết trên HOSE nên tool mở tab HOSE."); }
    S.tab = validTab(tab) ? tab : "watch";
    Prefs.set("tab", S.tab);
    const gen = ++S.gen;
    clearTimeout(S.timer);
    Object.assign(S, { quotes: new Map(), missing: [], loading: true, syms: [], pin: "" });
    Controls.tabChanged(S.tab);
    MarketTabs.show(S.tab);
    BoardView.message(T("Đang tải danh sách mã…"));
    try {
      const syms = await symbolsFor(S.tab);
      if (gen !== S.gen) return;
      S.syms = syms;
    } catch (e) {
      if (gen !== S.gen) return;
      console.warn("setTab - load symbol list fail", S.tab, e);
      S.error = true;
    }
    await tick();
  }

  // A page left open overnight: symbol lists, directory and ratios belong to one Vietnam date.
  function checkDay() {
    const d = QuoteModel.vnDate();
    if (S.day && S.day !== d) { lists.clear(); Market.expire(); S.relist = true; }
    S.day = d;
  }

  const withBases = syms => [...new Set([...syms, ...syms.map(QuoteModel.cwBase).filter(Boolean)])];
  function decorateCw(qs) {
    const by = new Map(qs.map(q => [q.sym, q])), today = QuoteModel.vnIso();
    for (const q of qs) if (q.cw) q.cwCalc = DerivMath.cwMetrics(q, by.get(q.cw.underlying), today);
  }

  // seq: only the latest poll may write state (a watchlist edit can start a 2nd tick while one is in flight).
  async function tick() {
    clearTimeout(S.timer);
    const gen = S.gen, seq = ++S.seq;
    checkDay();
    if (Universe.stale()) Controls.loadDirectory();
    Market.retry(MarketTabs.needsRatios(S.tab));
    try {
      // A symbol list that failed to load (network down on tab switch) is retried on every poll.
      if (MarketTabs.own(S.tab)) S.syms = MarketTabs.symbols(S.tab);
      if ((S.relist || !S.syms.length) && S.tab !== "watch") { const syms = await symbolsFor(S.tab); if (gen !== S.gen || seq !== S.seq) return; S.syms = syms; S.relist = false; }
      // Alert / portfolio tickers, the open one (tabs that poll only their own rows) and warrants' underlyings ride along in the same poll (not shown as rows unless in S.syms).
      const extra = [...Alerts.symbols(), ...(S.tab === "watch" ? Portfolio.symbols() : []), ...(MarketTabs.own(S.tab) && S.sel ? [S.sel] : []), ...(S.pin ? [S.pin] : [])];
      const want = withBases([...S.syms, ...extra]);
      const [qs, idx] = await Promise.all([want.length ? Feed.quotes(want) : [], Feed.indices()]);
      if (gen !== S.gen || seq !== S.seq) return;
      const qMap = new Map(qs.map(q => [q.sym, q])), todayIso = QuoteModel.vnIso();
      // Opened while this poll was on its way: not in its reply yet.
      if (S.pin && !qMap.has(S.pin) && S.selQuote?.sym === S.pin) qMap.set(S.pin, S.selQuote);
      const vn30 = idx.find(x => x.name === "VN30");
      for (const q of qs) {
        if (q.fut) {
          if (vn30 && vn30.value) q.fut.basis = (q.last || q.ref) - vn30.value;
          q.fut.tradeDays = DerivMath.daysLeft(q.fut.mature, todayIso).tradeDays;
        }
      }
      decorateCw(qs);
      BondInfo.decorate(qs);
      Object.assign(S, { quotes: qMap, at: new Date(), error: false, loading: false });
      S.missing = S.tab === "watch" ? S.syms.filter(s => !S.quotes.has(s)) : [];
      IndexStrip.render(idx, { tab: S.tab, quotes: S.syms.map(s => qMap.get(s)).filter(Boolean) });
      checkAlerts(S.quotes);
      const by = BoardCols.activeSort(BoardView.getSort(), viewOpts()), first = BoardCols.sortQuotes(visibleQuotes(), by.key, by.dir)[0];
      if (S.quotes.has(S.sel) && !S.trades) select(S.sel, false);
      else if (!S.quotes.has(S.sel) && first) select(first.sym, false);
      draw();
      PortfolioDlg.live();
      refreshTrades();
      ChartCtl.onQuote(S.quotes.get(S.sel));
      DetailTabs.onQuote(S.quotes.get(S.sel));
    } catch (e) {
      if (gen !== S.gen || seq !== S.seq) return;
      console.warn("tick - poll VPS datafeed fail", e);
      Object.assign(S, { error: true, loading: false });
      if (!S.quotes.size) BoardView.message(T("Không tải được dữ liệu từ VPS. Kiểm tra kết nối mạng — tool sẽ tự thử lại."));
    }
    Controls.status();
    schedule();
  }

  // Alerts fire only while prices are live (session or lunch break): pre-open / evening / weekend quotes are yesterday's.
  function checkAlerts(quotes) {
    const ph = QuoteModel.phase();
    if (QuoteModel.isLive(ph) || ph === "break") AlertsUI.onHits(Alerts.check(quotes), quotes);
  }
  // Hidden page or paused refresh: no board redraws, but alert tickers are still polled every 60 s so notifications can fire.
  async function alertTick() {
    try { const qs = await Feed.quotes(Alerts.symbols()); checkAlerts(new Map(qs.map(q => [q.sym, q]))); }
    catch (e) { console.warn("alertTick - poll alert tickers fail", e); }
    schedule();
  }

  function schedule() {
    clearTimeout(S.timer);
    if (document.hidden || opts.rate === "off") { if (Alerts.symbols().length) S.timer = setTimeout(alertTick, 60000); return; }
    // Whole-market tabs poll ~1,500 quotes (≈1.5 MB) → at most every 30 s.
    const ms = Math.max((+opts.rate || 5) * 1000, QuoteModel.isLive(QuoteModel.phase()) ? 0 : 60000, MarketTabs.is(S.tab) ? 30000 : 0);
    S.timer = setTimeout(tick, ms);
  }

  function visibleQuotes() {
    let all = S.syms.map(s => S.quotes.get(s)).filter(Boolean);
    if (S.tab === "CW") {
      if (cwFilter.und) all = all.filter(q => q.cw?.underlying === cwFilter.und);
      if (cwFilter.iss) all = all.filter(q => q.cw?.issuer === cwFilter.iss);
    }
    // Most bonds have no trade for days: the active ones (matched + put-through) first unless the viewer sorts.
    if (S.tab === "BOND") PtView.decorateBonds(all), all.sort((a, b) => b.val + (b.ptVal || 0) - a.val - (a.ptVal || 0) || a.sym.localeCompare(b.sym));
    const toks = filterText.toUpperCase().split(/[\s,;|]+/).filter(Boolean);
    return toks.length ? all.filter(q => toks.some(t => q.sym.startsWith(t))) : all;
  }

  function renderCwBar() {
    const bar = $("cwFilter");
    if (!bar) return;
    const onCw = S.tab === "CW" && !MarketTabs.is(S.tab);
    bar.hidden = !onCw;
    if (!onCw) { bar.innerHTML = cwHtml = ""; return; }
    if (MarketTabs.choosing(bar)) return;
    const all = S.syms.map(s => S.quotes.get(s)).filter(q => q && q.cw);
    const unds = [...new Set(all.map(q => q.cw.underlying).filter(Boolean))].sort();
    const isss = [...new Set(all.map(q => q.cw.issuer).filter(Boolean))].sort();
    const opt = (list, cur, any) => `<option value="">${Dom.esc(any)}</option>` + list.map(v => `<option value="${Dom.esc(v)}"${v === cur ? " selected" : ""}>${Dom.esc(v)}</option>`).join("");
    const html = `<label class="chk">${Dom.esc(T("CK cơ sở"))} <select data-cwf="und">${opt(unds, cwFilter.und, T("Tất cả"))}</select></label>`
      + (isss.length ? `<label class="chk">${Dom.esc(T("Tổ chức PH"))} <select data-cwf="iss">${opt(isss, cwFilter.iss, T("Tất cả"))}</select></label>` : "")
      + ((cwFilter.und || cwFilter.iss) ? `<button data-cwf="reset">${Dom.esc(T("Xoá lọc"))}</button>` : "");
    if (html === cwHtml) return;
    const on = bar.contains(document.activeElement) && document.activeElement.dataset.cwf;
    bar.innerHTML = cwHtml = html;
    if (on) (bar.querySelector(`[data-cwf="${on}"]`) || bar.querySelector("select")).focus({ preventScroll: true });
  }

  function renderSummary(list) {
    const el = $("boardSummary");
    if (!el) return;
    if (!list.length || MarketTabs.is(S.tab)) { el.innerHTML = ""; return; }
    let up = 0, down = 0, same = 0, val = 0, pt = 0, fNet = 0;
    for (const q of list) {
      if (q.last) { if (q.chg > 0) up++; else if (q.chg < 0) down++; else same++; }
      val += q.val || 0;
      if (S.tab === "BOND") pt += q.ptVal || 0;
      if (!q.fut) fNet += Mkt.foreignNet(q) / 1e9;
    }
    const bn = v => Fmt.en(v, v >= 100 ? 0 : v >= 1 ? 1 : 3), noPt = S.tab === "BOND" && PtStore.failed() && !PtStore.bonds();
    el.innerHTML = `<span class="up">▲${up}</span> <span class="ref">■${same}</span> <span class="down">▼${down}</span>`
      + (val > 0 ? ` · ${Dom.esc(T("GTGD {v} tỷ", { v: bn(val) }))}` : "")
      + (pt > 0 ? ` · ${Dom.esc(T("Thoả thuận {v} tỷ", { v: bn(pt) }))}` : noPt ? ` · <span class="bad">${Dom.esc(T("Thoả thuận: không tải được"))}</span>` : "")
      + (Math.abs(fNet) >= 0.05 ? ` · <span class="${fNet > 0 ? "up" : "down"}">${Dom.esc(T("NN {v} tỷ", { v: Fmt.signed(fNet, 1) }))}</span>` : "");
  }

  function draw(force = false) {
    Portfolio.renderBanner(S.quotes);
    renderCwBar();
    if (MarketTabs.is(S.tab)) { const qs = S.syms.map(s => S.quotes.get(s)).filter(Boolean); MarketTabs.render(S.tab, qs); Controls.count(qs.length, S.syms.length); renderSummary([]); renderDetail(); return; }
    const list = visibleQuotes();
    Notes.decorate(list);
    Portfolio.decorate(list);
    if (list.length) BoardView.render(list, viewOpts(), force, S.tab === "watch");
    else if (!S.loading && S.tab === "watch" && !S.syms.length) BoardView.message(T("Danh mục trống — gõ mã vào ô “Lọc / thêm mã” rồi bấm ★ Thêm."));
    else if (!S.loading && S.quotes.size) BoardView.message(T("Không có mã khớp bộ lọc “{q}”.", { q: filterText }));
    else if (!S.loading && !S.error) BoardView.message(T("Không có mã nào."));
    Controls.count(list.length, S.syms.length);
    renderSummary(list);
    renderDetail();
  }

  function renderDetail() {
    const q = S.quotes.get(S.sel) || S.selQuote;
    if (q) S.selQuote = q;
    const t = S.trades && S.trades.sym === S.sel ? S.trades : null;
    DetailView.render({ q, name: q ? Universe.name(q.sym, I18n.lang) : "", watched: !!q && Watch.has(q.sym), unit: q && QuoteModel.lotOf(q) === 1 ? "" : opts.unit,
      trades: t && t.list, tradeState: t ? t.state : "loading" });
  }

  function select(sym, fromUser) {
    if (fromUser) S.pin = "";
    if (sym !== S.sel || !S.trades) { S.sel = sym; S.selQuote = S.quotes.get(sym) || null; loadTrades(sym); }
    BoardView.select(sym);
    renderDetail();
    ChartCtl.setSymbol(sym);
    DetailTabs.setSymbol(sym);
    DetailTabs.onQuote(S.quotes.get(sym));
    if (fromUser) PhoneLayout.show(1);
  }

  async function loadTrades(sym) {
    const keep = S.trades && S.trades.sym === sym && S.trades.list;
    S.trades = { sym, list: keep || null, state: keep ? "ok" : "loading", at: Date.now(), totVol: S.quotes.get(sym)?.totVol || 0 };
    renderDetail();
    try {
      const list = await Feed.trades(sym);
      if (S.trades?.sym !== sym) return;
      Object.assign(S.trades, { list, state: "ok" });
    } catch (e) {
      console.warn("loadTrades - get match history fail", sym, e);
      if (S.trades?.sym !== sym) return;
      S.trades.state = S.trades.list ? "ok" : "error";
    }
    renderDetail();
  }

  // Match history is large → reload only when the matched volume moved and the last load is ≥ 60 s old (≈3.5 MB for a liquid ticker).
  function refreshTrades() {
    const q = S.quotes.get(S.sel), t = S.trades;
    if (q && t && t.sym === S.sel && t.state !== "loading" && q.totVol !== t.totVol && Date.now() - t.at > 60000) loadTrades(S.sel);
  }

  function onWatchChange() {
    BoardView.refreshStars();
    if (S.tab === "watch") {
      S.syms = Watch.all();
      if (S.syms.some(s => !S.quotes.has(s))) { BoardView.message(T("Đang tải danh sách mã…")); tick(); } else { S.missing = []; draw(); }
    } else renderDetail();
    Controls.status();
    if (!Watch.saved()) Portfolio.sayFail("storage");
  }

  // Demo / share link / ?data=: { tab?, watch?, opts?, sort?, sym?, bad?, error? }.
  function applyIncoming(res) {
    if (!res) return false;
    if (res.error) { Controls.say("bad", "Link chia sẻ hoặc mẫu không hợp lệ — giữ nguyên danh mục hiện tại."); return false; }
    // The refresh rate is the viewer's own choice: a paused sender must not pause them.
    if (res.opts) { const { rate, ...shared } = res.opts; setOpts(Controls.writeOpts(shared), false); }
    if (res.sort) BoardView.setSort(res.sort);
    if (res.chart) ChartCtl.set(res.chart);
    if (res.fin) { FinView.set(res.fin); DetailTabs.reload("finance"); }
    if (res.dtab) DetailTabs.show(res.dtab);
    if (res.watch) Watch.replace(res.watch);
    S.bad = res.bad || [];
    if (res.sym) { S.sel = res.sym; S.selQuote = null; S.trades = null; }
    setTab(res.tab || (res.watch ? "watch" : S.tab));
    if (res.sym) { S.pin = res.sym; PhoneLayout.show(1); }
    return true;
  }

  function setOpts(o, redraw = true) {
    opts = o;
    Prefs.set("opts", o);
    if (redraw) { draw(true); schedule(); }
  }

  const setFilter = Dom.debounce(v => { filterText = v; draw(); }, 150);
  const payload = () => ({ tab: S.tab, watch: Watch.all(), opts, sort: BoardView.getSort(), sym: S.sel, chart: ChartCtl.get(), dtab: DetailTabs.get(), fin: FinView.get() });

  Watch.onChange(onWatchChange);
  BondInfo.onChange(() => { BondInfo.decorate([...new Set([...S.quotes.values(), S.selQuote])]); draw(); });
  PtStore.onChange(() => { if (S.tab === "BOND" && !S.loading) draw(); });
  // The first alert starts the 60 s check while the refresh is paused.
  Alerts.onChange(() => { if (opts.rate === "off") { schedule(); Controls.status(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && opts.rate !== "off" && !(S.loading && !S.syms.length)) tick(); else schedule(); });

  // Open any listed ticker in the detail pane even if it is not in the current board tab.
  async function selectAny(sym) {
    if (!WatchParse.isSymbol(sym)) return;
    if (!S.quotes.has(sym)) {
      try {
        const qs = await Feed.quotes(withBases([sym])), q = qs.find(x => x.sym === sym);
        decorateCw(qs);
        if (q) { BondInfo.decorate([q]); S.quotes.set(q.sym, q); S.selQuote = q; }
      } catch (e) { console.warn("Board.selectAny - fetch quote fail", sym, e); }
    }
    select(sym, true);
    // Stays open although the tab's polls do not ask for it.
    S.pin = sym;
  }

  function setCwFilter(k, v) {
    if (k === "reset") cwFilter = { und: "", iss: "" };
    else if (k === "und" || k === "iss") cwFilter[k] = v;
    draw(true);
  }

  return { TABS, MORE, TAB_IDS, validTab, state: () => S, getOpts: viewOpts, setTab, tick, schedule, draw, select, selectAny, loadTrades, renderDetail, applyIncoming, setOpts, setFilter, setCwFilter, payload, setBad: b => { S.bad = b; } };
})();
