// Pure Deribit options chain maths (no DOM / network): name parser, expiry grouping, P/C ratios, max pain, ATM IV, implied move, DVOL percentile.
const OptionsMath = (() => {
  const DAY_MS = 86400e3;
  const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  const NAME_RE = /^([A-Z0-9]+)-(\d{1,2})([A-Z]{3})(\d{2})-(\d+(?:\.\d+)?)-([CP])$/;
  const isPos = v => Number.isFinite(v) && v > 0;
  const nonNeg = v => Number.isFinite(v) && v >= 0 ? v : 0;

  // Deribit options settle at 08:00 UTC on expiry day.
  function parseExpiry(dayStr, monStr, yrStr) {
    const mon = MONTHS[monStr];
    if (mon == null) return null;
    const day = Number(dayStr), year = 2000 + Number(yrStr);
    const ms = Date.UTC(year, mon, day, 8, 0, 0);
    const d = new Date(ms);
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== mon || d.getUTCDate() !== day) return null;
    return ms;
  }

  function parseName(name) {
    if (typeof name !== "string") return null;
    const m = NAME_RE.exec(name.trim());
    if (!m) return null;
    const expiryMs = parseExpiry(m[2], m[3], m[4]);
    const strike = Number(m[5]);
    if (expiryMs == null || !isPos(strike)) return null;
    return { currency: m[1], expiry: m[2] + m[3] + m[4], expiryMs, strike, side: m[6] };
  }

  function maxPain(strikes) {
    if (!Array.isArray(strikes) || !strikes.length) return null;
    let total = 0;
    for (const s of strikes) total += nonNeg(s.callOI) + nonNeg(s.putOI);
    if (total <= 0) return null;
    const sorted = strikes.slice().sort((a, b) => a.strike - b.strike);
    let bestK = null, bestPain = Infinity;
    for (const cand of sorted) {
      const K = cand.strike;
      let pain = 0;
      for (const s of sorted) {
        pain += nonNeg(s.callOI) * Math.max(K - s.strike, 0) + nonNeg(s.putOI) * Math.max(s.strike - K, 0);
      }
      if (pain < bestPain) { bestPain = pain; bestK = K; }
    }
    return bestK == null ? null : { strike: bestK, payout: bestPain };
  }

  function strikeIv(s) {
    const c = isPos(s.callIv) ? s.callIv : null;
    const p = isPos(s.putIv) ? s.putIv : null;
    if (c != null && p != null) return (c + p) / 2;
    return c != null ? c : p;
  }

  function atmIv(strikes, spot) {
    if (!isPos(spot) || !Array.isArray(strikes) || !strikes.length) return null;
    let lo = null, hi = null;
    for (const s of strikes) {
      const iv = strikeIv(s);
      if (iv == null || !isPos(s.strike)) continue;
      if (s.strike === spot) return iv;
      if (s.strike < spot) { if (!lo || s.strike > lo.k) lo = { k: s.strike, iv }; }
      else { if (!hi || s.strike < hi.k) hi = { k: s.strike, iv }; }
    }
    if (lo && hi) return lo.iv + (hi.iv - lo.iv) * (spot - lo.k) / (hi.k - lo.k);
    return lo ? lo.iv : hi ? hi.iv : null;
  }

  function impliedMove(ivPct, daysLeft) {
    if (!isPos(ivPct) || !Number.isFinite(daysLeft) || daysLeft <= 0) return null;
    return ivPct * Math.sqrt(daysLeft / 365);
  }

  function analyzeBook(rows, nowMs = Date.now(), filterCurrency = null) {
    const curFilter = filterCurrency ? String(filterCurrency).toUpperCase() : null;
    const groups = new Map();
    let skipped = 0, count = 0, totalCallOI = 0, totalPutOI = 0, totalCallVol = 0, totalPutVol = 0, totalOiUsd = 0, underlying = null;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || typeof r !== "object") { skipped++; continue; }
      const p = parseName(r.instrument_name);
      if (!p || (curFilter && p.currency !== curFilter)) { skipped++; continue; }
      count++;
      let g = groups.get(p.expiry);
      if (!g) {
        g = { expiry: p.expiry, expiryMs: p.expiryMs, count: 0, callOI: 0, putOI: 0, callVol: 0, putVol: 0, underlying: null, strikes: new Map() };
        groups.set(p.expiry, g);
      }
      g.count++;
      const u = isPos(r.underlying_price) ? r.underlying_price : isPos(r.estimated_delivery_price) ? r.estimated_delivery_price : null;
      if (u != null) { if (g.underlying == null) g.underlying = u; if (underlying == null) underlying = u; }
      const oi = nonNeg(Number(r.open_interest));
      const vol = nonNeg(Number(r.volume));
      const iv = isPos(Number(r.mark_iv)) ? Number(r.mark_iv) : null;
      let st = g.strikes.get(p.strike);
      if (!st) { st = { strike: p.strike, callOI: 0, putOI: 0, callVol: 0, putVol: 0, callIv: null, putIv: null }; g.strikes.set(p.strike, st); }
      if (p.side === "C") { g.callOI += oi; g.callVol += vol; totalCallOI += oi; totalCallVol += vol; st.callOI += oi; st.callVol += vol; if (iv != null) st.callIv = iv; }
      else { g.putOI += oi; g.putVol += vol; totalPutOI += oi; totalPutVol += vol; st.putOI += oi; st.putVol += vol; if (iv != null) st.putIv = iv; }
    }
    const expiries = [...groups.values()].map(g => {
      const strikes = [...g.strikes.values()].sort((a, b) => a.strike - b.strike);
      const totalOI = g.callOI + g.putOI;
      const spot = g.underlying != null ? g.underlying : underlying;
      const oiUsd = isPos(spot) ? totalOI * spot : null;
      if (oiUsd != null) totalOiUsd += oiUsd;
      const rawDays = (g.expiryMs - nowMs) / DAY_MS;
      const expired = rawDays <= 0;
      const daysLeft = expired ? 0 : rawDays;
      const mp = maxPain(strikes);
      const mpStrike = mp ? mp.strike : null;
      const iv = atmIv(strikes, spot);
      return {
        expiry: g.expiry, expiryMs: g.expiryMs, count: g.count,
        daysLeft, expired, underlying: spot,
        callOI: g.callOI, putOI: g.putOI, totalOI, oiUsd,
        callVol: g.callVol, putVol: g.putVol,
        pcOi: g.callOI > 0 ? g.putOI / g.callOI : null,
        pcVol: g.callVol > 0 ? g.putVol / g.callVol : null,
        maxPain: mpStrike,
        distPct: mpStrike != null && isPos(spot) ? (mpStrike - spot) / spot * 100 : null,
        iv, movePct: impliedMove(iv, daysLeft),
        strikes,
      };
    }).sort((a, b) => a.expiryMs - b.expiryMs);
    const nearest7d = expiries.find(x => x.daysLeft >= 7 && x.iv != null) || null;
    return {
      expiries, count, skipped, underlying,
      totalCallOI, totalPutOI, totalOI: totalCallOI + totalPutOI, totalOiUsd,
      totalCallVol, totalPutVol,
      pcOi: totalCallOI > 0 ? totalPutOI / totalCallOI : null,
      pcVol: totalCallVol > 0 ? totalPutVol / totalCallVol : null,
      nearest7d,
    };
  }

  function analyzeDvol(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    const byT = new Map();
    for (const r of rows) {
      if (!Array.isArray(r) || r.length < 5) continue;
      const t = Number(r[0]), c = Number(r[4]);
      if (Number.isFinite(t) && isPos(c)) byT.set(t, c);
    }
    const series = [...byT.entries()].sort((a, b) => a[0] - b[0]).map(([t, c]) => ({ t, value: c }));
    if (!series.length) return null;
    const last = series[series.length - 1];
    let min = Infinity, max = -Infinity, le = 0;
    for (const s of series) {
      if (s.value < min) min = s.value;
      if (s.value > max) max = s.value;
      if (s.value <= last.value) le++;
    }
    return { series, current: last.value, at: last.t, min, max, percentile: le / series.length * 100 };
  }

  return { parseName, parseExpiry, maxPain, atmIv, impliedMove, analyzeBook, analyzeDvol, DAY_MS };
})();
