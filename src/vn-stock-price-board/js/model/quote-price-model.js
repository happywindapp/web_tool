// Pure VPS datafeed → board model. Prices in thousand VND; volumes stay in the feed's unit (10 shares; 1 contract / 1 bond).
const QuoteModel = (() => {
  // The feed can leave CWUnderlying empty; the code names it: CACB2515 → ACB.
  const cwBase = sym => /^C([A-Z0-9]{3})\d{4}$/.exec(sym)?.[1] || "";
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const cents = x => Math.round(x * 100);
  const EX = { STO: "HOSE", STX: "HNX", UPX: "UPCOM", DVX: "PS", HCX: "HNX" };
  const lotOf = q => q.fut || q.bond ? 1 : 10;

  // "54.2|6850|d" → { p: 54.2, v: 6850 }; ATO/ATC orders keep their label as p.
  function level(s) {
    const [p = "", v = ""] = String(s ?? "").split("|");
    return { p: /^[A-Z]{2,4}$/.test(p) ? p : num(p), v: num(v) };
  }

  function quote(r) {
    const ref = num(r.r), last = num(r.lastPrice), totVol = num(r.lot), avg = num(r.avePrice);
    const isBond = r.sType === "T", k = isBond ? 1000 : 100;
    const chg = last ? (Math.round(last * k) - Math.round(ref * k)) / k : 0;
    const fBuy = num(r.fBVol), fSell = num(r.fSVolume), isFut = r.sType === "D";
    const px = avg || last || ref;
    return {
      sym: String(r.sym || ""), ex: EX[r.marketId] || String(r.marketId || ""), type: String(r.sType || "S"),
      // Bonds trade without a price band; the feed sends 999999.999 as the ceiling.
      ceil: isBond ? 0 : num(r.c), floor: isBond ? 0 : num(r.f), ref,
      bids: [level(r.g1), level(r.g2), level(r.g3)], asks: [level(r.g4), level(r.g5), level(r.g6)],
      last, lastVol: num(r.lastVolume), chg, pct: last && ref ? chg / ref * 100 : 0,
      totVol, val: isFut ? 0 : totVol * px / (isBond ? 1e6 : 1e5), open: num(r.openPrice), high: num(r.highPrice), low: num(r.lowPrice), avg,
      fBuy, fSell, fNet: fBuy - fSell, room: num(r.fRoom),
      cw: r.sType === "W" ? { underlying: String(r.CWUnderlying || cwBase(r.sym)), issuer: String(r.CWIssuerName || ""), strike: num(r.CWExcersisePrice),
        ratio: String(r.CWExerciseRatio || ""), maturity: String(r.CWMaturityDate || ""), lastTrade: String(r.CWLastTradingDate || "") } : null,
      // VN30 index futures (getpsalldatalsnapshot): open interest in contracts, maturity "dd/mm/yyyy"; basis is filled in by the poll.
      fut: r.sType === "D" ? { oi: num(r.oi), mature: String(r.matureDate || ""), basis: NaN } : null,
      // Listed bond: terms are filled in by BondInfo.
      bond: isBond ? { terms: null } : null,
    };
  }

  // Board colour of a price against the symbol's ceiling / floor / reference.
  function tone(p, q) {
    if (typeof p === "string") return "ref";
    if (!p || !q.ref) return "";
    // Bond prices have 3 decimals.
    const cents = x => Math.round(x * (q.bond ? 1000 : 100)), c = cents(p);
    if (q.ceil && c >= cents(q.ceil)) return "ceil";
    if (q.floor && c <= cents(q.floor)) return "floor";
    return c > cents(q.ref) ? "up" : c < cents(q.ref) ? "down" : "ref";
  }

  const INDEX_CODES = { "10": "VNINDEX", "11": "VN30", "03": "UPCOM" };
  // oIndex is the previous close; ot = "chg|pct%|value(million VND)|advancers|decliners|unchanged" (chg/pct unsigned, so recomputed).
  function index(r) {
    const ot = String(r.ot || "").split("|"), value = num(r.cIndex), ref = num(r.oIndex);
    const chg = value && ref ? (cents(value) - cents(ref)) / 100 : 0;
    return { code: String(r.mc), name: INDEX_CODES[r.mc] || String(r.mc), value, ref, chg, pct: ref ? chg / ref * 100 : 0,
      vol: num(r.vol), valueMil: num(ot[2]), up: num(ot[3]), down: num(ot[4]), same: num(ot[5]), time: String(r.time || "") };
  }

  const trade = r => ({ time: String(r.time || ""), price: num(r.lastPrice), vol: num(r.lastVol), side: r.side === "B" || r.side === "S" ? r.side : "" });

  // Active buy / sell volume (B = buyer hit the ask, S = seller hit the bid; "" = auction / unknown).
  function tradeSides(trades) {
    const s = { B: 0, S: 0, "": 0 };
    for (const t of trades) s[t.side] += t.vol;
    return s;
  }

  const vnIso = (now = new Date()) => new Date(now.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
  const vnDate = (now = new Date()) => vnIso(now).replace(/-/g, "");

  // Exchange holiday label from shared TradingDays (if bundled), empty on trading days / weekends.
  function holiday(now = new Date()) {
    if (typeof TradingDays === "undefined") return "";
    const r = TradingDays.isTradingDay(vnIso(now));
    return r && !r.ok && r.reason !== "weekend" ? (r.label || "Nghỉ lễ") : "";
  }

  // Settlement date T+n (shares 2, bonds 1) for a trade placed on the current/next trading session.
  function settlementDate(now = new Date(), n = 2) {
    if (typeof TradingDays === "undefined") return null;
    const t0 = TradingDays.adjust(vnIso(now), "following");
    if (t0 == null) return null;
    const t2 = TradingDays.addTradingDays(t0, n);
    if (t2 == null) return null;
    const iso = TradingDays.toIso(t2);
    return { iso, dmy: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, full: `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` };
  }

  // Trading phase from the clock in Vietnam time (UTC+7), using TradingDays for official exchange holidays.
  function phase(now = new Date()) {
    const vn = new Date(now.getTime() + 7 * 3600e3), day = vn.getUTCDay(), m = vn.getUTCHours() * 60 + vn.getUTCMinutes();
    if (day === 0 || day === 6) return "closed";
    if (holiday(now)) return "holiday";
    if (m < 540) return "pre";
    if (m < 555) return "ato";
    if (m < 690) return "open";
    if (m < 780) return "break";
    if (m < 870) return "open";
    if (m < 885) return "atc";
    if (m < 900) return "plo";
    return "closed";
  }
  const isLive = p => p === "ato" || p === "open" || p === "atc" || p === "plo";

  return { quote, cwBase, lotOf, level, tone, index, trade, tradeSides, phase, isLive, vnIso, vnDate, holiday, settlementDate, INDEX_CODES };
})();
