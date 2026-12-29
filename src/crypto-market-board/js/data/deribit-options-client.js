// Deribit public options API v2 client (no auth, CORS echoes Origin): book summary (ttl 60s) and 365d DVOL index (ttl 10m).
const DeribitOptions = (() => {
  const BASE = "https://www.deribit.com/api/v2/public";
  const CURS = new Set(["BTC", "ETH"]);
  const BOOK_TTL = 60e3;
  const DVOL_TTL = 10 * 60e3;
  const YEAR_MS = 365 * 86400e3;

  const checkCur = cur => {
    const c = String(cur || "").toUpperCase();
    if (!CURS.has(c)) throw new Error(`Unsupported Deribit option currency: ${c}`);
    return c;
  };

  async function book(cur, force = false) {
    const c = checkCur(cur);
    const url = `${BASE}/get_book_summary_by_currency?currency=${c}&kind=option`;
    const json = await Http.json(url, { ttl: force ? 1 : BOOK_TTL, timeout: 25000, noStale: true });
    if (!json || !Array.isArray(json.result)) throw new Error("Deribit book invalid response");
    return json.result;
  }

  async function dvol(cur) {
    const c = checkCur(cur);
    const end = Math.floor(Date.now() / DVOL_TTL) * DVOL_TTL;
    const start = end - YEAR_MS;
    const url = `${BASE}/get_volatility_index_data?currency=${c}&start_timestamp=${start}&end_timestamp=${end}&resolution=1D`;
    const json = await Http.json(url, { ttl: DVOL_TTL, timeout: 20000 });
    if (!json || !json.result || !Array.isArray(json.result.data)) throw new Error("Deribit DVOL invalid response");
    return json.result.data;
  }

  return { book, dvol, CURS: ["BTC", "ETH"], BOOK_TTL, DVOL_TTL };
})();
