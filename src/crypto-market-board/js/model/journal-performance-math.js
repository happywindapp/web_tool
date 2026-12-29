// Pure true-performance math from the transaction log: tradeStats, UTC day key normalization, dailyValue (forward-fill ≤ 3d), XIRR (bisection), proportional BTC benchmark (D3), TWR (start-of-day inflows).
const JournalPerf = (() => {
  const DAY_SEC = 86400, DAY_MS = 86400e3, EPS = 1e-12;
  const MAX_GAP = 3, MIN_XIRR_DAYS = 90, LOW_SAMPLE = 10;

  // Canonical UTC day index: pass tzOffsetSec = 0 for TxLog.time (UTC ms), Spot.TZ for Binance kline bar.time * 1000.
  const utcDay = (tsMs, tzOffsetSec = 0) => Math.floor((tsMs - (tzOffsetSec || 0) * 1000) / DAY_MS);
  const dayStr = day => new Date(day * DAY_MS).toISOString().slice(0, 10);
  const dayToSec = day => day * DAY_SEC;
  const getBars = (src, sym) => src && typeof src.get === "function" ? src.get(sym) : (src && src[sym]);

  function barPriceMap(bars, tzOffsetSec = 0) {
    const m = new Map();
    for (const b of Array.isArray(bars) ? bars : []) {
      if (b && Number.isFinite(b.time) && Number.isFinite(b.close) && b.close > 0) {
        m.set(utcDay(b.time * 1000, tzOffsetSec), b.close);
      }
    }
    return m;
  }

  function validTxs(txs) {
    return (Array.isArray(txs) ? txs : []).filter(t => t && t.sym && (t.side === "buy" || t.side === "sell")
      && Number.isFinite(t.qty) && t.qty > 0 && Number.isFinite(t.price) && t.price >= 0 && Number.isFinite(t.time) && t.time > 0);
  }

  function tradeStats(closes) {
    const list = (Array.isArray(closes) ? closes : []).filter(c => c && Number.isFinite(c.pnl));
    let wins = 0, losses = 0, breakeven = 0, grossProfit = 0, grossLoss = 0, best = null, worst = null;
    for (const c of list) {
      if (c.pnl > 0) { wins++; grossProfit += c.pnl; }
      else if (c.pnl < 0) { losses++; grossLoss += -c.pnl; }
      else breakeven++;
      if (!best || c.pnl > best.pnl) best = c;
      if (!worst || c.pnl < worst.pnl) worst = c;
    }
    const count = list.length;
    return {
      count, wins, losses, breakeven,
      winRatePct: count > 0 ? (wins / count) * 100 : null,
      avgWin: wins > 0 ? grossProfit / wins : null,
      avgLoss: losses > 0 ? -grossLoss / losses : null,
      grossProfit, grossLoss,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
      best, worst,
      lowSample: count > 0 && count < LOW_SAMPLE,
    };
  }

  // Bisection on (-99.99%, +100,000%); returns annualized decimal rate or null if invalid / no sign change.
  function xirr(flows) {
    const pts = [];
    let hasPos = false, hasNeg = false, d0 = Infinity, dMax = -Infinity, scale = 0;
    for (const f of Array.isArray(flows) ? flows : []) {
      if (!f || !Number.isFinite(f.amount) || f.amount === 0) continue;
      const d = Number.isInteger(f.day) ? f.day : (Number.isFinite(f.time) ? utcDay(f.time, 0) : NaN);
      if (!Number.isFinite(d)) continue;
      pts.push({ d, a: f.amount });
      if (f.amount > 0) hasPos = true; else hasNeg = true;
      if (d < d0) d0 = d;
      if (d > dMax) dMax = d;
      scale += Math.abs(f.amount);
    }
    if (!hasPos || !hasNeg || !(dMax > d0) || !(scale > 0)) return null;
    const ts = pts.map(p => ({ t: (p.d - d0) / 365, a: p.a }));
    const npv = r => {
      const lp = Math.log1p(r);
      let s = 0;
      for (const p of ts) {
        const arg = -p.t * lp;
        const term = p.a * Math.exp(Math.max(-700, Math.min(700, arg)));
        if (!Number.isFinite(term)) return p.a > 0 ? Infinity : -Infinity;
        s += term;
      }
      return s;
    };
    let lo = -0.9999, hi = 1000;
    let flo = npv(lo), fhi = npv(hi);
    if (flo === 0) return lo;
    if (fhi === 0) return hi;
    if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2, fm = npv(mid);
      if (fm === 0 || Math.abs(hi - lo) <= 1e-12 || Math.abs(fm) <= 1e-10 * scale) return mid;
      if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2;
  }

  function fillPrice(priceMap, day, maxGap, prevPrice, prevGap) {
    if (priceMap.has(day)) return { price: priceMap.get(day), gap: 0 };
    if (prevPrice != null) return { price: prevPrice, gap: prevGap + 1 };
    for (let k = 1; k <= maxGap; k++) {
      if (priceMap.has(day - k)) return { price: priceMap.get(day - k), gap: k };
    }
    return { price: null, gap: maxGap + 1 };
  }

  function buildCoinSeries(coinTxs, priceMap, startDay, endDay, maxGap) {
    const byDay = new Map();
    for (const tx of coinTxs) {
      const d = utcDay(tx.time, 0);
      if (d < startDay || d > endDay) continue;
      if (!byDay.has(d)) byDay.set(d, { buyQty: 0, sellQty: 0, buyUsd: 0, sellUsd: 0 });
      const b = byDay.get(d), fee = tx.fee > 0 ? tx.fee : 0;
      if (tx.side === "buy") { b.buyQty += tx.qty; b.buyUsd += tx.qty * tx.price + fee; }
      else { b.sellQty += tx.qty; b.sellUsd += tx.qty * tx.price - fee; }
    }
    const vals = new Float64Array(endDay - startDay + 1);
    const buys = new Float64Array(endDay - startDay + 1);
    const sells = new Float64Array(endDay - startDay + 1);
    let qty = 0, lastP = null, gap = 0;
    for (let d = startDay; d <= endDay; d++) {
      const idx = d - startDay, flow = byDay.get(d);
      if (flow) {
        qty = qty + flow.buyQty - flow.sellQty;
        if (qty <= EPS) qty = 0;
        buys[idx] = flow.buyUsd;
        sells[idx] = flow.sellUsd;
      }
      const fp = fillPrice(priceMap, d, maxGap, lastP, gap);
      lastP = fp.price; gap = fp.gap;
      if (qty > 0 && (lastP == null || gap > maxGap)) return null;
      vals[idx] = qty > 0 ? qty * lastP : 0;
    }
    return { vals, buys, sells };
  }

  function dailyValue(txs, closesByCoin, opt = {}) {
    const tz = opt.tzOffsetSec || 0, maxGap = Number.isInteger(opt.maxGap) ? opt.maxGap : MAX_GAP;
    const list = validTxs(txs);
    if (!list.length) return null;
    const byCoin = new Map();
    let startDay = Infinity, endDay = Number.isInteger(opt.endDay) ? opt.endDay : -Infinity;
    for (const tx of list) {
      if (!byCoin.has(tx.sym)) byCoin.set(tx.sym, []);
      byCoin.get(tx.sym).push(tx);
      const d = utcDay(tx.time, 0);
      if (d < startDay) startDay = d;
    }
    const priceMaps = new Map();
    const droppedNoPrice = [], droppedGap = [];
    for (const sym of [...byCoin.keys()].sort()) {
      const pm = barPriceMap(getBars(closesByCoin, sym), tz);
      if (!pm.size) { droppedNoPrice.push(sym); continue; }
      priceMaps.set(sym, pm);
      if (!Number.isInteger(opt.endDay)) for (const d of pm.keys()) if (d > endDay) endDay = d;
    }
    if (!Number.isInteger(opt.endDay)) {
      const btcPm = barPriceMap(getBars(closesByCoin, "BTC"), tz);
      for (const d of btcPm.keys()) if (d > endDay) endDay = d;
    }
    if (!Number.isFinite(startDay) || !Number.isFinite(endDay) || endDay < startDay) return null;

    const included = [], series = [];
    for (const [sym, pm] of priceMaps) {
      const s = buildCoinSeries(byCoin.get(sym), pm, startDay, endDay, maxGap);
      if (!s) { droppedGap.push(sym); continue; }
      included.push(sym); series.push(s);
    }
    if (!included.length) return { days: [], startDay, endDay, spanDays: 0, included: [], droppedNoPrice, droppedGap, endingValue: 0, totalDeposited: 0, totalWithdrawn: 0, totalProfit: 0 };

    // Trim leading days before the first surviving coin transaction.
    let firstIdx = 0;
    while (firstIdx < endDay - startDay && series.every(s => s.buys[firstIdx] === 0 && s.sells[firstIdx] === 0)) firstIdx++;
    const days = [];
    let cumBuy = 0, cumSell = 0;
    for (let i = firstIdx; i <= endDay - startDay; i++) {
      let value = 0, buyUsd = 0, sellUsd = 0;
      for (const s of series) { value += s.vals[i]; buyUsd += s.buys[i]; sellUsd += s.sells[i]; }
      cumBuy += buyUsd; cumSell += sellUsd;
      const day = startDay + i;
      days.push({ day, time: dayToSec(day), value, buyUsd, sellUsd, cf: buyUsd - sellUsd, netDeposited: cumBuy - cumSell, cumBuy, cumSell });
    }
    const endingValue = days.length ? days[days.length - 1].value : 0;
    return {
      days, startDay: startDay + firstIdx, endDay, spanDays: days.length > 0 ? endDay - (startDay + firstIdx) : 0,
      included, droppedNoPrice, droppedGap, endingValue,
      totalDeposited: cumBuy, totalWithdrawn: cumSell,
      totalProfit: (cumSell + endingValue) - cumBuy,
    };
  }

  // Buy-at-start-of-day, sell-at-end-of-day TWR: avoids division by zero / negative base on full exits while staying exact for inflows.
  function twr(rows) {
    let idx = 1, peak = 1, maxDdPct = 0;
    const curve = [];
    for (let i = 0; i < (rows || []).length; i++) {
      const r = rows[i], prevV = i > 0 ? rows[i - 1].value : 0;
      const startCap = prevV + (r.buyUsd || 0), endCap = r.value + (r.sellUsd || 0);
      const dailyRet = startCap > EPS ? endCap / startCap - 1 : 0;
      idx *= (1 + dailyRet);
      if (idx > peak) peak = idx;
      const ddPct = peak > 0 ? (idx / peak - 1) * 100 : 0;
      if (ddPct < maxDdPct) maxDdPct = ddPct;
      curve.push({ day: r.day, time: r.time, idx, ddPct, dailyRet });
    }
    return { curve, totalReturnPct: (idx - 1) * 100, maxDdPct };
  }

  // D3 benchmark: same USD into BTC on buy days; proportional sell fraction on sell days so BTC qty never goes negative.
  function benchmark(dailyRows, btcBars, opt = {}) {
    const tz = opt.tzOffsetSec || 0, maxGap = Number.isInteger(opt.maxGap) ? opt.maxGap : MAX_GAP;
    if (!Array.isArray(dailyRows) || !dailyRows.length) return null;
    const btcPm = barPriceMap(btcBars, tz);
    if (!btcPm.size) return null;
    let btcQty = 0, btcDeposited = 0, btcWithdrawn = 0, lastP = null, gap = 0;
    const days = [], flows = [];
    for (const row of dailyRows) {
      const fp = fillPrice(btcPm, row.day, maxGap, lastP, gap);
      lastP = fp.price; gap = fp.gap;
      if (lastP == null || gap > maxGap) return null;
      let btcBuy = 0, btcSell = 0;
      if (row.buyUsd > 0) {
        btcBuy = row.buyUsd;
        btcQty += btcBuy / lastP;
        btcDeposited += btcBuy;
        flows.push({ day: row.day, amount: -btcBuy });
      }
      if (row.sellUsd > 0 && btcQty > 0) {
        const portBefore = row.value + row.sellUsd;
        const frac = row.value <= 1e-9 ? 1 : (portBefore > 0 ? Math.min(1, row.sellUsd / portBefore) : 1);
        const soldBtc = btcQty * frac;
        btcSell = soldBtc * lastP;
        btcQty -= soldBtc;
        if (btcQty <= EPS) btcQty = 0;
        btcWithdrawn += btcSell;
        flows.push({ day: row.day, amount: btcSell });
      }
      days.push({ day: row.day, time: row.time, value: btcQty * lastP, buyUsd: btcBuy, sellUsd: btcSell });
    }
    const endDay = dailyRows[dailyRows.length - 1].day;
    const btcEnding = days[days.length - 1].value;
    if (btcEnding > 0) flows.push({ day: endDay, amount: btcEnding });
    const btcTwr = twr(days);
    return {
      days, flows, btcQtyEnd: btcQty, btcDeposited, btcWithdrawn, btcEnding,
      btcProfit: (btcWithdrawn + btcEnding) - btcDeposited,
      btcXirr: xirr(flows),
      twr: btcTwr,
    };
  }

  function analyze(txs, closesByCoin, opt = {}) {
    const clean = validTxs(txs);
    const rep = PortfolioMath.replayTxs(clean);
    const excludedOversold = [], excludedNoPair = [], candidateSyms = new Set();
    for (const [sym, st] of [...rep.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (st.oversold > 0) { excludedOversold.push(sym); continue; }
      const bars = getBars(closesByCoin, sym);
      if (!Array.isArray(bars) || !bars.length) { excludedNoPair.push(sym); continue; }
      candidateSyms.add(sym);
    }
    const filtered = clean.filter(t => candidateSyms.has(t.sym));
    const dv = dailyValue(filtered, closesByCoin, opt);
    if (!dv || !dv.days.length) {
      return { empty: true, included: [], excludedOversold, excludedNoPair, excludedGap: dv ? dv.droppedGap : [], days: [], closes: [], stats: tradeStats([]) };
    }
    const bmRaw = benchmark(dv.days, getBars(closesByCoin, "BTC"), opt);
    const portFlows = [];
    for (const r of dv.days) {
      if (r.buyUsd > 0) portFlows.push({ day: r.day, amount: -r.buyUsd });
      if (r.sellUsd > 0) portFlows.push({ day: r.day, amount: r.sellUsd });
    }
    if (dv.endingValue > 0) portFlows.push({ day: dv.endDay, amount: dv.endingValue });
    const portTwr = twr(dv.days);
    const rawXirr = xirr(portFlows);
    const shortPeriod = dv.spanDays < MIN_XIRR_DAYS;
    const incSet = new Set(dv.included);
    const closes = [...rep.values()].filter(st => incSet.has(st.sym)).flatMap(st => st.closes || []).sort((a, b) => b.time - a.time);
    const bm = bmRaw ? { ...bmRaw, rawBtcXirr: bmRaw.btcXirr, btcXirr: shortPeriod ? null : bmRaw.btcXirr } : null;
    return {
      empty: false,
      included: dv.included,
      excludedOversold,
      excludedNoPair,
      excludedGap: dv.droppedGap,
      days: dv.days,
      startDay: dv.startDay,
      endDay: dv.endDay,
      spanDays: dv.spanDays,
      shortPeriod,
      totalDeposited: dv.totalDeposited,
      totalWithdrawn: dv.totalWithdrawn,
      endingValue: dv.endingValue,
      totalProfit: dv.totalProfit,
      diffProfit: bm ? dv.totalProfit - bm.btcProfit : null,
      rawXirr,
      xirr: shortPeriod ? null : rawXirr,
      periodReturnPct: portTwr.totalReturnPct,
      btcPeriodReturnPct: bm ? bm.twr.totalReturnPct : null,
      twr: portTwr,
      benchmark: bm,
      flows: portFlows,
      closes,
      stats: tradeStats(closes),
    };
  }

  return { DAY_SEC, DAY_MS, MAX_GAP, MIN_XIRR_DAYS, LOW_SAMPLE, utcDay, dayStr, dayToSec, barPriceMap, tradeStats, xirr, dailyValue, twr, benchmark, analyze };
})();
