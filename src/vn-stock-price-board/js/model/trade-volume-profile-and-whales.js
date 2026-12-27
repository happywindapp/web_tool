// Pure trade-tape analysis (no DOM): Volume-by-Price profile and large-order ("whale") breakdown.
const TradeAnalysis = (() => {
  // VPS trade price is thousand VND and volume is 10-share lots (bonds: lot 1) → value in VND = price * 1000 * vol * lot.
  const valVnd = (t, isFut = false, lot = 10) => isFut ? 0 : (t.price || 0) * (t.vol || 0) * 1000 * lot;
  const valBn = (t, isFut = false, lot = 10) => valVnd(t, isFut, lot) / 1e9;
  const THRESHOLDS = [0, 0.2, 0.5, 1, 2, 5];

  // Aggregate matched volume by exact price level (sorted high → low), identify Point of Control (POC).
  function profile(trades, scale = 100) {
    const map = new Map();
    for (const t of trades || []) {
      if (!t.price || !t.vol) continue;
      const key = Math.round(t.price * scale);
      let row = map.get(key);
      if (!row) { row = { price: key / scale, buy: 0, sell: 0, other: 0, total: 0 }; map.set(key, row); }
      if (t.side === "B") row.buy += t.vol;
      else if (t.side === "S") row.sell += t.vol;
      else row.other += t.vol;
      row.total += t.vol;
    }
    const levels = [...map.values()].sort((a, b) => b.price - a.price);
    let poc = null, maxVol = 0, totVol = 0;
    for (const lv of levels) {
      totVol += lv.total;
      if (lv.total > maxVol) { maxVol = lv.total; poc = lv.price; }
    }
    return { levels, poc, maxVol, totVol };
  }

  // Split trades into large orders (value >= minBn billion VND) vs. small orders.
  function whales(trades, minBn = 1, isFut = false, lot = 10) {
    const min = Math.max(0, +minBn || 0);
    const big = { B: 0, S: 0, other: 0, count: 0, valBn: 0 };
    const small = { B: 0, S: 0, other: 0, count: 0, valBn: 0 };
    const list = [];
    for (const t of trades || []) {
      const v = valBn(t, isFut, lot);
      const isBig = min > 0 ? v >= min : true;
      const b = isBig ? big : small;
      if (t.side === "B") b.B += t.vol;
      else if (t.side === "S") b.S += t.vol;
      else b.other += t.vol;
      b.count++;
      b.valBn += v;
      if (isBig) list.push({ ...t, valBn: v });
    }
    return { minBn: min, big, small, list };
  }

  return { valVnd, valBn, profile, whales, THRESHOLDS };
})();
