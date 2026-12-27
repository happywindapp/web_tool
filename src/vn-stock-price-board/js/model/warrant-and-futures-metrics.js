// Pure derivative math (no DOM): Covered Warrant (CW) break-even / premium / gearing / moneyness / days left, and VN30F intraday basis chart SVG.
const DerivMath = (() => {
  const parseRatio = s => {
    const m = /^([\d.,]+)\s*:\s*([\d.,]+)/.exec(String(s || "").trim());
    if (m) {
      const a = parseFloat(m[1].replace(",", ".")), b = parseFloat(m[2].replace(",", "."));
      return Number.isFinite(a) && Number.isFinite(b) && b > 0 ? a / b : NaN;
    }
    const v = parseFloat(String(s || "").replace(",", "."));
    return Number.isFinite(v) && v > 0 ? v : NaN;
  };

  function toIso(s) {
    const t = String(s || "").trim();
    if (/^\d{8}$/.test(t)) return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
    const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    return "";
  }

  function daysLeft(dateStr, todayIso) {
    const iso = toIso(dateStr);
    if (!iso || !todayIso) return { calDays: null, tradeDays: null };
    const a = Date.UTC(+todayIso.slice(0, 4), +todayIso.slice(5, 7) - 1, +todayIso.slice(8, 10));
    const b = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
    const calDays = Math.round((b - a) / 86400e3);
    let tradeDays = null;
    if (typeof TradingDays !== "undefined") {
      const c = TradingDays.countTradingDays(todayIso, iso);
      if (Number.isFinite(c)) tradeDays = c;
    }
    return { calDays, tradeDays };
  }

  function cwMetrics(q, uQuote, todayIso) {
    if (!q || !q.cw) return null;
    const cwPx = q.last || q.ref || 0;
    const uPx = uQuote ? (uQuote.last || uQuote.ref || 0) : 0;
    const strikeK = q.cw.strike > 1000 ? q.cw.strike / 1000 : q.cw.strike;
    const ratio = parseRatio(q.cw.ratio);
    const breakEven = strikeK > 0 && ratio > 0 && cwPx > 0 ? strikeK + cwPx * ratio : null;
    const premiumPct = breakEven && uPx > 0 ? (breakEven / uPx - 1) * 100 : null;
    const gearing = uPx > 0 && cwPx > 0 && ratio > 0 ? uPx / (cwPx * ratio) : null;
    const moneyness = uPx > 0 && strikeK > 0 ? (uPx > strikeK * 1.01 ? "ITM" : uPx < strikeK * 0.99 ? "OTM" : "ATM") : "";
    const left = daysLeft(q.cw.lastTrade || q.cw.maturity, todayIso);
    return {
      underlying: q.cw.underlying, issuer: q.cw.issuer, uPx, uRef: uQuote ? uQuote.ref || 0 : 0, uPct: uQuote && uQuote.last ? uQuote.pct : null,
      strikeK, ratio, breakEven, premiumPct, gearing, moneyness, calDays: left.calDays, tradeDays: left.tradeDays,
    };
  }

  // Align VN30F and VN30 1-minute bars on their latest shared Vietnam session.
  function basisSeries(futBars, vn30Bars) {
    if (!Array.isArray(futBars) || !Array.isArray(vn30Bars) || !futBars.length || !vn30Bars.length) return null;
    const idxMap = new Map(vn30Bars.map(b => [b.time, b.close]));
    const dayOf = t => Math.floor((t + 7 * 3600) / 86400);
    const matched = [];
    for (const b of futBars) {
      const v = idxMap.get(b.time);
      if (Number.isFinite(v) && Number.isFinite(b.close)) matched.push({ time: b.time, day: dayOf(b.time), fut: b.close, vn30: v, basis: b.close - v });
    }
    if (!matched.length) return null;
    const latestDay = matched[matched.length - 1].day;
    const pts = matched.filter(p => p.day === latestDay);
    let min = Infinity, max = -Infinity;
    for (const p of pts) { if (p.basis < min) min = p.basis; if (p.basis > max) max = p.basis; }
    return { pts, min, max, last: pts[pts.length - 1].basis, day: latestDay };
  }

  function basisSvg(series, w = 600, h = 150) {
    if (!series || !series.pts.length) return "";
    const pad = { l: 6, r: 48, t: 10, b: 18 }, cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
    let lo = Math.min(series.min, 0), hi = Math.max(series.max, 0);
    if (hi - lo < 1) { hi += 1; lo -= 1; }
    const n = series.pts.length;
    const x = i => Math.round((pad.l + (n > 1 ? i / (n - 1) : 0.5) * cw) * 10) / 10;
    const y = v => Math.round((pad.t + (hi - v) / (hi - lo) * ch) * 10) / 10;
    const y0 = y(0), path = series.pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.basis)}`).join("");
    const tone = series.last > 0 ? "up" : series.last < 0 ? "down" : "ref";
    const fmt = v => (v > 0 ? "+" : "") + v.toFixed(1);
    return `<svg viewBox="0 0 ${w} ${h}" class="chart basis-chart" role="img">`
      + `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y0}" y2="${y0}" class="refline"/>`
      + `<path d="${path}" class="pl ${tone}"/>`
      + `<text x="${w - pad.r + 4}" y="${y(hi) + 4}" class="ax">${fmt(hi)}</text>`
      + `<text x="${w - pad.r + 4}" y="${y0 + 4}" class="ax ref">0.0</text>`
      + `<text x="${w - pad.r + 4}" y="${y(lo) + 4}" class="ax">${fmt(lo)}</text></svg>`;
  }

  // KRX code letter of the contract year: 2026 = G, 2027 = H; I, O and U are not used.
  const YEARS = "ABCDEFGHJKLMNPQRSTVW";
  // The four VN30F contracts trading on a date (this month, next month, next two quarter ends) → [{ code, name: "VN30F2701", month: "01/2027" }].
  function vn30Contracts(iso) {
    const near = TradingDays.nextFuturesExpiry(iso);
    if (!near) return [];
    const n = near.year * 12 + near.month - 1, list = [n, n + 1];
    for (let i = n + 2; list.length < 4; i++) if (i % 3 === 2) list.push(i);
    return list.map(i => { const y = Math.floor(i / 12), m = i % 12 + 1, mm = String(m).padStart(2, "0"); return { code: `41I1${YEARS[y - 2020]}${m.toString(16).toUpperCase()}000`, name: `VN30F${y % 100}${mm}`, month: `${mm}/${y}` }; });
  }

  return { vn30Contracts, parseRatio, toIso, daysLeft, cwMetrics, basisSeries, basisSvg };
})();
