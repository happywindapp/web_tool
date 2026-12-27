// Pure: negotiated (put-through) trades → per-ticker totals. Everything in shares, VND and thousand-VND prices, whatever the source uses.
const PutThrough = (() => {
  // DVX (futures) is left out; bonds (HCX) are kept apart: they would swamp the share totals.
  const EX = { STO: "HOSE", STX: "HNX", UPX: "UPCOM" }, FLOORS = new Set(Object.values(EX));
  const pos = v => { const n = +v; return Number.isFinite(n) && n > 0 ? n : 0; };

  // VPS getlistpt row: volume in shares / bonds, value in thousand VND. → trade or null.
  function trade(r, floors) {
    const ex = r && Object.hasOwn(floors, r.marketId) ? floors[r.marketId] : "", vol = pos(r?.volume), price = pos(r?.price);
    return ex && vol && price && WatchParse.isSymbol(r.sym) ? { id: String(r.transId), sym: r.sym, ex, price, vol, val: pos(r.value) * 1000 || price * vol * 1000, time: String(r.time || "") } : null;
  }
  function trades(rows, floors = EX) {
    const seen = new Set();
    return rows.map(r => trade(r, floors)).filter(t => t && !seen.has(t.id) && seen.add(t.id));
  }

  const bonds = rows => trades(rows, { HCX: "HNX" });

  // VNDirect stock_prices row (value in VND) → totals of one ticker on one day; val = 0 when nothing was negotiated.
  function day(r) {
    if (!r || !WatchParse.isSymbol(r.code)) return null;
    const vol = pos(r.ptVolume), val = pos(r.ptValue);
    return { date: String(r.date || ""), sym: r.code, ex: FLOORS.has(r.floor) ? r.floor : "", vol, val, avg: vol ? val / vol / 1000 : 0, matched: pos(r.nmValue), ref: pos(r.basicPrice), ceil: pos(r.ceilingPrice), floor: pos(r.floorPrice) };
  }

  function sum(list) {
    const m = new Map();
    for (const t of list) {
      const x = m.get(t.sym) || { sym: t.sym, ex: t.ex, vol: 0, val: 0, n: 0 };
      x.vol += t.vol; x.val += t.val; x.n++;
      m.set(t.sym, x);
    }
    return [...m.values()].map(x => ({ ...x, avg: x.val / x.vol / 1000 }));
  }

  // Tickers of one exchange ("" = all) worth at least min VND, largest first; tot covers the listed rows only.
  function rank(rows, ex = "", min = 0) {
    const list = rows.filter(x => x.ex && x.val > 0 && x.val >= min && (!ex || x.ex === ex)).sort((a, b) => b.val - a.val || (a.sym < b.sym ? -1 : 1));
    return { list, tot: list.reduce((s, x) => s + x.val, 0), n: list.reduce((s, x) => s + (x.n || 0), 0) };
  }

  return { trades, bonds, day, sum, rank };
})();
