// Solves the order book (call auction or continuous) and renders result cards, numbered steps and the cumulative / trade tables.
const BookSolve = (() => {
  const hhmm = t => { const m = /^(\d{1,2})\s*[h:.]\s*(\d{1,2})?/i.exec(t || ""); return m ? m[1].padStart(2, "0") + ":" + (m[2] || "0").padStart(2, "0") : null; };

  function orders(st, warn) {
    const rows = st.rows.map((r, i) => ({ ...r, n: i + 1 }));
    if (rows.length && rows.every(r => hhmm(r.t))) rows.sort((a, b) => hhmm(a.t).localeCompare(hhmm(b.t)) || a.n - b.n);
    const lim = typeof st.ref === "number" ? PriceRule.limits(st.ref * st.unit, st.exch) : null, out = [];
    for (const r of rows) {
      const label = "#" + r.n + (r.name ? " " + r.name : ""), mkt = r.type !== "LO";
      if (!(typeof r.qty === "number" && r.qty > 0)) { warn.push(T("{o}: thiếu khối lượng — bỏ qua.", { o: label })); continue; }
      if (!mkt && typeof r.price !== "number") { warn.push(T("{o}: lệnh LO cần giá — bỏ qua.", { o: label })); continue; }
      const p = mkt ? NaN : Math.round(r.price * st.unit * 1000) / 1000;
      if (st.mode === "call" && !["LO", "ATO", "ATC"].includes(r.type)) { warn.push(T("{o}: lệnh {t} chỉ dùng trong khớp liên tục — bỏ qua.", { o: label, t: r.type })); continue; }
      if (r.type === "ATO" && st.exch !== "HOSE") warn.push(T("{o}: HNX/UPCoM không có lệnh ATO.", { o: label }));
      if (["MP"].includes(r.type) && st.exch !== "HOSE") warn.push(T("{o}: lệnh MP là lệnh của HOSE (HNX dùng MTL/MOK/MAK).", { o: label }));
      if (["MTL", "MOK", "MAK"].includes(r.type) && st.exch === "HOSE") warn.push(T("{o}: lệnh {t} là lệnh của HNX.", { o: label, t: r.type }));
      if (!mkt && !PriceRule.onTick(p, st.exch)) { warn.push(T("{o}: giá {p} không đúng bước giá {k}đ — lệnh bị từ chối.", { o: label, p: Num.fmt(r.price, 6), k: PriceRule.tick(p, st.exch) })); continue; }
      if (!mkt && lim && (p > lim.ceil + 1e-6 || p < lim.floor - 1e-6)) { warn.push(T("{o}: giá {p} ngoài biên độ [{f} – {c}] — lệnh bị từ chối.", { o: label, p: Num.fmt(r.price, 6), f: Num.fmt(lim.floor / st.unit, 6), c: Num.fmt(lim.ceil / st.unit, 6) })); continue; }
      if (r.qty % 100) { warn.push(T("{o}: {q} không phải bội số lô chẵn 100 — lô lẻ giao dịch ở bảng riêng, bỏ qua.", { o: label, q: Num.fmt(r.qty) })); continue; }
      out.push({ id: label, side: r.side, type: r.type, price: p, qty: r.qty });
    }
    return { list: out, lim };
  }

  const px = (st, p) => Num.fmt(p / st.unit, 6);
  const tbl = (head, rows, pick) => {
    const t = document.createElement("table"); t.className = "grid";
    const h = t.createTHead().insertRow(); head.forEach(x => { const th = document.createElement("th"); th.textContent = T(x); h.append(th); });
    const b = t.createTBody(); rows.forEach((r, i) => { const tr = b.insertRow(); if (pick && pick(i)) tr.className = "pick"; r.forEach((c, k) => { const td = tr.insertCell(); td.textContent = c; if (k === 0 && typeof c === "string" && c.startsWith("#")) td.className = "l"; }); });
    const w = document.createElement("div"); w.className = "tbl-wrap"; w.append(t); return w;
  };

  function run(st, box) {
    const warn = [], S = { steps: [], formula: [] }, step = (vi, p) => { S.steps.push(T(vi, p)); S.formula.push(false); };
    const { list, lim } = orders(st, warn);
    if (lim) step("Biên độ {ex}: trần {c}, sàn {f} (làm tròn về phía giá tham chiếu).", { ex: st.exch, c: px(st, lim.ceil), f: px(st, lim.floor) });
    let results = [], extra = [], tables = [];
    if (st.mode === "call") {
      const anchor = (typeof st.last === "number" ? st.last : typeof st.ref === "number" ? st.ref : NaN) * st.unit, r = Book.callAuction(list, { anchor, minImbalance: st.minImb });
      step("1) Lập bảng cộng dồn: KL mua cộng dồn từ giá cao xuống (cộng cả ATO/ATC), KL bán cộng dồn từ giá thấp lên; KL khớp = min(mua, bán).");
      const cumHead = ["Giá", "Mua cộng dồn", "Bán cộng dồn", "KL khớp", "KL dư"];
      const cumRows = r.table.map(x => [px(st, x.p), Num.fmt(x.cb), Num.fmt(x.cs), Num.fmt(x.match), Num.fmt(x.imb)]);
      const chart = typeof SolChart !== "undefined" ? SolChart.callAuctionChart(r.table, r.price, st.unit) : null;
      if (chart) extra.push(chart);
      extra.push(tbl(cumHead, cumRows, i => r.table[i].p === r.price));
      tables.push({ title: "Bảng cộng dồn theo mức giá", head: cumHead, rows: cumRows });
      if (r.price == null) step("Không có mức giá nào khớp được (KL khớp = 0).");
      else {
        step("2) Chọn mức giá có KL khớp lớn nhất = {v}.", { v: Num.fmt(r.volume) });
        if (r.reason === "imb") step("Nhiều mức cùng KL ⇒ chọn mức có KL dư nhỏ nhất.");
        if (r.reason === "anchor" || r.reason === "higher") step("Nhiều mức cùng KL ⇒ chọn mức trùng hoặc gần giá {a} ({k}) nhất.", { a: px(st, anchor), k: typeof st.last === "number" ? T("giá khớp gần nhất") : T("giá tham chiếu") });
        if (r.reason === "higher") step("Vẫn hoà ⇒ chọn mức giá cao hơn.");
        step("3) Phân bổ: ATO/ATC trước, rồi giá tốt hơn, rồi lệnh vào trước. Lệnh ATO/ATC chưa khớp tự huỷ; LO chưa khớp chuyển sang phiên sau.");
        results = [RT("Giá khớp", px(st, r.price)), R("Khối lượng khớp", r.volume, 0)];
        const al = allocData(st, list, r.fills);
        extra.push(tbl(al.head, al.rows, al.pick));
        tables.push({ title: "Kết quả theo lệnh", head: al.head, rows: al.rows });
      }
    } else {
      const r = Book.continuous(list, { exch: st.exch, ceil: lim ? lim.ceil : Infinity, floor: lim ? lim.floor : 0 });
      step("Lệnh vào sau khớp với lệnh đối ứng đã nằm trên sổ theo giá tốt nhất rồi thời gian; giá khớp là giá của lệnh nằm sẵn trên sổ.");
      r.events.forEach(e => {
        if (e.note === "call-only") return step("{o}: ATO/ATC không nhập được trong khớp liên tục.", { o: e.id });
        const fills = r.trades.filter(t => t.by === e.id).map(t => `${Num.fmt(t.qty)} @ ${px(st, t.price)}`).join("; ");
        if (fills) step("{o} khớp ngay: {f}", { o: e.id, f: fills });
        if (e.conv != null) step(e.type === "MP" ? "{o}: còn {q} chuyển thành LO giá {p} (giá khớp cuối ± 1 bước giá)." : "{o}: còn {q} chuyển thành LO tại giá khớp cuối {p}.", { o: e.id, q: Num.fmt(e.rest), p: px(st, e.conv) });
        else if (e.rest && !fills) step("{o}: chưa khớp, chờ trên sổ.", { o: e.id });
        else if (e.rest) step("{o}: còn {q} chờ trên sổ.", { o: e.id, q: Num.fmt(e.rest) });
        if (e.cancel) step(e.type === "MOK" ? "{o}: không khớp được toàn bộ ⇒ huỷ cả lệnh (MOK)." : "{o}: huỷ phần chưa khớp {q}.", { o: e.id, q: Num.fmt(e.cancel) });
      });
      const vol = r.trades.reduce((s, t) => s + t.qty, 0);
      results = [R("Tổng khối lượng khớp", vol, 0), RT("Giá khớp cuối", r.last == null ? "—" : px(st, r.last)), R("Số giao dịch", r.trades.length, 0)];
      const trHead = ["Bên mua", "Bên bán", "KL", "Giá"], trRows = r.trades.map(t => [t.buy, t.sell, Num.fmt(t.qty), px(st, t.price)]);
      const bkHead = ["Sổ lệnh còn lại", "Giá", "KL"], bkRows = [...r.book.B.map(x => [x.id + " (" + T("Mua") + ")", px(st, x.price), Num.fmt(x.left)]), ...r.book.S.map(x => [x.id + " (" + T("Bán") + ")", px(st, x.price), Num.fmt(x.left)])];
      extra.push(tbl(trHead, trRows), tbl(bkHead, bkRows));
      tables.push({ title: "Các giao dịch khớp", head: trHead, rows: trRows }, { title: "Sổ lệnh còn lại", head: bkHead, rows: bkRows });
    }
    const res = { results, steps: S.steps, formula: S.formula, errors: warn, tables };
    CalcView.solution(box, res);
    extra.forEach(x => box.append(x));
    App.say(warn.length ? "warn" : "good", warn.length ? "Có {n} cảnh báo về sổ lệnh." : "✔ Đã khớp lệnh.", { n: warn.length });
    return res;
  }

  function allocData(st, list, fills) {
    const got = id => fills.filter(f => f.buy === id || f.sell === id).reduce((s, f) => s + f.qty, 0);
    return {
      head: ["Lệnh", "Bên", "Loại", "Giá", "Đặt", "Khớp", "Còn"],
      rows: list.map(o => [o.id, T(o.side === "B" ? "Mua" : "Bán"), o.type, o.type === "LO" ? px(st, o.price) : o.type, Num.fmt(o.qty), Num.fmt(got(o.id)), Num.fmt(o.qty - got(o.id))]),
      pick: i => got(list[i].id) > 0,
    };
  }

  return { run };
})();
