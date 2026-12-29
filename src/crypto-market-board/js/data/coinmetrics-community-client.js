// Coin Metrics Community API v4 client (CC BY-NC 4.0, non-commercial use with attribution):
// MVRV + PriceUSD full history and Exchange In/Out USD (2 years). Memory cache only (ttl 6h, NO sessionStorage persist).
const CoinMetrics = (() => {
  const BASE = "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics";
  const SOURCE_URL = "https://coinmetrics.io/community-network-data/";
  const ASSETS = new Set(["btc", "eth"]);
  const TTL = 6 * 3600e3;
  const MAX_PAGES = 3;
  const TWO_YEARS_MS = 2 * 366 * 86400000;

  const checkAsset = a => {
    const k = String(a || "").toLowerCase();
    if (!ASSETS.has(k)) throw new Error(`Unsupported Coin Metrics asset: ${k}`);
    return k;
  };
  const toNum = v => {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const toDaySec = iso => {
    if (typeof iso !== "string" || iso.length < 10) return null;
    const ms = Date.parse(iso.slice(0, 10) + "T00:00:00Z");
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  };
  const startDateTwoYears = () => new Date(Math.floor((Date.now() - TWO_YEARS_MS) / 86400000) * 86400000).toISOString().slice(0, 10);

  async function fetchPages(baseUrl) {
    const rows = [], seen = new Set();
    let token = "";
    for (let i = 0; i < MAX_PAGES; i++) {
      const url = token ? `${baseUrl}&next_page_token=${encodeURIComponent(token)}` : baseUrl;
      const json = await Http.json(url, { ttl: TTL, timeout: 30000 });
      if (!json || !Array.isArray(json.data)) throw new Error("Coin Metrics invalid response");
      rows.push(...json.data);
      const next = typeof json.next_page_token === "string" ? json.next_page_token : "";
      if (!next || seen.has(next)) break;
      seen.add(next);
      token = next;
    }
    return rows;
  }

  async function valuation(asset) {
    const a = checkAsset(asset);
    const raw = await fetchPages(`${BASE}?assets=${a}&metrics=CapMVRVCur,PriceUSD&page_size=10000`);
    const out = [];
    for (const r of raw) {
      if (!r || typeof r !== "object") continue;
      const t = toDaySec(r.time), mvrv = toNum(r.CapMVRVCur), price = toNum(r.PriceUSD);
      if (t == null || (mvrv == null && price == null)) continue;
      const flash = r["CapMVRVCur-status"] === "flash" || r["PriceUSD-status"] === "flash";
      out.push({ t, mvrv, price, flash });
    }
    return out;
  }

  async function flows(asset) {
    const a = checkAsset(asset);
    const raw = await fetchPages(`${BASE}?assets=${a}&metrics=FlowInExUSD,FlowOutExUSD&start_time=${startDateTwoYears()}&page_size=10000`);
    const out = [];
    for (const r of raw) {
      if (!r || typeof r !== "object") continue;
      const t = toDaySec(r.time), inUsd = toNum(r.FlowInExUSD), outUsd = toNum(r.FlowOutExUSD);
      if (t == null || (inUsd == null && outUsd == null)) continue;
      const flash = r["FlowInExUSD-status"] === "flash" || r["FlowOutExUSD-status"] === "flash";
      out.push({ t, inUsd, outUsd, flash });
    }
    return out;
  }

  return { valuation, flows, SOURCE_URL, ASSETS: ["btc", "eth"] };
})();
