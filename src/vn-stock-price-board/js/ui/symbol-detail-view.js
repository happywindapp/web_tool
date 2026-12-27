// Detail pane for the selected symbol: price, stats, 3-level order book, intraday chart, Volume-by-Price, whale tape and match history.
const DetailView = (() => {
  let top, facts, position, bottom, minBn = 0, lastState = null;
  const TRADE_ROWS = 150;

  const stat = (label, val, cls = "") => `<div><span>${Dom.esc(T(label))}</span><b class="${cls}">${Dom.esc(val)}</b></div>`;
  const ymd = s => /^\d{8}$/.test(s) ? `${s.slice(6)}/${s.slice(4, 6)}/${s.slice(0, 4)}` : s;

  function stats(q, unit) {
    const p = v => Fmt.priceOf(q, v) || "—", tone = v => QuoteModel.tone(v, q);
    const out = [...(q.bond ? [] : [stat("Trần", p(q.ceil), "ceil"), stat("Sàn", p(q.floor), "floor")]), stat("Tham chiếu", p(q.ref), "ref"),
      stat("Mở cửa", p(q.open), tone(q.open)), stat("Cao", p(q.high), tone(q.high)), stat("Thấp", p(q.low), tone(q.low)),
      stat("Trung bình", Fmt.price(q.avg) || "—", tone(q.avg)), stat("Tổng KL", Fmt.vol(q.totVol, unit) || "0"),
      stat("NN mua", Fmt.vol(q.fBuy, unit) || "0"), stat("NN bán", Fmt.vol(q.fSell, unit) || "0"), stat("Room NN", Fmt.big(q.room) || "—")];
    if (q.cw) {
      out.push(stat("CK cơ sở", q.cw.underlying || "—"), stat("Giá thực hiện", q.cw.strike ? Fmt.en(q.cw.strike, 2) : "—"),
        stat("Tỷ lệ chuyển đổi", q.cw.ratio || "—"), stat("Ngày GD cuối", ymd(q.cw.lastTrade) || "—"), stat("Ngày đáo hạn", ymd(q.cw.maturity) || "—"));
      if (q.cwCalc) {
        if (q.cwCalc.breakEven) out.push(stat("Điểm hoà vốn", Fmt.price(q.cwCalc.breakEven)));
        if (Number.isFinite(q.cwCalc.premiumPct)) out.push(stat("Độ lệch (Premium)", Fmt.signed(q.cwCalc.premiumPct, 1) + "%", q.cwCalc.premiumPct <= 0 ? "up" : q.cwCalc.premiumPct > 15 ? "down" : ""));
        if (q.cwCalc.moneyness) out.push(stat("Trạng thái", q.cwCalc.moneyness, q.cwCalc.moneyness === "ITM" ? "up" : q.cwCalc.moneyness === "OTM" ? "down" : "ref"));
        if (Number.isFinite(q.cwCalc.gearing)) out.push(stat("Đòn bẩy", Fmt.en(q.cwCalc.gearing, 1) + "×"));
        if (Number.isFinite(q.cwCalc.calDays)) out.push(stat("Còn lại", T("{n} ngày", { n: q.cwCalc.calDays }), q.cwCalc.calDays <= 14 ? "down" : ""));
      }
    }
    if (q.fut) out.push(stat("HĐ mở (OI)", Fmt.en(q.fut.oi)), stat("Basis so với VN30", Number.isFinite(q.fut.basis) ? Fmt.signed(q.fut.basis, 1) : "—", q.fut.basis > 0 ? "up" : q.fut.basis < 0 ? "down" : ""),
      stat("Ngày đáo hạn", q.fut.mature || "—"), ...(Number.isFinite(q.fut.tradeDays) ? [stat("Còn lại", T("{n} phiên", { n: q.fut.tradeDays }))] : []));
    return `<div class="stats">${out.join("")}</div>` + (q.bond ? BondView.html(q) : "");
  }

  function book(q, unit) {
    const max = Math.max(1, ...q.bids.map(l => l.v), ...q.asks.map(l => l.v));
    const bar = (v, side) => `<i class="vbar ${side}" style="width:${Math.round(v / max * 100)}%"></i>`;
    const rows = [0, 1, 2].map(i => {
      const b = q.bids[i], a = q.asks[i];
      return `<tr><td class="bv">${bar(b.v, "b")}<span>${Fmt.vol(b.v, unit)}</span></td><td class="${QuoteModel.tone(b.p, q)}">${Fmt.priceOf(q, b.p)}</td>`
        + `<td class="${QuoteModel.tone(a.p, q)}">${Fmt.priceOf(q, a.p)}</td><td class="av">${bar(a.v, "a")}<span>${Fmt.vol(a.v, unit)}</span></td></tr>`;
    }).join("");
    return `<table class="book"><thead><tr><th>${Dom.esc(T("KL mua"))}</th><th>${Dom.esc(T("Giá mua"))}</th><th>${Dom.esc(T("Giá bán"))}</th><th>${Dom.esc(T("KL bán"))}</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function sides(trades, unit) {
    const s = QuoteModel.tradeSides(trades), tot = s.B + s.S || 1;
    return `<div class="sides"><div class="sbar"><i class="up" style="width:${(s.B / tot * 100).toFixed(1)}%"></i><i class="down" style="width:${(s.S / tot * 100).toFixed(1)}%"></i></div>`
      + `<span class="up">${Dom.esc(T("Mua chủ động {v}", { v: Fmt.vol(s.B, unit) || "0" }))}</span><span class="down">${Dom.esc(T("Bán chủ động {v}", { v: Fmt.vol(s.S, unit) || "0" }))}</span></div>`;
  }

  function volumeProfile(trades, q, unit) {
    const p = TradeAnalysis.profile(trades, q.bond ? 1000 : 100);
    if (!p.levels.length) return "";
    // Keep top 20 levels by volume, then display sorted high → low price for readability.
    const shown = p.levels.length > 20 ? [...p.levels].sort((a, b) => b.total - a.total).slice(0, 20).sort((a, b) => b.price - a.price) : p.levels;
    const max = Math.max(1, ...shown.map(lv => lv.total));
    const rows = shown.map(lv => {
      const tone = QuoteModel.tone(lv.price, q), poc = lv.price === p.poc;
      const bw = (lv.buy / max * 100).toFixed(1), sw = (lv.sell / max * 100).toFixed(1), ow = (lv.other / max * 100).toFixed(1);
      const pct = p.totVol ? (lv.total / p.totVol * 100).toFixed(1) : "0";
      return `<tr${poc ? ' class="vp-poc"' : ""}><td class="${tone}">${Fmt.priceOf(q, lv.price)}${poc ? ' <span class="badge">POC</span>' : ""}</td>`
        + `<td class="vp-bar"><div><i class="up" style="width:${bw}%"></i><i class="down" style="width:${sw}%"></i><i class="ref" style="width:${ow}%"></i></div></td>`
        + `<td>${Fmt.vol(lv.total, unit)} <span class="muted">(${pct}%)</span></td></tr>`;
    }).join("");
    return `<div class="dsec"><b>${Dom.esc(T("Phân bổ KL theo mức giá"))}</b><span class="muted">${Dom.esc(T("POC {p}", { p: Fmt.priceOf(q, p.poc) }))}</span></div>`
      + `<table class="dtable vp-tbl"><tbody>${rows}</tbody></table>`;
  }

  function whaleControls(trades, q, unit) {
    if (q.fut) return { html: "", list: trades };
    const w = TradeAnalysis.whales(trades, minBn, false, QuoteModel.lotOf(q));
    const label = v => v === 0 ? T("Tất cả") : v < 1 ? `≥ ${Math.round(v * 1000)} ${T("tr")}` : `≥ ${v} ${T("tỷ")}`;
    const opts = TradeAnalysis.THRESHOLDS.map(v => `<option value="${v}"${v === minBn ? " selected" : ""}>${Dom.esc(label(v))}</option>`).join("");
    let cmp = "";
    if (minBn > 0) {
      const bar = (name, b) => {
        const tot = b.B + b.S || 1, bp = (b.B / tot * 100).toFixed(0), sp = (b.S / tot * 100).toFixed(0);
        return `<div class="wh-row"><span>${Dom.esc(name)} (${Fmt.en(b.count)} · ${Fmt.en(b.valBn, 1)} ${Dom.esc(T("tỷ"))})</span>`
          + `<div class="sbar"><i class="up" style="width:${bp}%"></i><i class="down" style="width:${sp}%"></i></div>`
          + `<span class="up">${Dom.esc(T("M"))} ${bp}%</span> <span class="down">${Dom.esc(T("B"))} ${sp}%</span></div>`;
      };
      cmp = `<div class="wh-box">${bar(T("Lệnh lớn"), w.big)}${bar(T("Lệnh nhỏ"), w.small)}</div>`;
    }
    const barHtml = `<div class="dsec"><b>${Dom.esc(T("Lịch sử khớp lệnh"))}</b>`
      + `<label class="chk">${Dom.esc(T("Lọc lệnh lớn"))} <select id="dWhale">${opts}</select></label></div>${cmp}`;
    return { html: barHtml, list: w.list };
  }

  function tradeList(trades, q, unit) {
    if (!trades.length) return `<p class="muted pad">${Dom.esc(T("Không có lệnh nào đạt ngưỡng lọc."))}</p>`;
    const k = q.bond ? 1000 : 100;
    const rows = trades.slice(-TRADE_ROWS).reverse().map(t => {
      const tone = QuoteModel.tone(t.price, q), side = t.side === "B" ? T("M") : t.side === "S" ? T("B") : "";
      const val = !q.fut ? TradeAnalysis.valBn(t, false, QuoteModel.lotOf(q)) : 0;
      const big = val >= 1 ? ' class="wh-hi"' : "";
      return `<tr${big}><td>${Dom.esc(t.time)}</td><td class="${tone}">${Fmt.priceOf(q, t.price)}</td><td class="${tone}">${Fmt.signed((Math.round(t.price * k) - Math.round(q.ref * k)) / k, q.bond ? 3 : 2)}</td>`
        + `<td>${Fmt.vol(t.vol, unit)}</td>${!q.fut ? `<td class="muted">${val >= 0.01 ? Fmt.en(val, 2) : ""}</td>` : ""}`
        + `<td class="${t.side === "B" ? "up" : t.side === "S" ? "down" : ""}">${Dom.esc(side)}</td></tr>`;
    }).join("");
    return `<table class="trades"><thead><tr><th>${Dom.esc(T("Giờ"))}</th><th>${Dom.esc(T("Giá"))}</th><th>+/-</th><th>${Dom.esc(T("KL"))}</th>`
      + `${!q.fut ? `<th>${Dom.esc(T("Tỷ"))}</th>` : ""}<th>${Dom.esc(T("M/B"))}</th></tr></thead><tbody>${rows}</tbody></table>`
      + (trades.length > TRADE_ROWS ? `<p class="muted">${Dom.esc(T("Hiện {n} / {total} lệnh khớp gần nhất.", { n: TRADE_ROWS, total: Fmt.en(trades.length) }))}</p>` : "");
  }

  // s = { q, name, watched, unit, trades: array | null, tradeState: "loading" | "error" | "ok" }
  function render(s) {
    lastState = s;
    if (!s.q) { top.innerHTML = `<p class="muted pad">${Dom.esc(T("Chọn 1 mã trong bảng giá để xem chi tiết."))}</p>`; facts.innerHTML = position.innerHTML = bottom.innerHTML = ""; return; }
    const q = s.q, tone = QuoteModel.tone(q.last || q.ref, q), tip = s.watched ? T("Bỏ khỏi danh mục") : T("Thêm vào danh mục");
    const n = q.bond ? 1 : 2, t2 = !q.fut ? QuoteModel.settlementDate(new Date(), n) : null;
    const head = `<div class="dh"><div><b class="dsym ${tone}">${Dom.esc(q.sym)}</b> <span class="badge">${Dom.esc(q.ex)}</span>`
      + (t2 ? ` <span class="badge" title="${Dom.esc(q.bond ? T("Ngày trái phiếu / tiền về tài khoản (T+1) nếu giao dịch hôm nay") : T("Ngày cổ phiếu / tiền về tài khoản (T+2) nếu giao dịch hôm nay"))}">T+${n}: ${Dom.esc(t2.dmy)}</span>` : "")
      + `<button id="dStar" class="star${s.watched ? " on" : ""}" title="${Dom.esc(tip)}">${s.watched ? "★" : "☆"}</button>`
      + (q.bond ? "" : `<button id="dChart" class="chart-btn" title="${Dom.esc(T("Mở biểu đồ kỹ thuật toàn màn hình"))}">📈 ${Dom.esc(T("Biểu đồ"))}</button>`)
      + `<button id="dAlert" class="bell" title="${Dom.esc(T("Đặt cảnh báo giá cho mã này"))}">🔔</button>`
      + ((q.bond || q.cw) && !ProCalcLink.payload(q) ? "" : `<a id="dCalc" class="calc-btn" target="_blank" rel="noopener" title="${Dom.esc(T("Mở Máy tính chứng khoán chuyên nghiệp mang mã và giá này qua link #pako: (không gửi mạng)"))}">🧮 ${Dom.esc(q.bond ? T("Tính lợi suất") : q.cw ? T("Tính hoà vốn") : T("Tính phí/lãi lỗ"))}</a>`)
      + `<div class="muted dname">${Dom.esc(s.name)}</div></div>`
      + `<div class="dp ${tone}"><b>${Fmt.priceOf(q, q.last || q.ref)}</b><span>${Fmt.chg(q, q.chg)} ${Fmt.pct(q, q.pct)}</span></div></div>`;
    let tail;
    if (s.tradeState === "loading") tail = `<p class="muted pad">${Dom.esc(T("Đang tải lịch sử khớp lệnh…"))}</p>`;
    else if (s.tradeState === "error") tail = `<p class="bad pad">${Dom.esc(T("Không tải được lịch sử khớp lệnh."))}</p>`;
    else if (!s.trades || !s.trades.length) tail = `<p class="muted pad">${Dom.esc(T("Chưa có lệnh khớp trong ngày."))}</p>`;
    else {
      const wh = whaleControls(s.trades, q, s.unit);
      tail = ChartSvg.intraday(s.trades, q) + sides(s.trades, s.unit) + volumeProfile(s.trades, q, s.unit) + wh.html + tradeList(wh.list, q, s.unit);
    }
    top.innerHTML = head;
    ProCalcLink.attach(top.querySelector("#dCalc"), q);
    facts.innerHTML = stats(q, s.unit) + book(q, s.unit);
    Portfolio.renderInline(position, q.sym, q);
    // Rebuilding would close the "large orders" menu the user is choosing from.
    if (bottom.dataset.sym === q.sym && MarketTabs.choosing(bottom)) return;
    const on = bottom.contains(document.activeElement) && document.activeElement.id;
    bottom.dataset.sym = q.sym;
    bottom.innerHTML = `<div class="dsec"><b>${Dom.esc(T("Diễn biến trong ngày"))}</b><button id="dReload" title="${Dom.esc(T("Tải lại lịch sử khớp lệnh"))}">↻</button></div>` + tail;
    if (on) $(on)?.focus({ preventScroll: true });
  }

  function setWhale(v) {
    const n = +v;
    if (!TradeAnalysis.THRESHOLDS.includes(n)) return;
    minBn = n;
    if (lastState) render(lastState);
  }

  return { init: (t, o, b) => { top = t; bottom = b; o.append(facts = document.createElement("div"), position = document.createElement("div")); }, render, setWhale };
})();
