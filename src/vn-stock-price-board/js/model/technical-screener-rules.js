// Pure technical screener math (no DOM): compute daily technical snapshot & recent crossover/breakout signals, then filter rows.
const TechScreen = (() => {
  const SIG_LABELS = {
    goldenCross: "Golden Cross (MA50/200)", deathCross: "Death Cross (MA50/200)",
    crossUp200: "Vượt MA200", crossDown200: "Thủng MA200",
    macdUp: "MACD cắt lên", macdDown: "MACD cắt xuống",
    breakout20: "Vượt đỉnh 20 phiên", breakdown20: "Thủng đáy 20 phiên",
    volSpike: "KL đột biến (≥ 2×)",
  };
  const PRESETS = {
    oversoldUp: { label: "Quá bán trong xu hướng tăng (RSI ≤ 35, trên MA200)", tc: { rsiMax: "35", ma: "above200" } },
    breakoutVol: { label: "Bứt phá đỉnh 20 phiên + KL ≥ 1,5×", tc: { sig: "breakout20", sigDays: "5", volRatioMin: "1.5" } },
    goldenCross: { label: "Golden Cross mới (≤ 10 phiên)", tc: { sig: "goldenCross", sigDays: "10" } },
    macdUp: { label: "MACD cắt lên đường tín hiệu (≤ 5 phiên)", tc: { sig: "macdUp", sigDays: "5" } },
    overbought: { label: "Quá mua (RSI ≥ 70)", tc: { rsiMin: "70" } },
  };
  const LOOKBACK = 20;

  function snapshot(bars) {
    if (!Array.isArray(bars) || bars.length < 60) return null;
    const n = bars.length, c = bars.map(b => b.close), v = bars.map(b => b.volume || 0), last = c[n - 1];
    const rsiArr = TA.rsi(c, 14), ma20 = TA.sma(c, 20), ma50 = TA.sma(c, 50), ma200 = TA.sma(c, 200);
    const macd = TA.macd(c, 12, 26, 9);
    const avgVol = i => {
      if (i < 20) return 0;
      let s = 0;
      for (let k = i - 20; k < i; k++) s += v[k];
      return s / 20;
    };
    const avLast = avgVol(n - 1), volRatio = avLast > 0 ? v[n - 1] / avLast : null;
    const w52 = c.slice(-252), hi52 = Math.max(...w52), lo52 = Math.min(...w52);
    const signals = [], seen = new Set();
    const add = (kind, ago) => { if (!seen.has(kind)) { seen.add(kind); signals.push({ kind, barsAgo: ago }); } };
    const start = Math.max(21, n - LOOKBACK);
    for (let i = n - 1; i >= start; i--) {
      const ago = n - 1 - i;
      if (ma50[i] != null && ma200[i] != null && ma50[i - 1] != null && ma200[i - 1] != null) {
        if (ma50[i - 1] <= ma200[i - 1] && ma50[i] > ma200[i]) add("goldenCross", ago);
        if (ma50[i - 1] >= ma200[i - 1] && ma50[i] < ma200[i]) add("deathCross", ago);
      }
      if (ma200[i] != null && ma200[i - 1] != null) {
        if (c[i - 1] <= ma200[i - 1] && c[i] > ma200[i]) add("crossUp200", ago);
        if (c[i - 1] >= ma200[i - 1] && c[i] < ma200[i]) add("crossDown200", ago);
      }
      if (macd.line[i] != null && macd.signal[i] != null && macd.line[i - 1] != null && macd.signal[i - 1] != null) {
        if (macd.line[i - 1] <= macd.signal[i - 1] && macd.line[i] > macd.signal[i]) add("macdUp", ago);
        if (macd.line[i - 1] >= macd.signal[i - 1] && macd.line[i] < macd.signal[i]) add("macdDown", ago);
      }
      const prev20 = c.slice(i - 20, i), hi20 = Math.max(...prev20), lo20 = Math.min(...prev20);
      if (c[i] > hi20 && c[i - 1] <= hi20) add("breakout20", ago);
      if (c[i] < lo20 && c[i - 1] >= lo20) add("breakdown20", ago);
      const av = avgVol(i);
      if (av > 0 && v[i] >= 2 * av) add("volSpike", ago);
    }
    return {
      rsi: rsiArr[n - 1],
      aboveMa20: ma20[n - 1] != null ? last > ma20[n - 1] : null,
      aboveMa50: ma50[n - 1] != null ? last > ma50[n - 1] : null,
      aboveMa200: ma200[n - 1] != null ? last > ma200[n - 1] : null,
      volRatio,
      distHigh52w: hi52 > 0 ? (last / hi52 - 1) * 100 : null,
      distLow52w: lo52 > 0 ? (last / lo52 - 1) * 100 : null,
      signals,
    };
  }

  function hasCriteria(tc) {
    if (!tc) return false;
    return !!(tc.rsiMin || tc.rsiMax || tc.ma || tc.volRatioMin || tc.sig);
  }

  function filter(rows, tc) {
    if (!hasCriteria(tc)) return rows;
    const n = k => tc[k] === "" || tc[k] == null || !Number.isFinite(+tc[k]) ? null : +tc[k];
    const rsiMin = n("rsiMin"), rsiMax = n("rsiMax"), volMin = n("volRatioMin");
    const sigDays = Math.max(0, Math.min(LOOKBACK, n("sigDays") ?? 10));
    return rows.filter(r => {
      const t = r.tech;
      if (!t) return false;
      if (rsiMin != null && (t.rsi == null || t.rsi < rsiMin)) return false;
      if (rsiMax != null && (t.rsi == null || t.rsi > rsiMax)) return false;
      if (tc.ma === "above20" && t.aboveMa20 !== true) return false;
      if (tc.ma === "above50" && t.aboveMa50 !== true) return false;
      if (tc.ma === "above200" && t.aboveMa200 !== true) return false;
      if (tc.ma === "below200" && t.aboveMa200 !== false) return false;
      if (volMin != null && (t.volRatio == null || t.volRatio < volMin)) return false;
      if (tc.sig && !t.signals.some(s => s.kind === tc.sig && s.barsAgo <= sigDays)) return false;
      return true;
    });
  }

  return { snapshot, filter, hasCriteria, SIG_LABELS, PRESETS, LOOKBACK };
})();
