// Binance USDⓈ-M perpetuals (public): mark / index / funding for every contract, 24h stats, and per-contract history
// (open interest, long/short account ratio, top-trader positions, taker buy/sell volume, funding) — the CryptoQuant / Coinglass view.
const Futures = (() => {
  const API = "https://fapi.binance.com";
  const get = (path, ttl = 0) => Http.json(API + path, { ttl, timeout: 25000 });

  // "1000PEPEUSDT" → { sym: "PEPE", mult: 1000 } unless spot lists the prefixed name itself (1000SATS).
  function base(pair, hasSpot) {
    const b = pair.replace(/USDT$/, ""), m = /^(1000000|1000)([A-Z0-9]+)$/.exec(b);
    if (m && !hasSpot(b)) return { sym: m[2], mult: +m[1] };
    return { sym: b, mult: 1 };
  }

  // Stock / metal / FX perpetuals share tickers with coins (COIN, META…) and are left out of every crypto view; list refreshed hourly.
  let tradfi = new Set(), tradfiAt = 0, skipped = 0;
  async function loadTradfi() {
    if (Date.now() - tradfiAt < 3600e3) return;
    try {
      const j = await get("/fapi/v1/exchangeInfo");
      tradfi = new Set(j.symbols.filter(s => String(s.contractType).startsWith("TRADIFI")).map(s => s.symbol)); tradfiAt = Date.now();
    } catch (e) { if (!tradfiAt) throw e; console.warn("Futures.loadTradfi - keep previous list", e.message); }
  }

  // Every live USDT coin perpetual → { pair, sym, mult, last, pct, qvol, high, low, mark, index, rate (% per period), hours (period), funding (%/8h), next (ms), basis (%) }.
  async function board(hasSpot = () => false, ttl = 0) {
    const [prem, tick, info] = await Promise.all([get("/fapi/v1/premiumIndex", ttl), get("/fapi/v1/ticker/24hr", ttl), get("/fapi/v1/fundingInfo", 600e3), loadTradfi()]);
    const hoursOf = new Map(info.map(x => [x.symbol, +x.fundingIntervalHours]));
    const t24 = new Map(tick.map(t => [t.symbol, t])), fresh = Date.now() - 2 * 864e5, out = [];
    let left = 0;
    for (const p of prem) {
      const t = t24.get(p.symbol);
      if (!p.symbol.endsWith("USDT") || !t || +t.closeTime < fresh || !(+p.markPrice > 0)) continue;
      if (tradfi.has(p.symbol)) { left++; continue; }
      const mark = +p.markPrice, index = +p.indexPrice, b = base(p.symbol, hasSpot), rate = +p.lastFundingRate * 100, hours = hoursOf.get(p.symbol) || 8;
      out.push({ pair: p.symbol, sym: b.sym, mult: b.mult, last: +t.lastPrice, pct: +t.priceChangePercent, qvol: +t.quoteVolume, high: +t.highPrice, low: +t.lowPrice,
        mark, index, rate, hours, funding: DerivMath.per8h(rate, hours), next: +p.nextFundingTime, basis: index ? (mark / index - 1) * 100 : null });
    }
    skipped = left;
    return out;
  }

  const P = { "1h": "1h", "4h": "4h", "1d": "1d" };
  const hist = (path, pair, period, limit) => get(`${path}?symbol=${pair}&period=${P[period] || "1d"}&limit=${limit}`, 60e3);
  // → [{ t, oi (coins), oiv (USD) }]
  const openInterest = async (pair, period = "1d", limit = 30) => (await hist("/futures/data/openInterestHist", pair, period, limit)).map(x => ({ t: x.timestamp, oi: +x.sumOpenInterest, oiv: +x.sumOpenInterestValue }));
  // → [{ t, long (0–1), short, ratio }]
  const ratio = x => ({ t: x.timestamp, long: +x.longAccount, short: +x.shortAccount, ratio: +x.longShortRatio });
  const longShort = async (pair, period = "1d", limit = 30) => (await hist("/futures/data/globalLongShortAccountRatio", pair, period, limit)).map(ratio);
  const topTraders = async (pair, period = "1d", limit = 30) => (await hist("/futures/data/topLongShortPositionRatio", pair, period, limit)).map(ratio);
  // → [{ t, buy, sell (coin volume), ratio }]
  const taker = async (pair, period = "1d", limit = 30) => (await hist("/futures/data/takerlongshortRatio", pair, period, limit)).map(x => ({ t: x.timestamp, buy: +x.buyVol, sell: +x.sellVol, ratio: +x.buySellRatio }));
  // Last `days` days → [{ t, rate (%/8h) }] oldest first
  const funding = async (pair, hours = 8, days = 20) => DerivMath.history8h((await get(`/fapi/v1/fundingRate?symbol=${pair}&limit=${Math.min(1000, Math.ceil(days * 24 / hours))}`, 60e3)).map(x => ({ t: +x.fundingTime, rate: +x.fundingRate * 100 })), hours).filter(x => x.t >= Date.now() - days * 864e5);

  // Snapshot current OI + 24h % change for a list of pairs (pooled concurrency 6, cached 5 min).
  const oiMemo = new Map();
  async function oiBatch(pairs, limit = 20) {
    const list = (pairs || []).slice(0, limit), out = new Map(), jobs = [];
    const now = Date.now();
    for (const p of list) {
      const hit = oiMemo.get(p);
      if (hit && now - hit.at < 300e3) out.set(p, hit.data);
      else jobs.push(p);
    }
    await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, async () => {
      while (jobs.length) {
        const p = jobs.shift();
        try {
          const h = await openInterest(p, "1d", 2);
          if (h && h.length) {
            const cur = h.at(-1), prev = h.length > 1 ? h[0] : null;
            const d = { oiv: cur.oiv, oi: cur.oi, oiPct24h: prev && prev.oiv > 0 ? (cur.oiv / prev.oiv - 1) * 100 : null };
            oiMemo.set(p, { at: Date.now(), data: d }); out.set(p, d);
          }
        } catch { /* skip single pair failure */ }
      }
    }));
    return out;
  }

  return { board, base, isTradfi: pair => tradfi.has(pair), tradfiCount: () => skipped, openInterest, longShort, topTraders, taker, funding, oiBatch };
})();
