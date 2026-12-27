// VPS public datafeed (unofficial, CORS *): the only host this tool talks to — also pinned by the page CSP connect-src.
const Feed = (() => {
  const BASE = "https://bgapidatafeed.vps.com.vn/", CHUNK = 300;

  async function get(path, ms = 15000) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(BASE + path, { signal: ctl.signal, cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const text = await r.text();
      return text.trim() ? JSON.parse(text) : [];
    } finally { clearTimeout(timer); }
  }
  const arr = v => Array.isArray(v) ? v : [];

  // Basket / exchange symbol list: VN30, VN100, HNX30, hose, hnx, upcom… (unknown key → empty body).
  const list = async key => [...new Set(arr(await get("getlistckindex/" + encodeURIComponent(key))).filter(WatchParse.isSymbol))];

  // Derivative codes (KRX style, e.g. 41I1GB000) start with a digit and come from the futures snapshot.
  const isFuture = s => /^\d/.test(s);

  async function quotes(symbols) {
    const parts = [], stocks = symbols.filter(s => !isFuture(s)), fut = symbols.filter(isFuture);
    for (let i = 0; i < stocks.length; i += CHUNK) parts.push(get("getliststockdata/" + stocks.slice(i, i + CHUNK).join(",")));
    if (fut.length) parts.push(get("getpsalldatalsnapshot/" + fut.join(",")));
    return (await Promise.all(parts)).flatMap(arr).filter(r => r && WatchParse.isSymbol(r.sym)).map(QuoteModel.quote);
  }

  const indices = async () => arr(await get("getlistindexdetail/" + Object.keys(QuoteModel.INDEX_CODES).join(","))).map(QuoteModel.index);
  // Whole-day match history (FPT ≈ 8k trades / 3.5 MB, not gzipped) → load on demand only.
  const trades = async sym => arr(await get("getliststocktrade/" + sym, 30000)).map(QuoteModel.trade);
  // Put-through trades of the last session, bonds and futures included (≈ 400 KB, not gzipped).
  const putThrough = async () => arr(await get("getlistpt", 30000));
  const universe = async () => arr(await get("getlistallstock", 30000));

  return { list, quotes, indices, trades, putThrough, universe, isFuture };
})();

// Symbol directory (name, exchange, type) cached once per Vietnam trading date; ETF / CW tabs are built from it.
const Universe = (() => {
  const KEY = "web_tool.vn-stock-price-board.universe";
  let map = new Map(), pending = null, askedDay = "", loadedDay = "";

  function fill(rows) {
    map = new Map();
    for (const r of rows) if (r && WatchParse.isSymbol(r.stock_code))
      map.set(r.stock_code, { vi: String(r.name_vn || ""), en: String(r.name_en || ""), ex: String(r.post_to || ""), type: String(r.type || "") });
    // Since late 2026 the directory leaves out futures; the snapshot still serves them by code.
    if (map.size && ![...map.values()].some(e => e.type === "D")) for (const c of DerivMath.vn30Contracts(QuoteModel.vnIso()))
      map.set(c.code, { vi: `${c.name} (${c.month})`, en: "", ex: "PS", type: "D" });
  }

  // Not loaded yet, or loaded on an earlier Vietnam date.
  const stale = () => loadedDay !== QuoteModel.vnDate();
  function load() {
    if (askedDay !== QuoteModel.vnDate()) { askedDay = QuoteModel.vnDate(); pending = null; }
    return pending ||= loadOnce().catch(e => { pending = null; throw e; });
  }
  async function loadOnce() {
    const day = QuoteModel.vnDate();
    try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && c.day === day && Array.isArray(c.rows) && c.rows.length) { fill(c.rows); loadedDay = day; return; } } catch { /* storage blocked */ }
    const rows = await Feed.universe();
    // An empty reply must not replace yesterday's directory or be cached as today's.
    if (!rows.some(r => r && WatchParse.isSymbol(r.stock_code))) throw new Error("empty symbol directory");
    fill(rows);
    loadedDay = day;
    const slim = rows.map(r => ({ stock_code: r.stock_code, name_vn: r.name_vn, name_en: r.name_en, post_to: r.post_to, type: r.type }));
    try { localStorage.setItem(KEY, JSON.stringify({ day, rows: slim })); } catch { /* quota / blocked → refetch next load */ }
  }

  const name = (sym, lang) => { const e = map.get(sym); return e ? (lang === "en" && e.en ? e.en : e.vi) : ""; };
  const ofType = t => [...map].filter(([, e]) => e.type === t).map(([s]) => s).sort();
  const has = sym => map.has(sym);
  const exchange = sym => map.get(sym)?.ex || "";
  // Quotes and VNDirect rows name the exchange of their own day; views filter by today's.
  const floorOf = q => exchange(q.sym) || q.ex;
  const ready = () => map.size > 0;
  // Exchanges that still list shares: HNX shares moved to HOSE on 2026-12-28.
  const floors = () => { const used = new Set([...map.values()].filter(e => e.type === "S").map(e => e.ex)); return ["HOSE", "HNX", "UPCOM"].filter(f => !used.size || used.has(f)); };

  const fold = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
  function search(query, lang, limit = 12) {
    const q = fold(query).trim();
    if (!q || !map.size) return [];
    const exact = [], pre = [], symIn = [], nameIn = [];
    for (const [sym, e] of map) {
      const sl = sym.toLowerCase(), nm = lang === "en" && e.en ? e.en : e.vi;
      const item = { sym, name: nm, ex: e.ex, type: e.type };
      if (sl === q) exact.push(item);
      else if (sl.startsWith(q)) pre.push(item);
      else if (sl.includes(q)) symIn.push(item);
      else if (fold(e.vi).includes(q) || fold(e.en).includes(q)) nameIn.push(item);
    }
    return [...exact, ...pre, ...symIn, ...nameIn].slice(0, limit);
  }

  return { load, name, ofType, has, exchange, floorOf, floors, ready, stale, search };
})();
