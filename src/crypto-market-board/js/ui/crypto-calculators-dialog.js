// 🧮 calculators: DCA + Fear & Greed Smart DCA backtest, MarketCapOf, avg-down / break-even, Impermanent Loss, converter, futures liq, risk sizing.
const CalcUI = (() => {
  const TABS = [["dca", "DCA backtest"], ["mcap", "Vốn hoá mục tiêu"], ["avg", "Trung bình giá"], ["il", "Impermanent Loss"], ["conv", "Quy đổi"], ["fut", "Futures"], ["size", "Khối lượng theo rủi ro"]];
  let tab = "dca", sym = "BTC", chart = null, seq = 0, fgCache = null;
  const e = s => Dom.esc(s ?? "");
  const v = id => +($(id) && $(id).value);
  const field = (id, label, val, type = "number", extra = "") => `<label>${e(T(label))}<input type="${type}" id="${id}" value="${e(val)}" ${type === "number" ? 'min="0" step="any"' : 'spellcheck="false" autocomplete="off"'} ${extra}></label>`;
  const out = (label, value, cls = "") => `<div class="card"><span>${e(label)}</span><b class="${cls}">${e(value)}</b></div>`;
  const yearAgo = () => new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const price = s => { const u = s.toUpperCase(); if (u === "USD" || u === "USDT") return 1; if (u === "VND") return Currency.rate() ? 1 / Currency.rate() : null; const r = Coins.row(CoinParse.norm(u)); return r.last || null; };

  function form() {
    const last = Coins.row(sym).last, lp = last ? String(+last.toPrecision(6)) : "";
    if (tab === "dca") return field("cSym", "Coin", sym, "text") + field("cAmt", "Mỗi lần mua (USD)", 100)
      + `<label>${e(T("Tần suất"))}<select id="cEvery"><option value="day">${e(T("Hằng ngày"))}</option><option value="week" selected>${e(T("Hằng tuần"))}</option><option value="month">${e(T("Hằng tháng"))}</option></select></label>`
      + field("cFrom", "Bắt đầu từ", yearAgo(), "date")
      + `<label class="chk"><input type="checkbox" id="cSmart" checked> ${e(T("So sánh Smart DCA (F&G ≤ 25 mua 2×, ≥ 75 mua 0,5×)"))}</label>`
      + `<button class="main" data-c="run">${e(T("Chạy backtest"))}</button>`;
    if (tab === "mcap") return field("cCoinA", "Coin cần định giá", sym === "BTC" ? "ETH" : sym, "text")
      + field("cCoinB", "Đạt vốn hoá của coin", "BTC", "text")
      + `<label>${e(T("So theo"))}<select id="cMcMode"><option value="mcap">${e(T("Vốn hoá lưu hành (MCap)"))}</option><option value="fdv">FDV</option></select></label>`
      + `<div class="seg"><button data-c="pickB" data-v="BTC">BTC</button><button data-c="pickB" data-v="ETH">ETH</button><button data-c="pickB" data-v="SOL">SOL</button><button data-c="pickB" data-v="BNB">BNB</button></div>`;
    if (tab === "avg") {
      const h = Holdings.get(sym);
      return field("cCurQ", "Số lượng đang giữ", h.qty || 10) + field("cCurC", "Giá vốn hiện tại (USD)", h.cost || (last ? +(last * 1.3).toPrecision(5) : 100))
        + field("cAddQ", "Mua thêm (số lượng)", 10) + field("cAddP", "Tại giá mua thêm (USD)", lp || 80)
        + field("cTgtC", "Hoặc muốn hạ giá vốn về (USD)", last ? +(last * 1.1).toPrecision(5) : "");
    }
    if (tab === "il") return field("cIlEnA", "Giá vào Token A", lp || 100) + field("cIlCurA", "Giá hiện tại Token A", last ? String(+(last * 2).toPrecision(5)) : 200)
      + field("cIlEnB", "Giá vào Token B (1 = USDT)", 1) + field("cIlCurB", "Giá hiện tại Token B", 1)
      + field("cIlDep", "Vốn nạp LP (USD)", 1000) + field("cIlApr", "Phí LP ước tính (APR %)", 20) + field("cIlDays", "Số ngày gửi", 90);
    if (tab === "conv") return field("cAmt", "Số lượng", 1) + field("cFromC", "Từ (coin / USD / VND)", sym, "text") + field("cTo", "Sang", "VND", "text");
    if (tab === "fut") return `<label>${e(T("Chiều"))}<select id="cSide"><option value="long">Long</option><option value="short">Short</option></select></label>`
      + field("cEntry", "Giá vào lệnh", lp) + field("cLev", "Đòn bẩy (x)", 10) + field("cMargin", "Ký quỹ (USD)", 100) + field("cExit", "Giá chốt dự kiến", "") + field("cMmr", "Tỷ lệ ký quỹ duy trì (%)", 0.5);
    return field("cBal", "Vốn tài khoản (USD)", 1000) + field("cRisk", "Rủi ro mỗi lệnh (%)", 1) + field("cEntry", "Giá vào lệnh", lp) + field("cStop", "Giá cắt lỗ", last ? String(+(last * 0.95).toPrecision(6)) : "");
  }

  function compute() {
    const box = $("cOut");
    if (!box) return;
    if (tab === "mcap") {
      const a = Coins.row(CoinParse.norm($("cCoinA").value)), b = Coins.row(CoinParse.norm($("cCoinB").value)), mode = $("cMcMode").value;
      const r = Calc.marketCapTarget({ priceA: a.last, mcapA: a.mcap, fdvA: a.fdv, mcapB: b.mcap, fdvB: b.fdv, mode });
      box.innerHTML = !r ? `<p class="muted">${e(T("Cần 2 coin thuộc top 250 CoinGecko có đủ giá và vốn hoá."))}</p>`
        : `<div class="cards">${out(T("Giá mục tiêu của {s}", { s: a.sym }), Fmt.money(r.targetPrice), Fmt.tone(r.pct))}`
        + `${out(T("Hệ số nhân"), Fmt.en(r.mult, 2) + "×", Fmt.tone(r.pct))}${out(T("Thay đổi"), Fmt.pct(r.pct, 1), Fmt.tone(r.pct))}`
        + `${out(`${a.sym} ${mode.toUpperCase()}`, Fmt.moneyBig(r.baseA))}${out(`${b.sym} ${mode.toUpperCase()}`, Fmt.moneyBig(r.baseB))}</div>`
        + `<p class="muted">${e(T("Chỉ là phép chia vốn hoá tham khảo — không tính thay đổi nguồn cung mở khoá trong tương lai."))}</p>`;
    }
    if (tab === "avg") {
      const r = Calc.avgDown({ curQty: v("cCurQ"), curCost: v("cCurC"), addQty: v("cAddQ"), addPrice: v("cAddP"), targetCost: v("cTgtC"), priceNow: v("cAddP") });
      box.innerHTML = !r ? `<p class="muted">${e(T("Nhập số lượng & giá vốn hiện tại > 0 và giá mua thêm."))}</p>`
        : (r.add ? `<div class="dsec"><b>${e(T("Sau khi mua thêm"))}</b></div><div class="cards">${out(T("Giá vốn TB mới"), "$" + Fmt.price(r.add.newAvg))}${out(T("Tổng số lượng"), Fmt.qty(r.add.totalQty))}`
          + `${out(T("Cần bỏ thêm"), "$" + Fmt.big(r.add.addedUsd))}${out(T("Tổng vốn"), "$" + Fmt.big(r.add.totalCost))}${out(T("Cần tăng để hoà vốn"), Fmt.pct(r.add.needPct, 1), Fmt.tone(-r.add.needPct))}</div>` : "")
        + (r.target ? `<div class="dsec"><b>${e(T("Để hạ giá vốn về mức mục tiêu"))}</b></div><div class="cards">${out(T("Cần mua thêm"), Fmt.qty(r.target.needQty))}${out(T("Số tiền cần thêm"), "$" + Fmt.big(r.target.needUsd))}${out(T("Tổng vốn mới"), "$" + Fmt.big(r.target.totalCost))}</div>` : "");
    }
    if (tab === "il") {
      const r = Calc.impermanentLoss({ entryA: v("cIlEnA"), curA: v("cIlCurA"), entryB: v("cIlEnB"), curB: v("cIlCurB"), deposit: v("cIlDep"), feeApr: v("cIlApr"), days: v("cIlDays") });
      box.innerHTML = !r ? `<p class="muted">${e(T("Nhập giá vào, giá hiện tại và vốn nạp > 0."))}</p>`
        : `<div class="cards">${out("Impermanent Loss", Fmt.pct(r.ilPct, 2), "down")}${out(T("Nếu chỉ giữ 50/50 (Hold)"), "$" + Fmt.big(r.holdVal))}`
        + `${out(T("Giá trị LP (chưa phí)"), "$" + Fmt.big(r.lpVal))}${out(T("Phí LP ước tính"), "+$" + Fmt.big(r.feeUsd), "up")}`
        + `${out(T("LP + Phí so với Hold"), (r.netDiffUsd >= 0 ? "+$" : "-$") + Fmt.big(Math.abs(r.netDiffUsd)), Fmt.tone(r.netDiffUsd))}</div>`
        + `<p class="muted">${e(T("Công thức AMM 50/50 chuẩn (Uniswap v2). Thanh khoản tập trung (v3) có thể chịu IL lớn hơn nhiều."))}</p>`;
    }
    if (tab === "conv") {
      const a = v("cAmt"), pf = price($("cFromC").value || ""), pt = price($("cTo").value || ""), r = Calc.convert(a, pf, pt);
      box.innerHTML = r == null ? `<p class="muted">${e(T("Nhập số lượng và mã hợp lệ (coin có giá, USD, VND — VND cần tỷ giá USDT/VND đã tải)."))}</p>`
        : `<div class="cards">${out(`${Fmt.qty(a)} ${$("cFromC").value.toUpperCase()}`, `${Fmt.qty(r)} ${$("cTo").value.toUpperCase()}`)}${out(T("Giá quy đổi"), `1 ${$("cFromC").value.toUpperCase()} = ${Fmt.qty(pf / pt)} ${$("cTo").value.toUpperCase()}`)}</div>`;
    }
    if (tab === "fut") {
      const r = Calc.futures({ side: $("cSide").value, entry: v("cEntry"), lev: v("cLev"), margin: v("cMargin"), exit: v("cExit"), mmr: v("cMmr") });
      box.innerHTML = !r ? `<p class="muted">${e(T("Nhập giá vào, đòn bẩy ≥ 1 và ký quỹ > 0."))}</p>` : `<div class="cards">${out(T("Giá trị vị thế"), "$" + Fmt.big(r.notional))}${out(T("Số lượng"), Fmt.qty(r.qty))}`
        + out(T("Giá thanh lý (ước tính)"), "$" + Fmt.price(r.liq), "down") + out(T("Khoảng cách tới thanh lý"), Fmt.pct(r.liqDist, 2), "down")
        + (r.pnl != null ? out(T("Lãi/lỗ tại giá chốt"), (r.pnl >= 0 ? "+$" : "-$") + Fmt.big(Math.abs(r.pnl)), Fmt.tone(r.pnl)) + out("ROE", Fmt.pct(r.roe, 1), Fmt.tone(r.roe)) : "")
        + `</div><p class="muted">${e(T("Ước tính cho ký quỹ isolated, hợp đồng USDT tuyến tính, chưa tính phí và funding. Sàn tính giá thanh lý theo bậc ký quỹ thực tế."))}</p>`;
    }
    if (tab === "size") {
      const r = Calc.size({ balance: v("cBal"), riskPct: v("cRisk"), entry: v("cEntry"), stop: v("cStop") });
      box.innerHTML = !r ? `<p class="muted">${e(T("Nhập vốn, % rủi ro, giá vào và giá cắt lỗ khác nhau."))}</p>` : `<div class="cards">${out(T("Số tiền chấp nhận mất"), "$" + Fmt.en(r.risk, 2))}`
        + out(T("Khối lượng nên vào"), Fmt.qty(r.qty)) + out(T("Giá trị vị thế"), "$" + Fmt.big(r.notional)) + out(T("Đòn bẩy cần"), Fmt.en(r.lev, 2) + "x") + out(T("Khoảng cắt lỗ"), Fmt.pct(r.stopPct, 2), "down") + `</div>`;
    }
  }

  async function loadFgMap() {
    if (fgCache) return fgCache;
    try { const list = await FearGreed.history(0); fgCache = new Map(list.map(x => [new Date(x.t).toISOString().slice(0, 10), x.v])); }
    catch { fgCache = new Map(); }
    return fgCache;
  }

  async function runDca() {
    const s = CoinParse.norm($("cSym").value), pair = Coins.pair(s), box = $("cOut"), my = ++seq, smartOn = $("cSmart")?.checked;
    if (!pair) { box.innerHTML = `<p class="muted">${e(T("{s} không có cặp USDT trên Binance.", { s }))}</p>`; return; }
    box.innerHTML = `<p class="muted">${e(T("Đang tải nến ngày…"))}</p>`;
    try {
      const [bars, fgMap] = await Promise.all([Spot.klines(pair, "1d", 3000), smartOn ? loadFgMap() : Promise.resolve(null)]);
      if (my !== seq) return;
      const from = Date.parse($("cFrom").value) / 1000 || 0, cfg = { amount: v("cAmt"), every: $("cEvery").value, from };
      const r = Calc.dca(bars, cfg), sm = smartOn && fgMap && fgMap.size ? Calc.smartDca(bars, { ...cfg, fgMap }) : null;
      if (!r) { box.innerHTML = `<p class="muted">${e(T("Không có dữ liệu trong khoảng này."))}</p>`; return; }
      box.innerHTML = `<div class="cards">${out(T("Số lần mua"), Fmt.en(r.buys))}${out(T("Tổng vốn"), "$" + Fmt.big(r.invested))}${out(T("Giá trị hiện tại"), "$" + Fmt.big(r.value), Fmt.tone(r.roi))}`
        + out(T("Lợi nhuận DCA"), Fmt.pct(r.roi, 1), Fmt.tone(r.roi)) + out(T("Giá vốn TB"), "$" + Fmt.price(r.avgCost)) + out(T("Nếu mua 1 lần từ đầu"), Fmt.pct(r.lumpRoi, 1), Fmt.tone(r.lumpRoi))
        + (sm ? out(T("Smart DCA (F&G)"), `${Fmt.pct(sm.roi, 1)} ($${Fmt.big(sm.invested)})`, Fmt.tone(sm.roi)) + out(T("Smart vs DCA đều"), Fmt.pct(sm.roi - r.roi, 1), Fmt.tone(sm.roi - r.roi)) : "") + `</div>`
        + `<div class="cbox sc-box"><div class="clegend" id="cChartL"></div><div class="chost" id="cChartH"></div></div>`
        + `<p class="muted">${e(T("Mua tại giá đóng cửa ngày đầu mỗi kỳ (Binance {p}), chưa tính phí. Kết quả quá khứ không bảo đảm tương lai.", { p: pair }))}</p>`;
      if (chart) chart.destroy();
      chart = SeriesChart.create($("cChartH"), { legend: $("cChartL"), fmt: x => "$" + Fmt.big(x) });
      const series = [{ title: T("Giá trị DCA đều"), type: "area", color: "#22c55e", data: r.curve.map(c => ({ time: c.time, value: c.value })) },
        { title: T("Vốn đã bỏ"), color: "#94a3b8", data: r.curve.map(c => ({ time: c.time, value: c.invested })) }];
      if (sm) series.push({ title: T("Smart DCA (F&G)"), color: "#f59e0b", data: sm.curve.map(c => ({ time: c.time, value: c.value })) });
      chart.set(series);
    } catch (err) { if (my === seq) { console.warn("CalcUI.runDca - load klines fail", pair, err.message); box.innerHTML = `<div class="errbox">${e(T("Không tải được nến từ Binance."))}</div>`; } }
  }

  function render() {
    const dlg = $("toolDlg");
    dlg.dataset.kind = "calc";
    dlg.innerHTML = `<div class="dlg-head"><b>🧮 ${e(T("Công cụ tính"))}</b><button data-c="close">✕</button></div>`
      + `<nav class="dtabs">${TABS.map(([k, l]) => `<button data-c="tab" data-v="${k}"${k === tab ? ' class="on"' : ""}>${e(T(l))}</button>`).join("")}</nav>`
      + `<div class="dlg-body"><div class="posform">${form()}</div><div id="cOut"></div></div>`;
    if (chart) { chart.destroy(); chart = null; }
    compute();
  }

  function open(s, t = null) { if (CoinParse.isSymbol(s)) sym = s; if (t && TABS.some(x => x[0] === t)) tab = t; render(); if (!$("toolDlg").open) $("toolDlg").showModal(); }

  function init() {
    $("calcBtn").onclick = () => open(Board.state().sel);
    const dlg = $("toolDlg");
    dlg.addEventListener("click", ev => {
      if (dlg.dataset.kind !== "calc") return;
      const b = ev.target.closest("[data-c]");
      if (!b) return;
      if (b.dataset.c === "close") dlg.close();
      if (b.dataset.c === "tab") { tab = b.dataset.v; render(); }
      if (b.dataset.c === "pickB" && $("cCoinB")) { $("cCoinB").value = b.dataset.v; compute(); }
      if (b.dataset.c === "run") runDca();
    });
    dlg.addEventListener("input", () => { if (dlg.dataset.kind === "calc" && tab !== "dca") compute(); });
    dlg.addEventListener("change", () => { if (dlg.dataset.kind === "calc" && tab !== "dca") compute(); });
    dlg.addEventListener("close", () => { if (chart) { chart.destroy(); chart = null; } });
  }

  return { init, open };
})();
