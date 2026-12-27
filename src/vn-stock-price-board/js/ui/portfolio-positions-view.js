// Portfolio holdings & realtime P&L (computed from LedgerStore): store access, watchlist summary banner and the inline editor of the detail pane (dialog: PortfolioDlg).
const Portfolio = (() => {
  const PALETTE = ["#0ea5e9", "#22c55e", "#f59e0b", "#a855f7", "#ec4899", "#14b8a6", "#64748b"];
  let all = {}, from = null, fromDay = "";
  let netFee = Prefs.get("posNetFee", true) !== false;
  let allocMode = Prefs.get("posAlloc", "sym") === "sec" ? "sec" : "sym";
  const e = s => Dom.esc(s ?? "");
  const FAIL = {
    invalid: "Nhập mã hợp lệ, số lượng > 0 và giá vốn > 0.",
    trades: "{s} đã có lệnh mua/bán trong sổ giao dịch — hãy sửa từng lệnh trong mục Sổ lệnh.",
    oversell: "Không lưu được: sổ của {s} sẽ có lệnh bán nhiều hơn số đang giữ.",
    full: "Sổ giao dịch đã đầy (tối đa 5.000 dòng).",
    locked: "Không đọc được sổ giao dịch đã lưu (hỏng hoặc do bản mới hơn ghi) — tool giữ nguyên và không ghi đè.",
    storage: "Trình duyệt không cho lưu — thay đổi chỉ còn tới khi đóng trang. Hãy xuất danh mục ra file.",
  };
  const sayFail = (code, sym) => Controls.say("bad", FAIL[code], { s: sym });

  // Open holdings of the replayed ledger; rebuilt only when the ledger changes (the board reads this on every poll).
  function held() {
    const r = LedgerStore.replay(), day = PtStore.session();
    if (r !== from || day !== fromDay) {
      from = r; fromDay = day;
      const fresh = Ledger.boughtOn(LedgerStore.all(), day);
      all = Object.fromEntries(Object.entries(r).filter(([, s]) => s.qty > 0)
        .map(([sym, s]) => [sym, { qty: s.qty, avgCost: Math.round(s.avgCost * 1000) / 1000, cost: s.cost, ...(fresh[sym] ? { fresh: fresh[sym] } : {}) }]));
    }
    return all;
  }
  const get = sym => held()[sym] || null;
  const symbols = () => Object.keys(held());
  const entries = () => Object.fromEntries(Object.entries(held()).filter(([, p]) => p.avgCost > 0).map(([s, p]) => [s, { qty: p.qty, avgCost: p.avgCost }]));
  const count = () => symbols().length;

  // Quick form = the ticker's opening balance; returns "" or a FAIL code.
  function set(sym, qty, avgCost) {
    const p = PortfolioMath.clean({ [sym]: { qty, avgCost } })[sym];
    if (!p) return "invalid";
    let trades = false;
    const code = LedgerStore.update(es => {
      const mine = es.filter(x => x.sym === sym);
      trades = mine.some(x => x.type !== "OPEN");
      return trades ? es : [...es.filter(x => x.sym !== sym), { ...LedgerMerge.opening(sym, p.qty, p.avgCost, mine[0]?.date), ...(mine[0]?.since ? { since: mine[0].since } : {}) }];
    });
    if (!trades && (!code || code === "storage")) LedgerView.forget(sym);
    return code || (trades ? "trades" : "");
  }
  function remove(sym) {
    const mine = LedgerStore.of(sym);
    // null = the user kept the trades.
    if (!mine.length || (mine.some(x => x.type !== "OPEN") && !confirm(T("Xoá cả {n} dòng sổ giao dịch của {s}?", { n: mine.length, s: sym })))) return null;
    const code = LedgerStore.update(es => es.filter(x => x.sym !== sym));
    if (!code || code === "storage") LedgerView.forget(sym);
    return code;
  }

  function decorate(quotes) {
    const own = held();
    for (const q of quotes) q.pos = own[q.sym] ? PortfolioMath.evalOne(own[q.sym], q, { netFee }) : null;
  }

  const fmtVnd = v => {
    const a = Math.abs(v), s = v < 0 ? "-" : "";
    if (a >= 1e9) return s + Fmt.en(a / 1e9, 2) + " " + T("tỷ");
    if (a >= 1e6) return s + Fmt.en(a / 1e6, 1) + " " + T("tr");
    return s + Fmt.en(a, 0) + " đ";
  };
  const fmtSignedVnd = v => (v > 0 ? "+" : "") + fmtVnd(v);
  const tone = v => v > 0 ? "up" : v < 0 ? "down" : "ref";

  function allocBar(sum) {
    if (!sum.totalMarket) return "";
    const sec = Market.sectors();
    const segs = allocMode === "sec"
      ? sum.bySector.map(x => ({ label: x.code === "other" ? T("Khác") : Market.sectorName(x.code, I18n.lang), w: x.weight }))
      : sum.items.map(x => ({ label: x.sym, w: x.weight }));
    const top = segs.slice(0, 6);
    const rest = segs.slice(6).reduce((s, x) => s + x.w, 0);
    if (rest > 0.1) top.push({ label: T("Khác"), w: rest });
    const bar = top.map((x, i) => `<i style="width:${x.w.toFixed(1)}%;background:${PALETTE[i % PALETTE.length]}" title="${e(x.label)} ${Fmt.en(x.w, 1)}%"></i>`).join("");
    const leg = top.map((x, i) => `<span><em style="background:${PALETTE[i % PALETTE.length]}"></em>${e(x.label)} ${Fmt.en(x.w, 1)}%</span>`).join("");
    return `<div class="pos-abar">${bar}</div><div class="pos-aleg">${leg}`
      + (sec ? `<button type="button" class="pos-mode" data-pos="alloc">${e(allocMode === "sec" ? T("Theo mã") : T("Theo ngành"))}</button>` : "") + `</div>`;
  }

  // Tickers without a price are valued at cost; when that is all of them, profit and today's change are unknown, not zero.
  const priced = sum => sum.items.some(x => x.hasQuote);
  const noPriceHtml = sum => { const list = sum.items.filter(x => !x.hasQuote).map(x => x.sym); return list.length ? `<p class="warn pad">${e(T("Chưa có giá của {list} nên các mã này đang tạm tính theo giá vốn.", { list: list.join(", ") }))}</p>` : ""; };

  function renderBanner(quotesMap) {
    const host = $("posBanner");
    if (!host) return;
    const onWatch = Board.state().tab === "watch" && count() > 0;
    host.hidden = !onWatch;
    if (!onWatch) { host.innerHTML = ""; return; }
    const sum = summary(quotesMap), wait = CorpStore.count(), known = priced(sum);
    host.innerHTML = `<div class="pos-sum">`
      + `<div><span>${e(T("Giá trị thị trường"))}</span><b>${known ? e(fmtVnd(sum.totalMarket)) : "–"}</b></div>`
      + `<div><span>${e(T("Tổng giá vốn"))}</span><b>${e(fmtVnd(sum.totalCost))}</b></div>`
      + `<div><span>${e(T("Lãi / Lỗ tạm tính"))}</span>${known ? `<b class="${tone(sum.totalPnl)}">${e(fmtSignedVnd(sum.totalPnl))} (${Fmt.signed(sum.totalPnlPct, 2)}%)</b>` : "<b>–</b>"}</div>`
      + `<div><span>${e(T("Lãi / Lỗ hôm nay"))}</span>${known ? `<b class="${tone(sum.totalDayPnl)}">${e(fmtSignedVnd(sum.totalDayPnl))} (${Fmt.signed(sum.totalDayPnlPct, 2)}%)</b>` : "<b>–</b>"}</div>`
      + `<div class="pos-acts"><label class="chk" title="${e(T("Trừ ước tính phí bán 0,15% + thuế bán 0,1%"))}"><input type="checkbox" data-pos="netFee"${netFee ? " checked" : ""}>${e(T("Trừ phí+thuế bán"))}</label>`
      + (wait ? `<button data-pos="events" class="ca-warn">⚠ ${e(T("{n} sự kiện quyền chờ xác nhận", { n: wait }))}</button>` : "")
      + `<button data-pos="open">💼 ${e(T("Quản lý vị thế"))}</button></div>`
      + `</div>${Board.state().loading ? "" : noPriceHtml(sum)}${allocBar(sum)}`;
  }

  function inlineHtml(sym, q) {
    if (!sym || (q && q.fut)) return "";
    const cur = get(sym), ev = cur ? PortfolioMath.evalOne(cur, q, { netFee }) : null;
    const px = q && (q.last || q.ref), livePx = px ? Fmt.priceOf(q, px) : "";
    return `<div class="dsec"><b>💼 ${e(T("Vị thế nắm giữ của bạn"))}</b>${livePx ? `<button type="button" data-pos-in="usePx" data-px="${e(px)}">${e(T("Dùng giá {p}", { p: livePx }))}</button>` : ""}</div>`
      + `<div class="pos-in pad" data-sym="${e(sym)}">`
      + `<label>${e(q?.bond ? T("Số trái phiếu") : T("Số CP"))} <input type="number" id="posQty" min="0" step="${q?.bond ? 1 : 100}" value="${cur ? cur.qty : ""}"></label>`
      + `<label>${e(T("Giá vốn (nghìn đ)"))} <input type="number" id="posCost" min="0" step="0.05" value="${cur ? cur.avgCost : ""}"></label>`
      + `<button type="button" data-pos-in="save" class="main">${e(T("Lưu"))}</button>`
      + (cur ? `<button type="button" data-pos-in="del">${e(T("Xoá"))}</button>` : "")
      + (ev ? `<div class="pos-in-res">${e(T("GT: {v}", { v: fmtVnd(ev.marketVnd) }))} · <b class="${tone(ev.pnlVnd)}">${e(fmtSignedVnd(ev.pnlVnd))} (${ev.pnlPct == null ? "–" : Fmt.signed(ev.pnlPct, 2) + "%"})</b> · ${e(T("Hôm nay:"))} <span class="${tone(ev.dayPnlVnd)}">${e(fmtSignedVnd(ev.dayPnlVnd))}</span>${CorpView.tag(sym)}</div>` : "")
      + `</div>`;
  }

  // Polls redraw every few seconds: inputs being typed in stay in place, only the texts around them change.
  function renderInline(el, sym, q) {
    const html = inlineHtml(sym, q), old = el.querySelector(".pos-in"), inputs = old && old.dataset.sym === sym ? [...old.querySelectorAll("input")] : [];
    const typing = inputs.some(x => x === document.activeElement || x.value !== x.defaultValue), typed = inputs.map(x => x.value);
    if (!typing || el.lang !== I18n.lang) {
      el.innerHTML = html; el.lang = I18n.lang;
      if (typing) el.querySelectorAll(".pos-in input").forEach((x, i) => { x.value = typed[i]; });
      return;
    }
    const next = document.createElement("div");
    next.innerHTML = html;
    el.querySelector(".dsec").replaceWith(next.querySelector(".dsec"));
    old.querySelector(".pos-in-res")?.remove();
    old.append(...next.querySelectorAll(".pos-in-res"));
  }
  const redrawInline = box => { box?.remove(); Board.renderDetail(); };

  const summary = quotes => { const sec = Market.sectors(); return PortfolioMath.summary(held(), quotes, s => sec?.of.get(s)?.[2], { netFee }); };
  function toggleAlloc() { allocMode = allocMode === "sec" ? "sym" : "sec"; Prefs.set("posAlloc", allocMode); renderBanner(Board.state().quotes); }
  function setNetFee(on) { netFee = on; Prefs.set("posNetFee", on); Board.draw(true); }

  function init() {
    const btn = $("posBtn");
    if (btn) btn.onclick = () => PortfolioDlg.open({ sym: Board.state().sel, view: CorpStore.count() ? "hold" : "" });
    const label = () => { if (btn) { const n = count(); const w = CorpStore.count(); btn.innerHTML = e("💼 " + T("Vị thế") + (n ? ` (${n})` : "")) + (w ? ` <span class="ca-dot" title="${e(T("{n} sự kiện quyền chờ xác nhận", { n: w }))}">${w > 99 ? "99+" : w}</span>` : ""); } };
    PortfolioDlg.init();
    CorpStore.onChange(() => { label(); renderBanner(Board.state().quotes); });
    CorpStore.init();
    LedgerStore.onChange(() => { label(); Board.draw(true); });
    I18n.onChange(() => { label(); renderBanner(Board.state().quotes); });
    $("posBanner")?.addEventListener("click", ev => {
      const b = ev.target.closest("[data-pos]");
      if (!b) return;
      if (b.dataset.pos === "events") PortfolioDlg.open({ view: "hold" });
      if (b.dataset.pos === "open") PortfolioDlg.open({ sym: Board.state().sel });
      if (b.dataset.pos === "alloc") toggleAlloc();
    });
    $("posBanner")?.addEventListener("change", ev => {
      if (ev.target.dataset.pos === "netFee") setNetFee(ev.target.checked);
    });
    $("detail").addEventListener("click", ev => {
      const b = ev.target.closest("[data-pos-in]");
      if (!b) return;
      const box = b.closest(".pos-in"), sym = box?.dataset.sym || Board.state().sel;
      const act = b.dataset.posIn;
      if (act === "usePx") { const el = $("posCost"); if (el) el.value = b.dataset.px; return; }
      if (act === "del") { const code = remove(sym); if (code) sayFail(code, sym); else if (code === "") { redrawInline(box); Controls.say("muted", "Đã xoá vị thế {s}.", { s: sym }); } return; }
      if (act === "save") {
        const qty = +$("posQty").value, cost = +$("posCost").value;
        if (!(qty > 0) || !(cost > 0)) { Controls.say("bad", "Nhập mã hợp lệ, số lượng > 0 và giá vốn > 0."); return; }
        const code = set(sym, qty, cost);
        if (code === "trades") PortfolioDlg.open({ view: "ledger", sym });
        if (code) sayFail(code, sym); else { redrawInline(box); Controls.say("good", "✔ Đã lưu vị thế {s}.", { s: sym }); }
      }
    });
    label();
    const st = LedgerStore.status();
    if (st.locked || st.unsaved) sayFail(st.locked ? "locked" : "storage");
    else if (st.rejected) Controls.say("warn", "Sổ giao dịch có {n} dòng không hợp lệ — chưa tính vào vị thế, vẫn giữ nguyên trong bộ nhớ trình duyệt.", { n: st.rejected });
  }

  return { init, get, set, remove, symbols, entries, count, decorate, renderBanner, renderInline, summary, priced, noPriceHtml, allocBar, toggleAlloc, setNetFee, netFee: () => netFee, sayFail, FAIL, tone, fmtVnd, fmtSignedVnd };
})();
