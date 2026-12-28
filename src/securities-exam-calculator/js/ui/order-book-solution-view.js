// Solves the order book (call auction or continuous), supports continuous step-by-step replay and practice mode.
const BookSolve = (() => {
  const hhmm = t => { const m = /^(\d{1,2})\s*[h:.]\s*(\d{1,2})?/i.exec(t || ""); return m ? m[1].padStart(2, "0") + ":" + (m[2] || "0").padStart(2, "0") : null; };
  let replayStep = null;

  function orders(st, warn, krx) {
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
      if (r.type === "MP" && st.exch === "HOSE" && krx) warn.push(T("{o}: HOSE dùng MTL thay cho MP (giải như MTL).", { o: label }));
      else if (r.type === "MP" && st.exch !== "HOSE") warn.push(T("{o}: lệnh MP là lệnh của HOSE (HNX dùng MTL/MOK/MAK).", { o: label }));
      if (["MTL", "MOK", "MAK"].includes(r.type) && st.exch === "HOSE" && !(krx && r.type === "MTL")) warn.push(T("{o}: lệnh {t} là lệnh của HNX.", { o: label, t: r.type }));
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

  function buildReplayBox(st, list, lim) {
    const total = list.length;
    if (total < 2) return null;
    if (replayStep == null || replayStep > total || replayStep < 1) replayStep = total;
    const wrap = document.createElement("div"); wrap.className = "replay-box";
    const bar = document.createElement("div"); bar.className = "replay-bar";
    const title = document.createElement("b"); title.textContent = T("⏯ Mô phỏng từng lệnh (Khớp liên tục)");
    const nav = document.createElement("span"); nav.className = "replay-nav";
    const body = document.createElement("div"); body.className = "replay-body";

    const renderStep = k => {
      replayStep = Math.max(1, Math.min(total, k));
      nav.innerHTML = "";
      const mk = (lbl, target, dis) => {
        const b = document.createElement("button"); b.type = "button"; b.textContent = lbl; b.disabled = dis;
        b.onclick = () => renderStep(target);
        nav.append(b);
      };
      mk("⏮", 1, replayStep === 1);
      mk("◀", replayStep - 1, replayStep === 1);
      const badge = document.createElement("span"); badge.className = "replay-pos";
      badge.textContent = T("Lệnh {k}/{n}", { k: replayStep, n: total });
      nav.append(badge);
      mk("▶", replayStep + 1, replayStep === total);
      mk("⏭", total, replayStep === total);

      const sub = list.slice(0, replayStep);
      const krx = st.rule === "krx" && st.exch !== "UPCOM";
      const r = Book.continuous(sub, { exch: st.exch, ceil: lim ? lim.ceil : Infinity, floor: lim ? lim.floor : 0, rule: krx ? "krx" : "old" });
      const cur = sub[replayStep - 1];
      const fills = r.trades.filter(t => t.by === cur.id);
      const sideText = T(cur.side === "B" ? "Mua" : "Bán");
      const priceText = cur.type === "LO" ? ` @ ${px(st, cur.price)}` : "";
      body.innerHTML = "";
      const sum = document.createElement("div"); sum.className = "replay-desc";
      sum.textContent = T("Vào lệnh {id}: {side} {type} {qty}{p}", { id: cur.id, side: sideText, type: cur.type, qty: Num.fmt(cur.qty), p: priceText }) +
        (fills.length ? " → " + T("Khớp: {f}", { f: fills.map(t => `${Num.fmt(t.qty)} @ ${px(st, t.price)}`).join("; ") }) : " → " + T("Chưa khớp ngay."));
      body.append(sum);
      const bkRows = [
        ...r.book.B.map(x => [x.id + " (" + T("Mua") + ")", px(st, x.price), Num.fmt(x.left)]),
        ...r.book.S.map(x => [x.id + " (" + T("Bán") + ")", px(st, x.price), Num.fmt(x.left)]),
      ];
      if (bkRows.length) body.append(tbl(["Sổ lệnh tại bước này", "Giá", "KL"], bkRows));
      else {
        const empty = document.createElement("div"); empty.className = "calc-src"; empty.textContent = T("Sổ lệnh đang trống sau bước này.");
        body.append(empty);
      }
    };
    bar.append(title, nav);
    wrap.append(bar, body);
    renderStep(replayStep);
    return wrap;
  }

  function compactKrxRows(st, list, r) {
    const active = new Set(list.filter(o => o.type === "LO").map(o => Math.round(o.price)).concat(r.recorded.map(o => o.price)));
    const rows = [], picked = [];
    let skipped = 0;
    const flush = () => { if (skipped) { rows.push([T("… {n} mức giá khác", { n: skipped }), "", "", "", "", ""]); picked.push(false); skipped = 0; } };
    for (const x of r.table) {
      if (active.has(x.p) || x.a || x.p === r.price) {
        flush();
        rows.push([px(st, x.p), Num.fmt(x.cb), Num.fmt(x.cs), Num.fmt(x.match), x.a ? "✓" : "", x.b ? "✓" : ""]);
        picked.push(x.p === r.price);
      } else skipped++;
    }
    flush();
    return { rows, picked };
  }

  function evalKrxCall(st, list, lim, step) {
    const ref = typeof st.ref === "number" ? st.ref * st.unit : NaN;
    const last = typeof st.last === "number" ? st.last * st.unit : NaN;
    const anchor = Number.isFinite(last) ? last : ref;
    const r = BookKrx.callAuction(list, { ref, last, ceil: lim ? lim.ceil : Infinity, floor: lim ? lim.floor : 0, exch: st.exch });
    const old = Book.callAuction(list, { anchor, minImbalance: st.minImb });
    step(r.recorded.length ? "1) Ghi giá cho lệnh ATO/ATC (theo quy định KRX): {rec}." : "1) Không có lệnh ATO/ATC trên sổ lệnh cần ghi giá.",
      r.recorded.length ? { rec: r.recorded.map(o => o.id + " (" + o.type + ") = " + px(st, o.price)).join("; ") } : undefined);
    const cumHead = ["Giá", "Mua cộng dồn", "Bán cộng dồn", "KL khớp", "Thoả a", "Thoả b"];
    const compact = compactKrxRows(st, list, r);
    const tableList = [{ title: "Bảng cộng dồn theo mức giá", head: cumHead, rows: compact.rows, pick: compact.picked }];
    let results = [];
    if (r.price == null) step("Không có mức giá nào khớp được (KL khớp = 0).");
    else {
      step("2) Điểm (a): KL khớp lớn nhất = {v} và mọi lệnh giá tốt hơn đều khớp hết ({n} mức).", { v: Num.fmt(r.volume), n: r.aCount });
      if (r.aCount > 1) step(r.bCount ? "3) Điểm (b): giữ mức có một bên khớp hết tại mức giá ({n} mức)." : "3) Điểm (b): không mức giá nào thoả ⇒ chuyển sang điểm (d).", { n: r.bCount });
      if (r.bCount > 1 || (!r.bCount && r.aCount > 1)) {
        step(r.bCount ? "4) Điểm (c): chọn mức gần giá {a} ({k}) nhất." : "4) Điểm (d): chọn trong tập (a) mức gần giá {a} ({k}) nhất.", { a: px(st, anchor), k: Number.isFinite(last) ? T("giá khớp gần nhất") : T("giá tham chiếu") });
      }
      if (r.tie) step("Vẫn hoà sau bước (c)/(d) ⇒ chọn mức giá cao hơn (quy định không nêu trường hợp này).");
      step("5) Phân bổ: giá đã ghi tốt hơn trước, cùng giá thì lệnh vào trước (không còn ưu tiên riêng cho ATO/ATC).");
      results = [R("Giá khớp", r.price / st.unit, 4), R("Khối lượng khớp", r.volume, 0)];
      const al = allocData(st, list, r.fills);
      tableList.push({ title: "Kết quả theo lệnh", head: al.head, rows: al.rows, pickFn: al.pick });
    }
    if (old.price !== r.price || old.volume !== r.volume) {
      step("So với cách giáo trình: KRX khớp {kp} (KL {kv}) · Giáo trình khớp {op} (KL {ov}).", {
        kp: r.price == null ? "—" : px(st, r.price), kv: Num.fmt(r.volume),
        op: old.price == null ? "—" : px(st, old.price), ov: Num.fmt(old.volume),
      });
    }
    return { results, tableList, callResult: r, oldResult: old, anchor };
  }

  function evalOldCall(st, list, step) {
    const anchor = (typeof st.last === "number" ? st.last : typeof st.ref === "number" ? st.ref : NaN) * st.unit;
    const r = Book.callAuction(list, { anchor, minImbalance: st.minImb });
    step("1) Lập bảng cộng dồn: KL mua cộng dồn từ giá cao xuống (cộng cả ATO/ATC), KL bán cộng dồn từ giá thấp lên; KL khớp = min(mua, bán).");
    const cumHead = ["Giá", "Mua cộng dồn", "Bán cộng dồn", "KL khớp", "KL dư"];
    const cumRows = r.table.map(x => [px(st, x.p), Num.fmt(x.cb), Num.fmt(x.cs), Num.fmt(x.match), Num.fmt(x.imb)]);
    const tableList = [{ title: "Bảng cộng dồn theo mức giá", head: cumHead, rows: cumRows, pick: r.table.map(x => x.p === r.price) }];
    let results = [];
    if (r.price == null) step("Không có mức giá nào khớp được (KL khớp = 0).");
    else {
      step("2) Chọn mức giá có KL khớp lớn nhất = {v}.", { v: Num.fmt(r.volume) });
      if (r.reason === "imb") step("Nhiều mức cùng KL ⇒ chọn mức có KL dư nhỏ nhất.");
      if (r.reason === "anchor" || r.reason === "higher") step("Nhiều mức cùng KL ⇒ chọn mức trùng hoặc gần giá {a} ({k}) nhất.", { a: px(st, anchor), k: typeof st.last === "number" ? T("giá khớp gần nhất") : T("giá tham chiếu") });
      if (r.reason === "higher") step("Vẫn hoà ⇒ chọn mức giá cao hơn.");
      step("3) Phân bổ: ATO/ATC trước, rồi giá tốt hơn, rồi lệnh vào trước. Lệnh ATO/ATC chưa khớp tự huỷ; LO chưa khớp chuyển sang phiên sau.");
      results = [R("Giá khớp", r.price / st.unit, 4), R("Khối lượng khớp", r.volume, 0)];
      const al = allocData(st, list, r.fills);
      tableList.push({ title: "Kết quả theo lệnh", head: al.head, rows: al.rows, pickFn: al.pick });
    }
    return { results, tableList, callResult: r, anchor };
  }

  function evaluate(st) {
    const warn = [], S = { steps: [], formula: [] }, step = (vi, p) => { S.steps.push(T(vi, p)); S.formula.push(false); };
    const krx = st.rule === "krx" && st.exch !== "UPCOM";
    const { list, lim } = orders(st, warn, krx);
    if (lim) step("Biên độ {ex}: trần {c}, sàn {f} (làm tròn về phía giá tham chiếu).", { ex: st.exch, c: px(st, lim.ceil), f: px(st, lim.floor) });
    let results = [], tableList = [], callResult = null, contResult = null, anchor = NaN;
    if (st.mode === "call" && krx) {
      const ev = evalKrxCall(st, list, lim, step);
      results = ev.results; tableList = ev.tableList; callResult = ev.callResult; anchor = ev.anchor;
    } else if (st.mode === "call") {
      const ev = evalOldCall(st, list, step);
      results = ev.results; tableList = ev.tableList; callResult = ev.callResult; anchor = ev.anchor;
    } else {
      const r = Book.continuous(list, { exch: st.exch, ceil: lim ? lim.ceil : Infinity, floor: lim ? lim.floor : 0, rule: krx ? "krx" : "old" });
      contResult = r;
      step("Lệnh vào sau khớp với lệnh đối ứng đã nằm trên sổ theo giá tốt nhất rồi thời gian; giá khớp là giá của lệnh nằm sẵn trên sổ.");
      r.events.forEach(e => {
        if (e.note === "call-only") return step("{o}: ATO/ATC không nhập được trong khớp liên tục.", { o: e.id });
        const fills = r.trades.filter(t => t.by === e.id).map(t => `${Num.fmt(t.qty)} @ ${px(st, t.price)}`).join("; ");
        if (fills) step("{o} khớp ngay: {f}", { o: e.id, f: fills });
        if (e.conv != null) step(e.type === "MP" || krx ? "{o}: còn {q} chuyển thành LO giá {p} (giá khớp cuối ± 1 bước giá)." : "{o}: còn {q} chuyển thành LO tại giá khớp cuối {p}.", { o: e.id, q: Num.fmt(e.rest), p: px(st, e.conv) });
        else if (e.rest && !fills) step("{o}: chưa khớp, chờ trên sổ.", { o: e.id });
        else if (e.rest) step("{o}: còn {q} chờ trên sổ.", { o: e.id, q: Num.fmt(e.rest) });
        if (e.cancel) step(e.type === "MOK" ? "{o}: không khớp được toàn bộ ⇒ huỷ cả lệnh (MOK)." : "{o}: huỷ phần chưa khớp {q}.", { o: e.id, q: Num.fmt(e.cancel) });
      });
      const vol = r.trades.reduce((s, t) => s + t.qty, 0);
      results = [R("Tổng khối lượng khớp", vol, 0), r.last == null ? RT("Giá khớp cuối", "—") : R("Giá khớp cuối", r.last / st.unit, 4), R("Số giao dịch", r.trades.length, 0)];
      const trHead = ["Bên mua", "Bên bán", "KL", "Giá"], trRows = r.trades.map(t => [t.buy, t.sell, Num.fmt(t.qty), px(st, t.price)]);
      const bkHead = ["Sổ lệnh còn lại", "Giá", "KL"], bkRows = [...r.book.B.map(x => [x.id + " (" + T("Mua") + ")", px(st, x.price), Num.fmt(x.left)]), ...r.book.S.map(x => [x.id + " (" + T("Bán") + ")", px(st, x.price), Num.fmt(x.left)])];
      tableList = [{ title: "Các giao dịch khớp", head: trHead, rows: trRows }, { title: "Sổ lệnh còn lại", head: bkHead, rows: bkRows }];
    }
    const askUnit = r => r.label.startsWith("Giá") ? (st.unit === 1 ? "đồng" : "nghìn đồng") : /khối lượng/i.test(r.label) ? "CP" : "";
    results = results.map(r => r.text == null ? { ...r, exact: true, askUnit: askUnit(r) } : r);
    const tables = tableList.map(({ title, head, rows }) => ({ title, head, rows }));
    return { krx, list, lim, anchor, callResult, contResult, tableList, res: { results, steps: S.steps, formula: S.formula, errors: warn, tables } };
  }

  function run(st, box) {
    const ev = evaluate(st);
    const { res, callResult, tableList, list, lim } = ev;
    const warn = res.errors;
    const extra = [];
    if (st.mode === "call" && callResult) {
      const chart = typeof SolChart !== "undefined" ? SolChart.callAuctionChart(callResult.table, callResult.price, st.unit) : null;
      if (chart) extra.push(chart);
    } else if (st.mode !== "call") {
      const replay = buildReplayBox(st, list, lim);
      if (replay) extra.push(replay);
    }
    tableList.forEach(t => extra.push(tbl(t.head, t.rows, t.pick ? i => t.pick[i] : t.pickFn)));
    if (typeof StudyTools !== "undefined" && !warn.length && StudyTools.renderPracticeGate(box, { id: "match-" + st.mode, title: BookView.title() }, res, null, () => run(st, box))) {
      App.say("good", "👁 Đang ẩn lời giải — tự tính rồi bấm Kiểm tra.");
      return res;
    }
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

  const resetReplay = () => { replayStep = null; };
  return { evaluate, run, resetReplay };
})();
