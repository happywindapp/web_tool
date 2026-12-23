// "Sổ lệnh" tab: Binance depth chart SVG + top 15 order book (whale wall highlights, spread, imbalance) + realtime trades with size filter & session CVD.
const BookView = (() => {
  const LV = 15, KEEP = 200, FILTERS = [0, 10e3, 50e3, 100e3];
  let sym = "", pair = "", book = null, trades = [], unsubs = [], timer = 0, seq = 0, minUsd = 0, cvdBuy = 0, cvdSell = 0, wired = false;
  const e = s => Dom.esc(s ?? "");

  function depthSvg(bids, asks) {
    if (!bids.length || !asks.length) return "";
    const W = 400, H = 96, pad = 4;
    let cb = 0, ca = 0;
    const bp = bids.map(([p, q]) => [p, cb += p * q]).reverse();
    const ap = asks.map(([p, q]) => [p, ca += p * q]);
    const minP = bp[0][0], maxP = ap.at(-1)[0], maxV = Math.max(cb, ca, 1), span = maxP - minP || 1;
    const x = p => (pad + (p - minP) / span * (W - pad * 2)).toFixed(1);
    const y = v => (H - pad - v / maxV * (H - pad * 2)).toFixed(1);
    const bPts = `${x(bp[0][0])},${H - pad} ` + bp.map(([p, v]) => `${x(p)},${y(v)}`).join(" ") + ` ${x(bp.at(-1)[0])},${H - pad}`;
    const aPts = `${x(ap[0][0])},${H - pad} ` + ap.map(([p, v]) => `${x(p)},${y(v)}`).join(" ") + ` ${x(ap.at(-1)[0])},${H - pad}`;
    return `<svg viewBox="0 0 ${W} ${H}" class="depth-svg" role="img"><title>${e(T("Biểu đồ độ sâu sổ lệnh (20 mức)"))}</title>`
      + `<polygon points="${bPts}" fill="var(--up,#22c55e)" fill-opacity=".22" stroke="var(--up,#22c55e)" stroke-width="1.5"/>`
      + `<polygon points="${aPts}" fill="var(--down,#ef4444)" fill-opacity=".22" stroke="var(--down,#ef4444)" stroke-width="1.5"/>`
      + `<text x="6" y="13" class="d-lbl">${e(Fmt.price(minP))}</text><text x="${W - 6}" y="13" text-anchor="end" class="d-lbl">${e(Fmt.price(maxP))}</text>`
      + `<text x="${W / 2}" y="13" text-anchor="middle" class="d-lbl">${e(Fmt.moneyBig(maxV))}</text></svg>`;
  }

  function bookHtml() {
    if (!book || !book.bids.length || !book.asks.length) return `<p class="pad muted">${e(T("Đang tải sổ lệnh…"))}</p>`;
    const asks = book.asks.slice(0, LV), bids = book.bids.slice(0, LV);
    const avgVal = [...asks, ...bids].reduce((t, [p, q]) => t + p * q, 0) / Math.max(1, asks.length + bids.length);
    const wallCut = avgVal * 3;
    const cum = list => { let t = 0; return list.map(([p, q]) => (t += q, [p, q, t, p * q >= wallCut])); };
    const ca = cum(asks), cb = cum(bids), max = Math.max(ca.at(-1)[2], cb.at(-1)[2]);
    const row = (side, [p, q, c, wall]) => `<tr class="${side}${wall ? " wall" : ""}"${wall ? ` title="${e(T("Tường lệnh lớn (≥ 3× trung bình)"))} "` : ""}><td class="${side === "a" ? "down" : "up"}">${e(Fmt.price(p))}${wall ? " 🧱" : ""}</td><td>${e(Fmt.qty(q))}</td><td>${e(Fmt.moneyBig(p * q))}</td>`
      + `<td class="bk-bar"><i class="${side}" style="width:${(c / max * 100).toFixed(1)}%"></i></td></tr>`;
    const bidV = bids.reduce((t, [p, q]) => t + p * q, 0), askV = asks.reduce((t, [p, q]) => t + p * q, 0), imb = bidV + askV ? (bidV - askV) / (bidV + askV) * 100 : 0;
    const spread = asks[0][0] - bids[0][0], mid = (asks[0][0] + bids[0][0]) / 2;
    return depthSvg(book.bids.slice(0, 20), book.asks.slice(0, 20))
      + `<table class="dtable book"><thead><tr><th>${e(T("Giá"))}</th><th>${e(T("Số lượng"))}</th><th>${e(T("Giá trị"))}</th><th>${e(T("Luỹ kế"))}</th></tr></thead><tbody>`
      + ca.slice().reverse().map(r => row("a", r)).join("")
      + `<tr class="spread"><td colspan="4">${e(T("Chênh lệch {s} ({p}%)", { s: Fmt.price(spread), p: Fmt.en(spread / mid * 100, 4) }))}</td></tr>`
      + cb.map(r => row("b", r)).join("") + `</tbody></table>`
      + `<div class="sides"><span class="up">${e(T("Bên mua {v}", { v: Fmt.moneyBig(bidV) }))}</span><span class="${Fmt.tone(imb)}">${e(T("Lệch {p}", { p: Fmt.pct(imb, 1) }))}</span><span class="down">${e(T("Bên bán {v}", { v: Fmt.moneyBig(askV) }))}</span>`
      + `<div class="sbar"><i class="up" style="width:${(bidV / (bidV + askV) * 100).toFixed(1)}%"></i><i class="down" style="flex:1"></i></div></div>`;
  }

  function tradesHtml() {
    if (!trades.length) return "";
    const shown = minUsd ? trades.filter(t => t.p * t.q >= minUsd) : trades;
    const buy = trades.filter(t => t.buy).reduce((s, t) => s + t.p * t.q, 0), all = trades.reduce((s, t) => s + t.p * t.q, 0);
    const cvd = cvdBuy - cvdSell, fmtT = t => new Date(t).toLocaleTimeString(I18n.lang, { hour12: false });
    const fltBtns = FILTERS.map(f => `<button data-bf="${f}"${f === minUsd ? ' class="on"' : ""}>${f ? "≥$" + Fmt.big(f) : e(T("Tất cả"))}</button>`).join("");
    return `<div class="dsec"><b>${e(T("Khớp lệnh gần nhất"))}</b><span class="seg">${fltBtns}</span></div>`
      + `<div class="sides"><span class="muted">${e(T("Mua chủ động {p}% giá trị", { p: Fmt.en(all ? buy / all * 100 : 0, 0) }))}</span>`
      + `<span>CVD: <b class="${Fmt.tone(cvd)}">${(cvd >= 0 ? "+" : "-") + e(Fmt.moneyBig(Math.abs(cvd)))}</b> <button data-bf="resetCvd" title="${e(T("Đặt lại CVD phiên"))}">↺</button></span></div>`
      + (shown.length ? `<table class="dtable trades"><thead><tr><th>${e(T("Giờ"))}</th><th>${e(T("Giá"))}</th><th>${e(T("Số lượng"))}</th><th>${e(T("Giá trị"))}</th></tr></thead><tbody>`
        + shown.slice(0, 40).map(t => `<tr${t.p * t.q >= 50e3 ? ' class="wall"' : ""}><td class="muted">${e(fmtT(t.t))}</td><td class="${t.buy ? "up" : "down"}">${e(Fmt.price(t.p))}</td><td>${e(Fmt.qty(t.q))}</td><td>${e(Fmt.moneyBig(t.p * t.q))}</td></tr>`).join("") + `</tbody></table>`
        : `<p class="muted pad">${e(T("Chưa có lệnh khớp nào đạt ngưỡng này."))}</p>`);
  }

  function paint() { timer = 0; const el = $("dBook"); if (el && pair) el.innerHTML = bookHtml() + tradesHtml() + `<p class="src muted">${e(T("Nguồn: Binance {p}, cập nhật mỗi giây", { p: pair }))}</p>`; }
  const later = () => { if (!timer) timer = setTimeout(paint, 500); };

  function wire() {
    if (wired) return; wired = true;
    $("dBook").addEventListener("click", ev => {
      const b = ev.target.closest("[data-bf]");
      if (!b) return;
      if (b.dataset.bf === "resetCvd") { cvdBuy = cvdSell = 0; paint(); return; }
      minUsd = +b.dataset.bf || 0; paint();
    });
  }

  async function open(s) {
    wire(); close();
    sym = s; pair = Coins.pair(s) || ""; book = null; trades = []; cvdBuy = cvdSell = 0;
    const my = ++seq;
    if (!pair) { $("dBook").innerHTML = `<p class="pad muted">${e(T("Coin này không có cặp USDT trên Binance nên không có sổ lệnh."))}</p>`; return; }
    paint();
    const lp = pair.toLowerCase();
    unsubs = [Live.sub(`${lp}@depth20@1000ms`, d => { if (d && d.bids) { book = { bids: d.bids.map(([p, q]) => [+p, +q]), asks: d.asks.map(([p, q]) => [+p, +q]) }; later(); } }),
      Live.sub(`${lp}@aggTrade`, d => {
        if (!d || !d.p) return;
        const tr = Spot.trade(d), v = tr.p * tr.q;
        if (tr.buy) cvdBuy += v; else cvdSell += v;
        trades.unshift(tr); if (trades.length > KEEP) trades.length = KEEP; later();
      })];
    try {
      const [b, t] = await Promise.all([Spot.depth(pair, 20), Spot.trades(pair, 50)]);
      if (my !== seq) return;
      if (!book) book = b;
      if (!trades.length) { trades = t; for (const tr of t) { if (tr.buy) cvdBuy += tr.p * tr.q; else cvdSell += tr.p * tr.q; } }
      paint();
    } catch (err) {
      if (my !== seq) return;
      console.warn("BookView.open - load depth fail", pair, err.message);
      $("dBook").innerHTML = `<div class="errbox">${e(T("Không tải được sổ lệnh từ Binance."))}</div>`;
    }
  }

  function close() { seq++; unsubs.forEach(u => u()); unsubs = []; clearTimeout(timer); timer = 0; pair = ""; }

  return { open, close };
})();
