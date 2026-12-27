// "Thị trường" / "Bộ lọc" / "Dòng tiền" / "Mùa BCTC" / "Sức mạnh" tabs: swap the price table for the market view, start the whole-market loads, route clicks and inputs.
const MarketTabs = (() => {
  const SPECIAL = new Set(["market", "screener", "flows", "earnings", "strength"]);
  // These views name the few tickers they show; the other two need quotes of the whole market.
  const OWN = { flows: FlowsView, earnings: EarnView, strength: StrengthView };
  let tab = "", quotes = [], asked = null;
  const is = t => SPECIAL.has(t);
  const view = () => $("marketView");

  // Redrawing replaces the focused button / select and the scrolled tables → put focus and scroll positions back.
  function keepFocus(draw) {
    const left = view().querySelector(".fscroll")?.scrollLeft, top = view().querySelector(".rs-table")?.scrollTop;
    const a = view().contains(document.activeElement) ? document.activeElement : null, k = a && ["fl", "er", "rs", "ixv"].find(n => a.dataset[n]), v = a?.dataset.v;
    draw();
    if (left) { const box = view().querySelector(".fscroll"); if (box) box.scrollLeft = left; }
    if (top) { const box = view().querySelector(".rs-table"); if (box) box.scrollTop = top; }
    if (k) (view().querySelector(`[data-${k}="${CSS.escape(a.dataset[k])}"]${v === undefined ? "" : `[data-v="${CSS.escape(v)}"]`}`) || (a.dataset.rs === "breadth" && view().querySelector("[data-rs=breadth]")) || null)?.focus({ preventScroll: true });
  }

  const rebuild = () => { keepFocus(rebuildNow); pollNew(); };
  // Late data (sectors, P/E, ★ list) can bring tickers on screen that the last poll did not ask for; P/E arrives in steps, so wait for the last one.
  function pollNew(force = false) {
    if (OWN[tab] && asked && (force || !Market.progress()) && OWN[tab].symbols().some(s => !asked.has(s))) Board.tick();
  }
  const symbols = t => { const list = OWN[t].symbols(); asked = new Set(list); return list; };
  const sameRows = () => { const now = new Set(OWN[tab].symbols()); return !!asked && now.size === asked.size && [...now].every(s => asked.has(s)); };
  // A background redraw would close a dropdown the user is choosing from (:open is missing in older browsers).
  const choosing = (root = view()) => { try { return !!root.querySelector("select:open"); } catch { return false; } };
  function rebuildNow() {
    if (!tab) return;
    if (tab === "screener") { view().innerHTML = ScreenView.form(I18n.lang); ScreenView.results(quotes); }
    else if (OWN[tab]) view().innerHTML = OWN[tab].html(quotes);
    else view().innerHTML = MarketView.html(quotes, I18n.lang);
  }

  const whole = t => is(t) && !OWN[t];
  function show(t) {
    // Quotes of a few tickers must not stand in for the whole market.
    if (!whole(tab) || !whole(t)) quotes = [];
    tab = is(t) ? t : "";
    asked = null;
    $("boardBox").hidden = !!tab;
    view().hidden = !tab;
    if (!tab) return;
    if (tab === "flows") { rebuild(); return; }
    if (tab === "market") IndexVal.load();
    Market.sectorsLoad().then(rebuild, err => console.warn("MarketTabs.show - load sectors fail", err));
    if (tab === "strength") { rebuild(); return; }
    Market.ratiosAll().catch(err => { console.warn("MarketTabs.show - load market ratios fail", err); Controls.say("bad", "Không tải được chỉ số toàn thị trường từ VNDirect. Thử lại sau."); });
    rebuild();
  }

  function render(t, qs) {
    quotes = qs;
    if (t !== tab) return;
    if (tab === "screener") ScreenView.results(qs); else if (!choosing()) rebuild();
  }

  function init() {
    view().addEventListener("click", e => {
      const el = e.target.closest("button, th, [data-sym], [data-tab]");
      if (!el) return;
      if (tab === "screener") {
        const r = ScreenView.act(el, "click");
        if (r === "form") rebuild(); else if (r === "results") ScreenView.results();
        if (r || el.closest("button")) return;
      } else if (OWN[tab]) {
        if (el.closest("button")) { OWN[tab].act(el); return; }
      } else if (PicksView.act(el, "click") || IndexVal.act(el) || MarketView.act(el)) { rebuild(); return; }
      if (el.dataset.tab) { Board.setBad([]); Board.setTab(el.dataset.tab); return; }
      const row = el.closest("[data-sym]");
      if (row) Board.select(row.dataset.sym, true);
      if (row?.dataset.dtabGo) DetailTabs.show(row.dataset.dtabGo);
    });
    view().addEventListener("change", e => {
      if (OWN[tab]) { OWN[tab].act(e.target); return; }
      if (tab === "market") { if (PicksView.act(e.target, "change")) rebuild(); return; }
      if (tab !== "screener") return;
      const r = ScreenView.act(e.target, "change");
      if (r === "form") rebuild(); else if (r === "results") ScreenView.results();
    });
    Market.onChange(() => {
      if (tab === "screener" && Market.sectors() && !view().querySelector('[data-scr="sector"] option:not([value=""])')) rebuild();
      else if (tab) render(tab, quotes);
    });
    IndexVal.onChange(() => { if (tab === "market") render(tab, quotes); });
    PicksView.onChange(() => { if (tab === "market") render(tab, quotes); });
    view().addEventListener("toggle", e => { if (e.target.matches("[data-er-box]")) EarnView.setOpen(e.target.open); else if (e.target.matches("[data-rs-box]")) StrengthView.setOpen(e.target.open); }, true);
    for (const type of ["pointermove", "pointerdown", "pointerleave"]) view().addEventListener(type, ev => { if (tab === "strength" && !(type === "pointerleave" && ev.pointerType === "touch")) StrengthView.hover(ev); });
    for (const [id, v] of Object.entries(OWN)) v.onChange(() => { if (tab === id) { if (!choosing()) keepFocus(rebuildNow); if (!sameRows()) Board.tick(); } });
    I18n.onChange(rebuild);
    Watch.onChange(() => { if (tab === "screener") ScreenView.results(); else if (tab === "earnings" || tab === "strength") { keepFocus(rebuildNow); pollNew(true); } });
  }

  return { choosing, init, show, render, rebuild, is, own: t => Object.hasOwn(OWN, t), needsRatios: t => whole(t) || t === "earnings", symbols };
})();
