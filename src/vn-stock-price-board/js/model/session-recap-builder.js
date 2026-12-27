// Pure: loaded market data → recap blocks [{ id, title, note, state, lines: [{ label, items: [{ text, tone }] } | { warn }] }]; the screen, the copied text and the printed page all render these blocks.
const Recap = (() => {
  const TOP = 5, SECTORS = 3, INDICES = ["VNINDEX", "VN30", "HNX", "UPCOM"];
  const dmy = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`, dm = d => dmy(d).slice(0, 5);
  const plain = text => ({ text, tone: "" }), signed = (text, v) => ({ text, tone: v > 0 ? "up" : v < 0 ? "down" : "ref" });
  const bn = (v, d = 1) => T("{v} tỷ", { v: Fmt.en(v / 1e9, d) }), signedBn = v => T("{v} tỷ", { v: Fmt.signed(v / 1e9, 1) });
  const pct = (v, d = 2) => Fmt.signed(v, d) + "%";
  const failed = what => ({ warn: T("Không tải được {x}.", { x: what }) });
  const stocks = quotes => quotes.filter(q => q.type === "S");
  // The feed clears last session's trades some time before the open: a change of 0 then means "unknown".
  const cleared = d => !!d.quotes && !stocks(d.quotes).some(q => q.last), noFigures = (label = "") => ({ label, items: [plain(T("chưa có số của phiên"))] });

  // Heading: which session the numbers belong to and whether they are final.
  function when(w) {
    const d = dmy(w.session);
    if (w.phase === "ato" || w.phase === "open" || w.phase === "break" || w.phase === "atc" || w.phase === "plo") return T("Phiên {d} — tạm tính lúc {t}", { d, t: w.time });
    if (w.session === w.today) return T("Phiên {d} — số cuối phiên", { d });
    return w.phase === "pre" ? T("Phiên hôm nay chưa mở — số của phiên gần nhất {d}", { d }) : T("Hôm nay không giao dịch — số của phiên gần nhất {d}", { d });
  }
  const live = w => QuoteModel.isLive(w.phase) || w.phase === "break";

  // undefined = still loading, null = failed.
  function indices(d) {
    if (!d.idx) return { lines: d.idx === null ? [failed(T("chỉ số"))] : [] };
    const lines = INDICES.filter(n => n !== "HNX" || d.hasHnx).map(n => {
      const x = d.idx.find(i => i.name === n);
      if (!x || !(x.value > 0) || !(x.valueMil > 0)) return { label: n, items: [plain(T("chưa có số của phiên"))] };
      return { label: n, items: [signed(`${Fmt.en(x.value, 2)}  ${Fmt.signed(x.chg)} (${pct(x.pct)})`, x.chg), plain(T("GTGD {v} tỷ", { v: Fmt.en(x.valueMil / 1000, 0) })), signed(`▲${x.up}`, 1), signed(`■${x.same}`, 0), signed(`▼${x.down}`, -1)] };
    });
    return { lines };
  }

  function drivers(d) {
    if (cleared(d)) return { lines: [noFigures()] };
    const lines = [], ref = d.idx?.find(x => x.name === "VNINDEX")?.ref;
    if (d.quotes === null || d.idx === null || d.ratios === null) lines.push(failed(T("dữ liệu để ước lượng mã kéo VNINDEX")));
    else if (d.quotes && d.idx && d.ratios) {
      const imp = Mkt.indexImpact(d.quotes, d.ratios, ref, TOP), side = (label, list) => list.length && lines.push({ label, items: list.map(x => signed(`${x.sym} ${Fmt.signed(x.pts, 2)}`, x.pts)) });
      side(T("Kéo tăng (điểm)"), imp.up); side(T("Kéo giảm (điểm)"), imp.down);
      if (d.ratios.partial) lines.push({ warn: T("Thiếu vốn hoá của một số mã nên phần này là số gần đúng.") });
    }
    if (d.quotes === null || d.sectors === null || d.ratios === null) lines.push(failed(T("ngành")));
    else if (d.quotes && d.sectors && d.ratios) {
      const perf = Mkt.sectorPerf(d.quotes, s => d.sectors.of.get(s)?.[2], s => d.ratios.get(s)?.mcap), item = s => signed(`${d.sectorName(s.code)} ${pct(s.pct)}`, s.pct);
      const up = perf.filter(s => s.pct > 0).slice(0, SECTORS), down = perf.filter(s => s.pct < 0).slice(-SECTORS).reverse();
      if (up.length) lines.push({ label: T("Ngành mạnh nhất"), items: up.map(item) });
      if (down.length) lines.push({ label: T("Ngành yếu nhất"), items: down.map(item) });
    }
    return { note: T("Điểm: ước lượng theo vốn hoá HOSE. Ngành: bình quân theo vốn hoá, mọi sàn."), lines };
  }

  function flowLines(rows, label) {
    const r = FlowRank.rank(rows, TOP), list = l => l.map(x => signed(`${x.code} ${Fmt.signed(x.net / 1e9, 1)}`, x.net));
    return [{ label, items: [signed(T("ròng {v} tỷ", { v: Fmt.signed(r.tot.net / 1e9, 1) }), r.tot.net), plain(T("mua {v}", { v: bn(r.tot.buy, 0) })), plain(T("bán {v}", { v: bn(r.tot.sell, 0) }))] },
      ...(r.buy.length ? [{ label: T("Mua ròng nhiều nhất"), items: list(r.buy) }] : []), ...(r.sell.length ? [{ label: T("Bán ròng nhiều nhất"), items: list(r.sell) }] : [])];
  }
  // Exchange-published values once they exist for the session, else volumes × average price from the board.
  function foreignRows(d) {
    const own = (d.foreign || []).map(FlowRank.norm).filter(x => x.date === d.when.session);
    if (own.length) return { rows: own, est: false };
    if (!d.quotes) return null;
    const rows = stocks(d.quotes).map(q => { const k = (q.avg || q.last || q.ref) * 1e4; return { code: q.sym, net: Mkt.foreignNet(q), buy: q.fBuy * k, sell: q.fSell * k }; }).filter(x => x.buy || x.sell);
    return { rows, est: true };
  }
  function flows(d) {
    const lines = [];
    if (d.foreign !== undefined && d.quotes !== undefined) {
      const f = foreignRows(d);
      if (!f) lines.push(failed(T("giao dịch khối ngoại")));
      else if (!f.rows.length) lines.push({ label: T("Khối ngoại"), items: [plain(T("chưa có số của phiên"))] });
      else lines.push(...flowLines(f.rows, f.est ? T("Khối ngoại (ước tính)") : T("Khối ngoại")));
    }
    if (d.prop !== undefined) {
      const rows = (d.prop || []).map(FlowRank.norm), day = FlowRank.lastDates(rows, 1)[0];
      if (!day) lines.push(failed(T("giao dịch tự doanh")));
      else {
        lines.push(...flowLines(rows.filter(x => x.date === day), T("Tự doanh phiên {d}", { d: dm(day) })));
        if (day !== d.when.session) lines.push({ warn: T("Tự doanh công bố trễ: đây là số phiên {a}, không phải phiên {b}.", { a: dm(day), b: dm(d.when.session) }) });
      }
    }
    return { note: T("Cổ phiếu cả các sàn, không gồm ETF và chứng quyền."), lines };
  }

  // hide: only percentages, so the text can be sent to someone else.
  function portfolio(d, hide) {
    const s = d.held, lines = [], alerts = d.alerts || [];
    if (!s) { if (!d.heldCount) lines.push({ label: "", items: [plain(T("Chưa có vị thế nào trong 💼."))] }); else if (d.quotes === null) lines.push(failed(T("giá các mã đang nắm"))); }
    else if (cleared(d)) lines.push(noFigures(T("Lãi/lỗ trong phiên")));
    else {
      const priced = s.items.filter(x => x.hasQuote), none = s.items.filter(x => !x.hasQuote), base = priced.reduce((t, x) => t + x.marketVnd - x.dayPnlVnd, 0), total = priced.reduce((t, x) => t + x.dayPnlVnd, 0);
      if (base > 0) {
        const money = v => hide ? "" : ` · ${d.fmtVnd(v)}`, item = x => signed(`${x.sym} ${pct(x.dayPnlPct)} (${T("góp {v} điểm %", { v: Fmt.signed(x.dayPnlVnd / base * 100, 2) })}${money(x.dayPnlVnd)})`, x.dayPnlVnd);
        lines.push({ label: T("Lãi/lỗ trong phiên"), items: [signed(pct(total / base * 100) + money(total), total)] });
        const by = [...priced].sort((a, b) => b.dayPnlVnd - a.dayPnlVnd), up = by.filter(x => x.dayPnlVnd > 0).slice(0, SECTORS), down = by.filter(x => x.dayPnlVnd < 0).slice(-SECTORS).reverse();
        if (up.length) lines.push({ label: T("Đóng góp tăng"), items: up.map(item) });
        if (down.length) lines.push({ label: T("Đóng góp giảm"), items: down.map(item) });
      }
      if (none.length) lines.push({ warn: T("Chưa có giá nên không tính vào lãi/lỗ: {s}", { s: none.map(x => x.sym).join(", ") }) });
    }
    if (alerts.length) lines.push({ label: T("Cảnh báo đã báo ({n})", { n: alerts.length }), items: [...alerts.slice(0, 8).map(a => plain(`${a.sym}: ${a.text}`)), ...(alerts.length > 8 ? [plain(`+${alerts.length - 8}`)] : [])] });
    return { lines, empty: !s && !d.heldCount && !alerts.length };
  }

  // Events of held / watched tickers effective after the recapped session up to the next one, and rights whose last buying day is the next session.
  function next(d) {
    const day = d.next, lines = [], exp = TradingDays.nextFuturesExpiry(day);
    if (d.events === null) lines.push(failed(T("lịch sự kiện")));
    else if (d.events) {
      const mine = d.events.filter(r => d.mine.has(r.sym) && r.group !== "listed"), found = [];
      const cash = new Set(mine.filter(r => r.type === "DIVIDEND").map(r => r.sym + r.date));
      for (const r of mine) {
        // The feed repeats a dividend as ADPAYDATE, or under a second id.
        if (r.type === "ADPAYDATE" && cash.has(r.sym + r.date)) continue;
        if (r.date > d.when.session && r.date <= day) found.push(`${r.sym}: ${r.name}`);
        else if (r.buyBy === day) found.push(T("{s}: phiên cuối để mua còn hưởng quyền — {e}", { s: r.sym, e: r.name }));
      }
      const items = [...new Set(found)].map(plain);
      lines.push({ label: T("Sự kiện mã đang nắm / ★"), items: items.length ? [...items.slice(0, 10), ...(items.length > 10 ? [plain(`+${items.length - 10}`)] : [])] : [plain(T("không có"))] });
    }
    if (exp) {
      const iso = TradingDays.toIso(exp.jd), left = TradingDays.countTradingDays(day, iso);
      lines.push({ label: T("Đáo hạn phái sinh"), items: [left ? plain(T("{c} ngày {d} (còn {n} phiên)", { c: exp.contract, d: dmy(iso), n: left + 1 })) : signed(T("{c} đáo hạn đúng phiên này", { c: exp.contract }), -1)] });
    }
    return { lines };
  }

  function other(d) {
    const lines = [];
    if (cleared(d)) lines.push(noFigures(T("Độ rộng toàn thị trường")));
    else if (d.quotes) {
      const b = Mkt.breadth(stocks(d.quotes));
      lines.push({ label: T("Độ rộng toàn thị trường"), items: [{ text: T("trần {n}", { n: b.ceil }), tone: "ceil" }, signed(T("tăng {n}", { n: b.up }), 1), signed(T("đứng giá {n}", { n: b.same }), 0), signed(T("giảm {n}", { n: b.down }), -1), { text: T("sàn {n}", { n: b.floor }), tone: "floor" }] });
    } else if (d.quotes === null) lines.push(failed(T("bảng giá toàn thị trường")));
    if (d.pt === null) lines.push(failed(T("giao dịch thoả thuận")));
    else if (d.pt?.length) {
      const r = PutThrough.rank(PutThrough.sum(d.pt));
      lines.push({ label: T("Thoả thuận"), items: [plain(T("tổng {v}", { v: bn(r.tot, 0) })), ...r.list.slice(0, 3).map(x => plain(`${x.sym} ${bn(x.val, 0)}`))] });
    }
    if (d.earn === null) lines.push(failed(T("báo cáo tài chính mới")));
    else if (d.earn) {
      const rows = d.earn.rows.filter(r => r.updated >= d.when.session && Math.abs(r.profit) >= 1e9).sort((a, b) => Math.abs(b.profit) - Math.abs(a.profit));
      if (rows.length) lines.push({ label: T("LNST {q} vừa có ({n} mã)", { q: d.earn.quarter, n: rows.length }), items: rows.slice(0, TOP).map(r => signed(`${r.sym} ${bn(r.profit, 0)}${r.growth === null ? "" : ` (${pct(r.growth, 0)})`}`, r.growth ?? r.profit)) });
    }
    return { lines };
  }

  // Sources each block waits for.
  const NEEDS = { indices: ["idx"], drivers: ["idx", "quotes", "ratios", "sectors"], flows: ["foreign", "quotes", "prop"], portfolio: ["quotes"], next: ["events"], other: ["quotes", "pt", "earn"] };
  function build(d, { hide = true } = {}) {
    const mk = (id, title, b) => ({ id, title, note: b.note || "", empty: !!b.empty, loading: NEEDS[id].some(k => d[k] === undefined), lines: b.lines });
    return [mk("indices", T("Chỉ số thị trường"), indices(d)), mk("drivers", T("Mã và ngành dẫn dắt"), drivers(d)), mk("flows", T("Khối ngoại & tự doanh"), flows(d)),
      mk("portfolio", T("Danh mục của bạn"), portfolio(d, hide)), mk("next", T("Phiên tới {d}", { d: dmy(d.next) }), next(d)), mk("other", T("Tin khác trong phiên"), other(d))];
  }

  function text(w, blocks) {
    const line = l => l.warn ? `⚠ ${l.warn}` : `${l.label ? l.label + ": " : ""}${l.items.map(i => i.text).join(" · ")}`;
    return [`📋 ${when(w)}`, ...blocks.filter(b => !b.empty && b.lines.length).map(b => [b.title.toUpperCase() + (b.note ? ` (${b.note.replace(/\.$/, "")})` : ""), ...b.lines.map(line)].join("\n"))].join("\n\n") + "\n";
  }

  return { build, text, when, live, dmy, SOURCES: ["idx", "quotes", "ratios", "sectors", "foreign", "prop", "events", "pt", "earn"] };
})();
