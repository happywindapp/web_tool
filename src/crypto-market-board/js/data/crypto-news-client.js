// Crypto news & Binance announcements client: Tree News (public, CORS *) + Binance CMS announcements (public, CORS *).
const NewsClient = (() => {
  const TREE = "https://news.treeofalpha.com/api/news?limit=200";
  const BINANCE = "https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&pageNo=1&pageSize=20";
  const safeUrl = u => /^https:\/\/[^\s"<>]+$/i.test(u || "") ? u : "";

  function extractCoins(item) {
    const out = new Set();
    if (Array.isArray(item.symbols)) for (const s of item.symbols) { const c = String(s).split("_")[0].replace(/USDT$/, "").toUpperCase(); if (/^[A-Z0-9]{2,10}$/.test(c)) out.add(c); }
    if (Array.isArray(item.suggestions)) for (const g of item.suggestions) { if (g && g.coin && /^[A-Z0-9]{2,10}$/.test(String(g.coin).toUpperCase())) out.add(String(g.coin).toUpperCase()); }
    return [...out].slice(0, 6);
  }

  async function market() {
    const j = await Http.json(TREE, { ttl: 300e3, timeout: 15000 });
    return (Array.isArray(j) ? j : []).map(x => ({
      id: String(x._id || x.time || ""), title: String(x.title || x.en || "").trim(),
      url: safeUrl(x.url || x.link), time: +x.time || 0,
      source: String(x.sourceName || x.source || "").trim(), coins: extractCoins(x)
    })).filter(x => x.title);
  }

  async function binance() {
    const j = await Http.json(BINANCE, { ttl: 600e3, timeout: 15000 });
    const cats = (j && j.data && Array.isArray(j.data.catalogs)) ? j.data.catalogs : [];
    const out = [];
    for (const c of cats) {
      for (const a of (c.articles || [])) {
        if (!a || !a.title) continue;
        out.push({ id: String(a.id || a.code || ""), title: String(a.title).trim(),
          url: a.code ? `https://www.binance.com/en/support/announcement/${encodeURIComponent(a.code)}` : "",
          time: +a.releaseDate || 0, source: c.catalogName || "Binance", coins: [] });
      }
    }
    return out.sort((a, b) => b.time - a.time).slice(0, 40);
  }

  function filterCoin(list, sym, name = "") {
    if (!sym) return list || [];
    const s = sym.toUpperCase(), n = String(name || "").trim().toLowerCase();
    const rx = new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    return (list || []).filter(x => (x.coins && x.coins.includes(s)) || rx.test(x.title) || (n.length >= 4 && x.title.toLowerCase().includes(n)));
  }

  return { market, binance, filterCoin };
})();
