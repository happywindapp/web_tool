// True-performance tab in the Portfolio dialog: fetches daily Binance klines from the first trade date (up to 5,000, pool 6, separate 15m cache), renders KPI cards, portfolio vs net-deposited vs BTC chart, closed-trades table, and "How it's calculated" disclosure.
const JournalPerfView = (() => {
  const TTL = 900e3, POOL = 6, MAX_BARS = 5000, DAY_MS = 86400e3;
  const cache = new Map();
  let seq = 0, chart = null, closeLimit = 100;
  const e = s => Dom.esc(s ?? "");
  const card = (l, v, cls = "", sub = "") => `<div class="card"><span>${e(l)}</span><b class="${cls}">${e(v)}</b>${sub ? `<em class="perf-sub">${e(sub)}</em>` : ""}</div>`;
  const signedMoney = v => (v >= 0 ? "+" : "-") + Fmt.moneyBig(Math.abs(v));
  const fmtRate = (res, isBtc) => {
    if (res.shortPeriod) {
      const p = isBtc ? res.btcPeriodReturnPct : res.periodReturnPct;
      return p == null ? "—" : Fmt.pct(p, 2);
    }
    const x = isBtc ? (res.benchmark && res.benchmark.btcXirr) : res.xirr;
    return x == null ? "—" : Fmt.pct(x * 100, 2);
  };

  function fetchBars(pair, limit) {
    const need = Math.min(MAX_BARS, Math.max(2, limit));
    const hit = cache.get(pair);
    if (hit && Date.now() - hit.at < TTL && hit.limit >= need) return hit.p;
    const p = Spot.klines(pair, "1d", need);
    cache.set(pair, { at: Date.now(), limit: need, p });
    p.catch(() => { if (cache.get(pair) && cache.get(pair).p === p) cache.delete(pair); });
    return p;
  }

  function destroy() {
    seq++;
    if (chart) { chart.destroy(); chart = null; }
  }

  function closesTableHtml(closes) {
    if (!closes.length) return `<p class="muted">${e(T("Chưa có lần bán hợp lệ có giá vốn để thống kê tỷ lệ thắng."))}</p>`;
    const shown = closes.slice(0, closeLimit), remain = closes.length - shown.length;
    const rows = shown.map(c => `<tr><td class="muted">${e(TxCsvHelp.fmtDmy(c.time, false))}</td><td><b>${e(c.sym)}</b></td>`
      + `<td>${e(Fmt.qty(c.qty))}</td><td>${e(Fmt.money(c.price))}</td><td>${e(Fmt.money(c.cost))}</td>`
      + `<td class="muted">${e(Fmt.money(c.fee))}</td><td class="${Fmt.tone(c.pnl)}">${e(signedMoney(c.pnl))}</td></tr>`).join("");
    return `<div class="csv-scroll"><table class="dtable"><thead><tr><th>${e(T("Ngày"))}</th><th>Coin</th><th>${e(T("Số lượng"))}</th>`
      + `<th>${e(T("Giá bán"))}</th><th>${e(T("Giá vốn WAC"))}</th><th>${e(T("Phí"))}</th><th>${e(T("Lãi/lỗ"))}</th></tr></thead><tbody>${rows}</tbody></table></div>`
      + (remain > 0 ? `<button type="button" class="tx-more" data-perf="more">${e(T("Xem thêm 100 (còn {n})", { n: remain }))}</button>` : "");
  }

  function howItWorksHtml() {
    return `<details class="perf-how"><summary>${e(T("Cách tính"))}</summary><ul>`
      + `<li>${e(T("Lãi/lỗ tổng = (Tổng đã rút + Giá trị còn lại) − Tổng đã nạp. Phí mua đã cộng vào tiền nạp; phí bán đã trừ vào tiền rút."))}</li>`
      + `<li>${e(T("Giá trị mỗi ngày = tổng (số lượng cuối ngày × giá đóng cửa UTC Binance). Thiếu nến thì dùng giá trước đó tối đa 3 ngày; quá 3 ngày thì bỏ coin khỏi cả hai bên."))}</li>`
      + `<li>${e(T("XIRR là lãi suất năm hoá sao cho tổng giá trị hiện tại của mọi dòng tiền (mua âm, bán dương, cuối kỳ dương) bằng 0, giải bằng chia đôi khoảng trên (−99,99%, +100.000%). Kỳ dưới 90 ngày chỉ hiện % kỳ (TWR), không năm hoá."))}</li>`
      + `<li>${e(T("Nếu mua BTC cùng lúc: ngày mua nạp cùng số USD vào BTC theo giá đóng cửa UTC (chưa tính phí); ngày bán rút đúng tỷ lệ % giá trị danh mục bị bán để số BTC không bao giờ âm."))}</li>`
      + `<li>${e(T("Đường cong TWR & Sụt giảm tối đa: tính dòng tiền nạp ở đầu ngày và tiền bán ở cuối ngày để loại tác động nạp/rút vốn và tránh chia cho 0 khi bán hết."))}</li>`
      + `<li>${e(T("Tỷ lệ thắng & Profit factor: chỉ tính các lần bán có giá vốn (WAC). Profit factor = tổng lãi / |tổng lỗ|; không có lệnh lỗ hiện \"—\". Dưới 10 lần bán sẽ ghi \"ít mẫu\"."))}</li>`
      + `</ul></details>`;
  }

  function renderResult(box, res, noPairInit) {
    const allNoPair = [...new Set([...(noPairInit || []), ...(res.excludedNoPair || [])])];
    const warnParts = [];
    if (res.excludedOversold && res.excludedOversold.length) warnParts.push(T("Bỏ coin bán vượt (thiếu lệnh mua): {list}.", { list: res.excludedOversold.join(", ") }));
    if (allNoPair.length) warnParts.push(T("Bỏ coin không có cặp USDT Binance / không có nến khỏi cả hai bên: {list}.", { list: allNoPair.join(", ") }));
    if (res.excludedGap && res.excludedGap.length) warnParts.push(T("Bỏ coin thiếu nến quá 3 ngày liên tiếp (hoặc trước ngày niêm yết Binance) khỏi cả hai bên: {list}.", { list: res.excludedGap.join(", ") }));

    if (res.empty || !res.benchmark) {
      box.innerHTML = `<p class="muted">${e(T("Không đủ dữ liệu giá Binance (hoặc mọi coin đều bị loại) để tính hiệu quả thật."))}</p>`
        + (warnParts.length ? `<p class="sc-note warn">⚠ ${e(warnParts.join(" "))}</p>` : "")
        + howItWorksHtml();
      return;
    }

    const st = res.stats, bm = res.benchmark;
    const rateLabel = res.shortPeriod ? T("% kỳ ({d} ngày)", { d: res.spanDays }) : T("XIRR (năm hoá)");
    const rateSub = res.shortPeriod ? T("Kỳ < 90 ngày — không năm hoá") : (res.xirr == null ? T("Không đổi dấu dòng tiền") : T("{d} ngày", { d: res.spanDays }));
    const sampleTag = st.lowSample ? T("ít mẫu") : "";
    const wrVal = st.winRatePct == null ? "—" : Fmt.en(st.winRatePct, 1) + "%";
    const wrSub = st.count ? [T("{w}/{n} lần", { w: st.wins, n: st.count }), sampleTag].filter(Boolean).join(" · ") : "";
    const pfVal = st.profitFactor == null ? "—" : Fmt.en(st.profitFactor, 2);
    const pfSub = st.count && st.profitFactor == null ? T("Không có lệnh lỗ") : sampleTag;
    const btcSub = T("{r} · chênh {d}", { r: fmtRate(res, true), d: signedMoney(res.diffProfit) });
    const statsLine = st.count
      ? `<p class="sc-note">${e(T("{n} lần bán · Lãi TB: {w} · Lỗ TB: {l} · Tốt nhất: {b} · Tệ nhất: {t}", {
        n: st.count,
        w: st.avgWin == null ? "—" : signedMoney(st.avgWin),
        l: st.avgLoss == null ? "—" : signedMoney(st.avgLoss),
        b: st.best ? `${st.best.sym} ${signedMoney(st.best.pnl)}` : "—",
        t: st.worst ? `${st.worst.sym} ${signedMoney(st.worst.pnl)}` : "—",
      }))}${st.lowSample ? ` <b class="ref">(${e(T("ít mẫu"))})</b>` : ""}</p>`
      : "";

    box.innerHTML = `<div class="cards perf-cards">`
      + card(T("Lãi/lỗ tổng"), signedMoney(res.totalProfit), Fmt.tone(res.totalProfit), T("Nạp {a} · Rút {b}", { a: Fmt.moneyBig(res.totalDeposited), b: Fmt.moneyBig(res.totalWithdrawn) }))
      + card(rateLabel, fmtRate(res, false), Fmt.tone(res.shortPeriod ? res.periodReturnPct : res.xirr), rateSub)
      + card(T("Nếu mua BTC cùng lúc"), signedMoney(bm.btcProfit), Fmt.tone(bm.btcProfit), btcSub)
      + card(T("Tỷ lệ thắng"), wrVal, "", wrSub)
      + card(T("Profit factor"), pfVal, "", pfSub)
      + card(T("Sụt giảm tối đa"), Fmt.pct(res.twr.maxDdPct, 1), "down", T("TWR: {v}", { v: Fmt.pct(res.periodReturnPct, 1) }))
      + `</div>`
      + `<p class="sc-note">${e(T("Đang tính cho: {list}. Giá trị còn lại: {v}. Chênh lệch so với BTC (danh mục − BTC): {d}.", {
        list: res.included.join(", "), v: Fmt.moneyBig(res.endingValue), d: signedMoney(res.diffProfit),
      }))}</p>`
      + (warnParts.length ? `<p class="sc-note warn">⚠ ${e(warnParts.join(" "))}</p>` : "")
      + `<div class="cbox sc-box tall"><div class="clegend" id="pfTrueL"></div><div class="chost" id="pfTrueH"></div></div>`
      + statsLine
      + `<p class="sc-note">${e(T("Lưu ý: giao dịch nạp/rút coin từ ví ngoài không có trong sổ. Mốc so sánh BTC không tính phí giao dịch."))}</p>`
      + howItWorksHtml()
      + `<div class="dsec"><b>${e(T("Các lần bán"))} (${st.count})</b></div>`
      + closesTableHtml(res.closes);

    if (chart) chart.destroy();
    chart = SeriesChart.create($("pfTrueH"), { legend: $("pfTrueL"), fmt: v => Fmt.moneyBig(v) });
    chart.set([
      { title: T("Giá trị danh mục"), type: "area", color: "#14b8a6", data: res.days.map(d => ({ time: d.time, value: d.value })) },
      { title: T("Tiền đã nạp ròng"), color: "#94a3b8", dash: true, width: 1, data: res.days.map(d => ({ time: d.time, value: d.netDeposited })) },
      { title: T("Nếu mua BTC cùng lúc"), color: "#f59e0b", data: bm.days.map(d => ({ time: d.time, value: d.value })) },
    ]);
  }

  async function load(box, resetLimit = true) {
    if (!box) return;
    if (resetLimit) closeLimit = 100;
    const txs = TxLog.all();
    if (!txs.length) {
      box.innerHTML = `<p class="muted">${e(T("Chưa có giao dịch trong nhật ký. Ghi hoặc nhập CSV lệnh mua/bán ở tab Nhật ký giao dịch để tính hiệu quả thật."))}</p>${howItWorksHtml()}`;
      return;
    }
    const my = ++seq;
    const rep = PortfolioMath.replayTxs(txs);
    const allSyms = [...rep.keys()].sort();
    const toFetch = [], noPairInit = [];
    for (const s of [...new Set(["BTC", ...allSyms])]) {
      const st = rep.get(s);
      if (s !== "BTC" && st && st.oversold > 0) continue;
      const pair = Coins.pair(s);
      if (!pair) { if (s !== "BTC") noPairInit.push(s); continue; }
      toFetch.push({ sym: s, pair });
    }
    const minTime = txs.reduce((m, t) => Math.min(m, t.time || Infinity), Infinity);
    const daysAgo = Number.isFinite(minTime) ? Math.ceil((Date.now() - minTime) / DAY_MS) + 5 : 400;
    const limit = Math.min(MAX_BARS, Math.max(2, daysAgo));
    let done = 0;
    box.innerHTML = `<p class="muted">${e(T("Đang tải nến ngày cho {done}/{total} coin…", { done: 0, total: toFetch.length }))}</p>`;
    try {
      const barsMap = new Map();
      for (let i = 0; i < toFetch.length; i += POOL) {
        const chunk = toFetch.slice(i, i + POOL);
        await Promise.all(chunk.map(async item => {
          const bars = await fetchBars(item.pair, limit);
          barsMap.set(item.sym, bars);
          done++;
          if (my === seq && box.isConnected) {
            box.innerHTML = `<p class="muted">${e(T("Đang tải nến ngày cho {done}/{total} coin…", { done, total: toFetch.length }))}</p>`;
          }
        }));
        if (my !== seq) return;
      }
      if (my !== seq) return;
      const res = JournalPerf.analyze(txs, barsMap, { tzOffsetSec: Spot.TZ });
      renderResult(box, res, noPairInit);
    } catch (err) {
      if (my !== seq) return;
      console.warn("JournalPerfView.load - fail", err.message);
      box.innerHTML = `<div class="errbox">${e(T("Không tải được dữ liệu nến ngày từ Binance để tính hiệu quả thật."))} <button type="button" data-perf="retry">${e(T("Thử lại"))}</button></div>`;
    }
  }

  function handleClick(ev) {
    const b = ev.target.closest("[data-perf]");
    if (!b) return false;
    const a = b.dataset.perf;
    if (a === "retry") { load($("pfTrueBox"), false); return true; }
    if (a === "more") { closeLimit += 100; load($("pfTrueBox"), false); return true; }
    return false;
  }

  return { load, destroy, handleClick };
})();
