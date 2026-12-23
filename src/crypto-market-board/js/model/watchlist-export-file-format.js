// Pure watchlist / full backup file format: export JSON (v1: watch + holdings + alerts; v2 adds sigAlerts, txLog, addrBook, multi) and import JSON / TXT / CSV.
const WatchFile = (() => {
  const APP = "crypto-market-board", MAX = 200;

  function build({ watch, holdings = {}, alerts = [], sigAlerts, txLog, addrBook, multi, now = new Date() }) {
    const set = new Set(watch);
    const hasExtra = sigAlerts !== undefined || txLog !== undefined || addrBook !== undefined || multi !== undefined;
    const payload = { app: APP, version: hasExtra ? 2 : 1, exported: now.toISOString(), watch,
      holdings: Object.fromEntries(Object.entries(holdings).filter(([s]) => set.has(s))),
      alerts: alerts.filter(a => set.has(a.sym)).map(({ sym, type, value }) => ({ sym, type, value })) };
    if (Array.isArray(sigAlerts)) payload.sigAlerts = sigAlerts.map(({ sym, signal, interval, horizon }) => ({ sym, signal, interval, horizon }));
    if (Array.isArray(txLog)) payload.txLog = txLog;
    if (Array.isArray(addrBook)) payload.addrBook = addrBook;
    if (multi && typeof multi === "object") payload.multi = multi;
    return JSON.stringify(payload, null, 2);
  }

  // CSV / TSV on several lines → first cell of each line; otherwise every token.
  function textTokens(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const tabular = lines.length > 1 && lines.filter(l => /[,;\t]/.test(l)).length >= lines.length / 2;
    return tabular ? lines.map(l => l.split(/[,;\t]/)[0].replace(/^"|"$/g, "").trim()) : [text];
  }

  // → { symbols, bad, holdings, alerts, sigAlerts, txLog, addrBook, multi, json }; throws only when the text is empty.
  function parse(text) {
    const src = String(text ?? "").replace(/^﻿/, "").trim();
    if (!src) throw new Error("empty");
    let obj = null;
    if (/^[{[]/.test(src)) { try { obj = JSON.parse(src); } catch { obj = null; } }
    if (obj) {
      const list = Array.isArray(obj) ? obj : Array.isArray(obj.watch) ? obj.watch : [];
      const r = CoinParse.parse(list.filter(s => typeof s === "string").join(" "));
      const holdings = obj.holdings && typeof obj.holdings === "object" && !Array.isArray(obj.holdings) ? obj.holdings : {};
      const alerts = Array.isArray(obj.alerts) ? obj.alerts.filter(a => a && typeof a === "object") : [];
      const sigAlerts = Array.isArray(obj.sigAlerts) ? obj.sigAlerts.filter(a => a && typeof a === "object") : [];
      const txLog = Array.isArray(obj.txLog) ? obj.txLog.filter(a => a && typeof a === "object") : [];
      const addrBook = Array.isArray(obj.addrBook) ? obj.addrBook.filter(a => a && typeof a === "object") : [];
      const multi = obj.multi && typeof obj.multi === "object" && !Array.isArray(obj.multi) ? obj.multi : null;
      return { symbols: r.symbols.slice(0, MAX), bad: r.bad.slice(0, 20), holdings, alerts, sigAlerts, txLog, addrBook, multi, json: true };
    }
    const r = CoinParse.parse(textTokens(src).join(" "));
    return { symbols: r.symbols.slice(0, MAX), bad: r.bad.slice(0, 20), holdings: {}, alerts: [], sigAlerts: [], txLog: [], addrBook: [], multi: null, json: false };
  }

  return { build, parse, APP };
})();
