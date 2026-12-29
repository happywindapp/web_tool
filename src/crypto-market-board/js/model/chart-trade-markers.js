// Pure mapper from UTC TxLog entries onto Binance kline bars (whose bar.time already includes Spot.TZ).
const TradeMarkers = (() => {
  const DAY = 86400, DAY_MS = 86400e3;
  const IV_SEC = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": DAY, "1w": 7 * DAY };
  const isDateOnly = tx => typeof tx.dateOnly === "boolean" ? tx.dateOnly : (tx.time >= DAY_MS && tx.time % DAY_MS === 0);
  const trim = s => s.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");

  function shortQty(q) {
    if (!Number.isFinite(q) || q <= 0) return "0";
    if (q >= 1e9) return trim((q / 1e9).toFixed(1)) + "B";
    if (q >= 1e6) return trim((q / 1e6).toFixed(1)) + "M";
    if (q >= 1e3) return trim((q / 1e3).toFixed(1)) + "K";
    if (q >= 1) return trim(q.toFixed(2));
    if (q >= 0.01) return trim(q.toFixed(3));
    const dec = Math.min(8, Math.max(4, 1 - Math.floor(Math.log10(q))));
    return trim(q.toFixed(dec));
  }

  function barEndUtc(barTime, interval, tz) {
    const startUtc = barTime - tz;
    if (interval === "1M") {
      const d = new Date(startUtc * 1000);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000;
    }
    return startUtc + (IV_SEC[interval] || DAY);
  }

  // Last index where bars[i].time - tz <= targetUtc, or -1 if targetUtc is before bars[0].
  function lastBarAtOrBefore(bars, targetUtc, tz) {
    let lo = 0, hi = bars.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].time - tz <= targetUtc) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return ans;
  }

  // First index where bars[i].time - tz >= startUtc, or bars.length if none.
  function firstBarAtOrAfter(bars, startUtc, tz) {
    let lo = 0, hi = bars.length - 1, ans = bars.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].time - tz >= startUtc) { ans = mid; hi = mid - 1; }
      else lo = mid + 1;
    }
    return ans;
  }

  function mapTrades(txs, bars, opt = {}) {
    const sym = opt.sym || "", interval = opt.interval || "1d";
    const tz = Number.isFinite(opt.tzOffsetSec) ? opt.tzOffsetSec : 0;
    const list = (Array.isArray(txs) ? txs : []).filter(t => t && (!sym || t.sym === sym)
      && (t.side === "buy" || t.side === "sell")
      && Number.isFinite(t.qty) && t.qty > 0
      && Number.isFinite(t.price) && t.price >= 0
      && Number.isFinite(t.time) && t.time > 0);
    if (!Array.isArray(bars) || !bars.length || !list.length) return { markers: [], mapped: 0, dropped: list.length };

    const intraday = (IV_SEC[interval] || DAY) < DAY;
    const firstUtc = bars[0].time - tz;
    const lastEndUtc = barEndUtc(bars[bars.length - 1].time, interval, tz);
    const groups = new Map();
    let mapped = 0, dropped = 0;

    for (const tx of list) {
      const txUtc = tx.time / 1000;
      let idx = -1;
      if (intraday && isDateOnly(tx)) {
        const dayStart = Math.floor(txUtc / DAY) * DAY;
        const i = firstBarAtOrAfter(bars, dayStart, tz);
        if (i < bars.length && bars[i].time - tz < dayStart + DAY) idx = i;
      } else if (txUtc >= firstUtc && txUtc < lastEndUtc) {
        idx = lastBarAtOrBefore(bars, txUtc, tz);
      }
      if (idx < 0) { dropped++; continue; }
      const time = bars[idx].time, key = `${time}|${tx.side}`;
      let g = groups.get(key);
      if (!g) {
        g = { time, side: tx.side, qty: 0, count: 0, notional: 0, fee: 0 };
        groups.set(key, g);
      }
      g.qty += tx.qty;
      g.count += 1;
      g.notional += tx.qty * tx.price;
      g.fee += Number.isFinite(tx.fee) && tx.fee > 0 ? tx.fee : 0;
      mapped++;
    }

    const markers = [...groups.values()]
      .sort((a, b) => a.time - b.time || (a.side === "buy" ? -1 : 1))
      .map(g => ({ ...g, avgPrice: g.qty > 0 ? g.notional / g.qty : 0, position: g.side === "buy" ? "belowBar" : "aboveBar" }));
    return { markers, mapped, dropped };
  }

  return { mapTrades, shortQty, isDateOnly };
})();
