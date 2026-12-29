// Pure helpers for the exchange CSV import dialog: header signatures, saved column maps (cap 10), duplicate/overflow preview, before/after WAC impact, price range grouping, dd/mm/yyyy dates.
const TxCsvHelp = (() => {
  const MAX_MAPS = 10;
  const MAP_FIELDS = ["time", "pair", "side", "qty", "price", "total", "fee", "feeCoin"];
  const DAY_MS = 86400e3;
  const pad = n => String(n).padStart(2, "0");
  const fold = s => String(s ?? "").replace(/^\uFEFF/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d");
  const headerSig = header => (Array.isArray(header) ? header : []).map(h => fold(h).toLowerCase().replace(/[^a-z0-9]+/g, "")).join("|");
  // Legs of a coin-quoted pair carry a USD price converted from a daily candle that still moves, so the pair name stands in for the price.
  const keyOf = x => `${x.sym}|${x.side}|${x.qty}|${x.group ? "@" + x.note : x.price}|${x.time}`;

  function cleanMap(raw, width = Infinity) {
    const out = {};
    for (const f of MAP_FIELDS) {
      const v = raw && raw[f];
      out[f] = Number.isInteger(v) && v >= 0 && v < width ? v : null;
    }
    return out;
  }

  function cleanSavedMaps(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(), out = [];
    for (const item of raw) {
      if (!item || typeof item.sig !== "string" || !item.sig || seen.has(item.sig)) continue;
      seen.add(item.sig);
      const df = item.dateFormat === "DMY" || item.dateFormat === "MDY" ? item.dateFormat : "";
      const decimal = item.decimal === "," || item.decimal === "." ? item.decimal : "";
      out.push({ sig: item.sig, map: cleanMap(item.map), utc: item.utc !== false, dateFormat: df, decimal, at: Number.isFinite(+item.at) ? +item.at : 0 });
      if (out.length >= MAX_MAPS) break;
    }
    return out;
  }

  function saveHeaderMap(savedList, header, map, opt = {}) {
    const sig = headerSig(header);
    if (!sig) return cleanSavedMaps(savedList);
    const df = opt.dateFormat === "DMY" || opt.dateFormat === "MDY" ? opt.dateFormat : "";
    const decimal = opt.decimal === "," || opt.decimal === "." ? opt.decimal : "";
    const entry = { sig, map: cleanMap(map, Array.isArray(header) ? header.length : Infinity), utc: opt.utc !== false, dateFormat: df, decimal, at: Date.now() };
    const rest = cleanSavedMaps(savedList).filter(x => x.sig !== sig);
    return [entry, ...rest].slice(0, MAX_MAPS);
  }

  function findHeaderMap(savedList, header) {
    const sig = headerSig(header);
    if (!sig) return null;
    const hit = cleanSavedMaps(savedList).find(x => x.sig === sig);
    if (!hit) return null;
    return { ...hit, map: cleanMap(hit.map, Array.isArray(header) ? header.length : Infinity) };
  }

  function requiredMissing(map) {
    const m = map || {}, miss = [];
    for (const f of ["time", "pair", "side"]) if (!Number.isInteger(m[f])) miss.push(f);
    const hasQ = Number.isInteger(m.qty), hasP = Number.isInteger(m.price), hasT = Number.isInteger(m.total);
    if ((hasQ ? 1 : 0) + (hasP ? 1 : 0) + (hasT ? 1 : 0) < 2) {
      if (!hasQ) miss.push("qty");
      if (!hasP) miss.push("price");
    }
    return miss;
  }

  function countDuplicates(existingTxs, candidateTxs, max = 5000) {
    const have = new Map();
    for (const x of Array.isArray(existingTxs) ? existingTxs : []) {
      const k = keyOf(x);
      have.set(k, (have.get(k) || 0) + 1);
    }
    const fresh = [];
    let duplicate = 0;
    for (const x of Array.isArray(candidateTxs) ? candidateTxs : []) {
      const k = keyOf(x), left = have.get(k) || 0;
      if (left > 0) { have.set(k, left - 1); duplicate++; }
      else fresh.push(x);
    }
    const cur = Array.isArray(existingTxs) ? existingTxs.length : 0;
    const room = Math.max(0, max - cur);
    const overflow = Math.max(0, fresh.length - room);
    const accepted = fresh.slice(0, room);
    return { duplicate, fresh, accepted, overflow, toAdd: accepted.length };
  }

  // Matches TxLog.merge sort order so preview impact equals post-import replay.
  function computeImpact(existingTxs, freshTxs) {
    const existing = Array.isArray(existingTxs) ? existingTxs : [];
    const fresh = Array.isArray(freshTxs) ? freshTxs : [];
    const before = PortfolioMath.replayTxs(existing);
    const combined = [...existing, ...fresh].sort((a, b) => (b.time || 0) - (a.time || 0));
    const after = PortfolioMath.replayTxs(combined);
    const syms = [...new Set([...before.keys(), ...after.keys()])].sort();
    const out = [];
    for (const sym of syms) {
      const b = before.get(sym) || { qty: 0, cost: 0, oversold: 0 };
      const a = after.get(sym) || { qty: 0, cost: 0, oversold: 0 };
      const changed = Math.abs(b.qty - a.qty) > 1e-12 || Math.abs(b.cost - a.cost) > 1e-9 || Math.abs(b.oversold - a.oversold) > 1e-12;
      if (changed) out.push({ sym, beforeQty: b.qty, afterQty: a.qty, beforeCost: b.cost, afterCost: a.cost, beforeOver: b.oversold, afterOver: a.oversold });
    }
    return out;
  }

  function groupNeedPrices(needPrice) {
    const map = new Map();
    for (const item of Array.isArray(needPrice) ? needPrice : []) {
      const coin = String(item && item.coin || "").toUpperCase();
      const day = String(item && item.day || "");
      if (!CoinParse.isSymbol(coin) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      let g = map.get(coin);
      if (!g) { g = { coin, minDay: day, maxDay: day }; map.set(coin, g); }
      if (day < g.minDay) g.minDay = day;
      if (day > g.maxDay) g.maxDay = day;
    }
    return [...map.values()].sort((a, b) => a.coin.localeCompare(b.coin));
  }

  function extractDailyPrices(coin, bars, tzOffsetSec = 0) {
    const sym = String(coin || "").toUpperCase(), out = {};
    if (!CoinParse.isSymbol(sym) || !Array.isArray(bars)) return out;
    for (const b of bars) {
      if (!b || !Number.isFinite(b.time) || !Number.isFinite(b.close) || !(b.close > 0)) continue;
      const day = new Date((b.time - tzOffsetSec) * 1000).toISOString().slice(0, 10);
      out[TxCsv.priceKey(sym, day)] = b.close;
    }
    return out;
  }

  function fmtDmy(ts, dateOnly = false) {
    if (!Number.isFinite(ts) || ts <= 0) return "";
    const d = new Date(ts);
    if (Number.isNaN(+d)) return "";
    const useUtc = dateOnly || (ts >= DAY_MS && ts % DAY_MS === 0);
    return useUtc
      ? `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`
      : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  const todayDmy = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const isoToDmy = iso => {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
  };
  function parseDmy(raw) {
    const s = String(raw ?? "").trim();
    if (!/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}$/.test(s)) return { error: "Ngày phải theo dạng dd/mm/yyyy (VD: 15/05/2026)" };
    const r = TxCsv.parseTime(s, { dateFormat: "DMY" });
    return r.error ? r : { time: r.time, dateOnly: true };
  }

  return { MAX_MAPS, MAP_FIELDS, keyOf, headerSig, cleanSavedMaps, saveHeaderMap, findHeaderMap, requiredMissing, countDuplicates, computeImpact, groupNeedPrices, extractDailyPrices, fmtDmy, todayDmy, isoToDmy, parseDmy };
})();
