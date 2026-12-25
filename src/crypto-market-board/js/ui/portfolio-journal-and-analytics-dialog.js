// Portfolio Analytics & Trade Journal dialog: transaction log (WAC realized/unrealized P&L), equity curve vs BTC, and rebalance planner.
const TxLog = (() => {
  const MAX = 500;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clean = arr => Array.isArray(arr) ? arr.filter(x => x && CoinParse.isSymbol(x.sym) && (x.side === "buy" || x.side === "sell") && +x.qty > 0 && +x.price >= 0).slice(0, MAX)
    .map(x => ({ id: /^[a-z0-9]{4,20}$/.test(x.id || "") ? x.id : uid(), sym: x.sym, side: x.side, qty: +x.qty, price: +x.price, fee: +x.fee > 0 ? +x.fee : 0, time: +x.time > 0 ? +x.time : Date.now(), note: typeof x.note === "string" ? x.note.slice(0, 200) : "" })) : [];
  let list = clean(Prefs.get("txLog", []));
  const fns = [];
  const changed = () => { Prefs.set("txLog", list); fns.forEach(f => f()); };
  const reload = () => { list = clean(Prefs.get("txLog", [])); };
  addEventListener("storage", e => { if (e.key === Prefs.P + "txLog") { reload(); fns.forEach(f => f()); } });

  function add(tx) {
    reload();
    const item = clean([tx])[0];
    if (!item || list.length >= MAX) return false;
    list = [item, ...list]; changed(); return true;
  }
  function remove(id) { reload(); list = list.filter(x => x.id !== id); changed(); }
  function merge(raw) {
    reload();
    const have = new Set(list.map(x => `${x.sym}|${x.side}|${x.qty}|${x.price}|${x.time}`));
    list = [...list, ...clean(raw).filter(x => !have.has(`${x.sym}|${x.side}|${x.qty}|${x.price}|${x.time}`))].slice(0, MAX);
    changed();
  }
  return { all: () => list.slice(), add, remove, merge, onChange: f => fns.push(f) };
})();

const PortfolioDlg = (() => {
  const TABS = [["journal", "Nhật ký giao dịch"], ["equity", "Đường cong & Rủi ro"], ["rebal", "Cân bằng lại"]];
  const DAYS = [30, 90, 180, 365];
  let tab = "journal", sym = "BTC", days = 90, chart = null, seq = 0, extraUsd = 0, targets = {};
  const e = s => Dom.esc(s ?? "");
  const card = (l, v, cls = "") => `<div class="card"><span>${e(l)}</span><b class="${cls}">${e(v)}</b></div>`;

  function heldRows() {
    const entries = Holdings.entries();
    return Object.entries(entries).filter(([, h]) => h.qty > 0).map(([s, h]) => ({ sym: s, qty: h.qty, cost: h.cost, price: Coins.row(s).last || 0 }));
  }

  function journalHtml() {
    const txs = TxLog.all(), summary = [...PortfolioMath.replayTxs(txs).values()];
    let totReal = 0, totUnreal = 0, totFees = 0;
    const sumRows = summary.map(st => {
      const last = Coins.row(st.sym).last || 0, val = st.qty * last, unreal = st.qty > 0 && st.cost > 0 && last > 0 ? val - st.qty * st.cost : 0;
      totReal += st.realized; totUnreal += unreal; totFees += st.fees;
      return `<tr><td><button class="rchip" data-coin="${e(st.sym)}">${e(st.sym)}</button></td><td>${e(Fmt.qty(st.qty))}${st.oversold ? " ⚠" : ""}</td><td>${st.cost ? e(Fmt.money(st.cost)) : "—"}</td>`
        + `<td class="${Fmt.tone(st.realized)}">${(st.realized >= 0 ? "+" : "-") + e(Fmt.moneyBig(Math.abs(st.realized)))}</td>`
        + `<td class="${Fmt.tone(unreal)}">${st.qty > 0 ? (unreal >= 0 ? "+" : "-") + e(Fmt.moneyBig(Math.abs(unreal))) : "—"}</td><td class="muted">${e(Fmt.money(st.fees))}</td></tr>`;
    }).join("");
    const lp = Coins.row(sym).last, over = summary.filter(st => st.oversold);
    return `<div class="posform"><label>${e(T("Coin"))}<input type="text" id="txSym" value="${e(sym)}" spellcheck="false" autocomplete="off"></label>`
      + `<label>${e(T("Loại"))}<select id="txSide"><option value="buy">${e(T("Mua"))}</option><option value="sell">${e(T("Bán"))}</option></select></label>`
      + `<label>${e(T("Số lượng"))}<input type="number" id="txQty" min="0" step="any" placeholder="0.1"></label>`
      + `<label>${e(T("Giá (USD)"))}<input type="number" id="txPrice" min="0" step="any" value="${lp ? e(String(+lp.toPrecision(6))) : ""}"></label>`
      + `<label>${e(T("Phí (USD)"))}<input type="number" id="txFee" min="0" step="any" value="0"></label>`
      + `<label>${e(T("Ngày"))}<input type="date" id="txDate" value="${new Date().toLocaleDateString("sv")}"></label>`
      + `<label class="wide">${e(T("Ghi chú"))}<input type="text" id="txNote" maxlength="200" placeholder="${e(T("VD: DCA tuần 1"))}"></label>`
      + `<button class="main" data-pf="addTx">${e(T("Ghi giao dịch"))}</button>`
      + (summary.length ? `<button data-pf="syncHold" title="${e(T("Cập nhật số lượng và giá vốn WAC từ nhật ký sang vị thế ★"))}">${e(T("Đồng bộ sang vị thế ★"))}</button>` : "") + `</div>`
      + (summary.length ? `<div class="cards">${card(T("Lãi/lỗ đã chốt"), (totReal >= 0 ? "+" : "-") + Fmt.moneyBig(Math.abs(totReal)), Fmt.tone(totReal))}`
        + `${card(T("Lãi/lỗ chưa chốt"), (totUnreal >= 0 ? "+" : "-") + Fmt.moneyBig(Math.abs(totUnreal)), Fmt.tone(totUnreal))}${card(T("Tổng phí"), Fmt.money(totFees))}</div>`
        + `<div class="dsec"><b>${e(T("Tổng hợp theo coin (WAC)"))}</b></div>`
        + `<table class="dtable"><thead><tr><th>Coin</th><th>${e(T("Còn giữ"))}</th><th>${e(T("Giá vốn WAC"))}</th><th>${e(T("Đã chốt"))}</th><th>${e(T("Chưa chốt"))}</th><th>${e(T("Phí"))}</th></tr></thead><tbody>${sumRows}</tbody></table>`
        + (over.length ? `<p class="sc-note warn">${e(T("⚠ {list}: bán nhiều hơn số đã ghi mua. Phần thiếu lệnh mua không tính vào lãi đã chốt và coin này không được đồng bộ sang vị thế ★ — ghi thêm lệnh mua còn thiếu.", { list: over.map(st => `${st.sym} ${Fmt.qty(st.oversold)}`).join(", ") }))}</p>` : "") : "")
      + `<div class="dsec"><b>${e(T("Lịch sử giao dịch"))} (${txs.length})</b></div>`
      + (txs.length ? `<table class="dtable"><thead><tr><th>${e(T("Ngày"))}</th><th>Coin</th><th>${e(T("Loại"))}</th><th>${e(T("Số lượng"))}</th><th>${e(T("Giá"))}</th><th>${e(T("Giá trị"))}</th><th>${e(T("Ghi chú"))}</th><th></th></tr></thead><tbody>`
        + txs.slice(0, 100).map(t => `<tr><td class="muted">${e(Fmt.date(t.time))}</td><td><b>${e(t.sym)}</b></td><td class="${t.side === "buy" ? "up" : "down"}">${e(t.side === "buy" ? T("Mua") : T("Bán"))}</td><td>${e(Fmt.qty(t.qty))}</td><td>${e(Fmt.money(t.price))}</td><td>${e(Fmt.moneyBig(t.qty * t.price))}</td><td class="muted">${e(t.note)}</td><td><button data-pf="delTx" data-id="${e(t.id)}">🗑</button></td></tr>`).join("") + `</tbody></table>`
        : `<p class="muted">${e(T("Chưa có giao dịch nào. Ghi lệnh mua/bán ở trên để theo dõi giá vốn WAC và lãi đã chốt."))}</p>`);
  }

  async function loadEquity() {
    const box = $("pfEqBox"); if (!box) return;
    const held = heldRows().filter(h => Coins.pair(h.sym));
    if (!held.length) { box.innerHTML = `<p class="muted">${e(T("Chưa có vị thế coin có cặp USDT Binance để vẽ đường cong tài sản."))}</p>`; return; }
    const my = ++seq;
    box.innerHTML = `<p class="muted">${e(T("Đang tải nến ngày cho {n} coin…", { n: held.length }))}</p>`;
    try {
      const syms = [...new Set(["BTC", ...held.map(h => h.sym)])];
      const map = new Map();
      await Promise.all(syms.map(async s => { const b = await DailyBars.get(Coins.pair(s)); if (b && b.length > 2) map.set(s, b.slice(0, -1)); }));
      if (my !== seq) return;
      const res = PortfolioMath.equityCurve(held, map, map.get("BTC"), days);
      if (!res) { box.innerHTML = `<p class="muted">${e(T("Không đủ lịch sử chung giữa các coin trong kỳ này."))}</p>`; return; }
      box.innerHTML = `<div class="cards">${card(T("Lợi suất danh mục ({d}d)", { d: res.days }), Fmt.pct(res.totalReturnPct, 1), Fmt.tone(res.totalReturnPct))}`
        + `${card(T("So với giữ 100% BTC"), Fmt.pct(res.alphaPct, 1), Fmt.tone(res.alphaPct))}`
        + `${card(T("Sụt giảm tối đa"), Fmt.pct(res.maxDdPct, 1), "down")}`
        + `${card(T("Beta với BTC"), res.beta == null ? "—" : Fmt.en(res.beta, 2))}`
        + `${card(T("Biến động năm"), res.annualVol == null ? "—" : Fmt.en(res.annualVol, 1) + "%")}</div>`
        + `<div class="cbox sc-box tall"><div class="clegend" id="pfEqL"></div><div class="chost" id="pfEqH"></div></div>`
        + `<p class="sc-note">${e(T("Ước tính lùi từ vị thế hiện tại (chỉ số gốc = 100, gồm {list}). Không phản ánh các giao dịch mua/bán giữa kỳ.", { list: res.covered.join(", ") }))}</p>`;
      if (chart) chart.destroy();
      chart = SeriesChart.create($("pfEqH"), { legend: $("pfEqL"), fmt: v => Fmt.en(v, 1) });
      chart.set([{ title: T("Danh mục (gốc 100)"), type: "area", color: "#14b8a6", data: res.curve.map(c => ({ time: c.time, value: c.idx })) },
        { title: T("Giữ 100% BTC"), color: "#f59e0b", data: res.curve.map(c => ({ time: c.time, value: c.btcIdx })) }]);
    } catch (err) {
      if (my === seq) { console.warn("PortfolioDlg.loadEquity - fail", err.message); box.innerHTML = `<div class="errbox">${e(T("Không tải được dữ liệu lịch sử từ Binance."))}</div>`; }
    }
  }

  function rebalSummaryHtml(held) {
    const plan = PortfolioMath.rebalance(held, targets, extraUsd);
    if (!plan) return "";
    return plan.items.map(it => {
      const act = it.action === "hold" ? `<span class="muted">${e(T("Giữ nguyên"))}</span>`
        : `<b class="${it.action === "buy" ? "up" : "down"}">${e(it.action === "buy" ? T("Mua") : T("Bán"))} ${e(Fmt.moneyBig(Math.abs(it.diffUsd)))}</b>`;
      const qty = it.action !== "hold" ? (it.diffQty > 0 ? "+" : "") + e(Fmt.qty(it.diffQty)) + " " + e(it.sym) : "—";
      const tr = $("toolDlg").querySelector(`tr[data-rbrow="${it.sym}"]`);
      if (tr) { tr.querySelector("[data-rbact]").innerHTML = act; tr.querySelector("[data-rbqty]").textContent = qty; }
    }), `<p class="sc-note">${e(T("Tổng % nhập: {w}% (tự chuẩn hoá về 100%). Tổng danh mục sau cân bằng: {v}.", { w: Fmt.en(plan.weightSum, 1), v: Fmt.moneyBig(plan.totalTarget) }))}</p>`;
  }

  function rebalHtml() {
    const held = heldRows().filter(r => r.price > 0);
    if (!held.length) return `<p class="muted">${e(T("Thêm vị thế (số lượng > 0) trong ★ Danh mục trước khi dùng Cân bằng lại."))}</p>`;
    const total = held.reduce((t, r) => t + r.qty * r.price, 0);
    for (const r of held) if (!(targets[r.sym] >= 0)) targets[r.sym] = +(r.qty * r.price / total * 100).toFixed(1);
    const plan = PortfolioMath.rebalance(held, targets, extraUsd);
    return `<div class="posform"><label>${e(T("Vốn nạp thêm (USD, có thể âm nếu rút)"))}<input type="number" id="rbExtra" step="any" value="${e(extraUsd)}"></label>`
      + `<button data-pf="eqWeight">${e(T("Chia đều %"))}</button></div>`
      + `<table class="dtable"><thead><tr><th>Coin</th><th>${e(T("Hiện tại"))}</th><th>${e(T("% hiện tại"))}</th><th>${e(T("% mục tiêu"))}</th><th>${e(T("Cần thao tác"))}</th><th>${e(T("Số lượng"))}</th></tr></thead><tbody>`
      + held.map(r => {
        const it = plan && plan.items.find(x => x.sym === r.sym);
        const act = !it || it.action === "hold" ? `<span class="muted">${e(T("Giữ nguyên"))}</span>`
          : `<b class="${it.action === "buy" ? "up" : "down"}">${e(it.action === "buy" ? T("Mua") : T("Bán"))} ${e(Fmt.moneyBig(Math.abs(it.diffUsd)))}</b>`;
        return `<tr data-rbrow="${e(r.sym)}"><td><b>${e(r.sym)}</b></td><td>${e(Fmt.moneyBig(r.qty * r.price))}</td><td>${e(Fmt.en(it ? it.curPct : 0, 1))}%</td>`
          + `<td><input type="number" class="rb-w" data-rb="${e(r.sym)}" min="0" max="100" step="0.5" value="${e(targets[r.sym])}"></td>`
          + `<td data-rbact>${act}</td><td class="muted" data-rbqty>${it && it.action !== "hold" ? (it.diffQty > 0 ? "+" : "") + e(Fmt.qty(it.diffQty)) + " " + e(r.sym) : "—"}</td></tr>`;
      }).join("") + `</tbody></table>`
      + `<div id="rbNote">${plan ? `<p class="sc-note">${e(T("Tổng % nhập: {w}% (tự chuẩn hoá về 100%). Tổng danh mục sau cân bằng: {v}.", { w: Fmt.en(plan.weightSum, 1), v: Fmt.moneyBig(plan.totalTarget) }))}</p>` : ""}</div>`;
  }

  function render() {
    const dlg = $("toolDlg");
    dlg.dataset.kind = "portfolio";
    if (chart) { chart.destroy(); chart = null; }
    const body = tab === "journal" ? journalHtml() : tab === "rebal" ? rebalHtml()
      : `<div class="dsec"><b>${e(T("Đường cong tài sản vs BTC"))}</b><span class="seg">${DAYS.map(d => `<button data-pf="days" data-v="${d}"${d === days ? ' class="on"' : ""}>${d}d</button>`).join("")}</span></div><div id="pfEqBox"></div>`;
    dlg.innerHTML = `<div class="dlg-head"><b>📊 ${e(T("Phân tích danh mục & Nhật ký"))}</b><button data-pf="close">✕</button></div>`
      + `<nav class="dtabs">${TABS.map(([k, l]) => `<button data-pf="tab" data-v="${k}"${k === tab ? ' class="on"' : ""}>${e(T(l))}</button>`).join("")}</nav>`
      + `<div class="dlg-body">${body}</div>`;
    if (tab === "equity") loadEquity();
  }

  function open(t = "journal", s = "") {
    if (TABS.some(x => x[0] === t)) tab = t;
    if (CoinParse.isSymbol(s)) sym = s;
    render();
    if (!$("toolDlg").open) $("toolDlg").showModal();
  }

  function init() {
    const dlg = $("toolDlg");
    dlg.addEventListener("click", ev => {
      if (dlg.dataset.kind !== "portfolio") return;
      const b = ev.target.closest("[data-pf]");
      if (!b) return;
      const a = b.dataset.pf;
      if (a === "close") dlg.close();
      if (a === "tab") { tab = b.dataset.v; render(); }
      if (a === "days") { days = +b.dataset.v; render(); }
      if (a === "addTx") {
        const s = CoinParse.norm($("txSym").value), ok = CoinParse.isSymbol(s) && TxLog.add({ sym: s, side: $("txSide").value, qty: +$("txQty").value, price: +$("txPrice").value, fee: +$("txFee").value || 0, time: Date.parse($("txDate").value || new Date().toLocaleDateString("sv")), note: $("txNote").value });
        if (!ok) { PersonalUI.toast(T("Giao dịch không hợp lệ: cần mã coin và số lượng > 0."), "down"); return; }
        sym = s; render();
      }
      if (a === "delTx") { TxLog.remove(b.dataset.id); render(); }
      if (a === "syncHold") {
        const rep = [...PortfolioMath.replayTxs(TxLog.all())].filter(([, st]) => !st.oversold);
        for (const [s, st] of rep) { Holdings.set(s, { qty: st.qty > 0 ? +st.qty.toPrecision(8) : null, cost: st.cost > 0 ? +st.cost.toPrecision(6) : null }); if (st.qty > 0 && !Watch.has(s)) Watch.add([s]); }
        Controls.say("good", "✔ Đã đồng bộ {n} coin từ nhật ký sang vị thế ★.", { n: rep.length });
      }
      if (a === "eqWeight") {
        const held = heldRows().filter(r => r.price > 0), w = +(100 / Math.max(1, held.length)).toFixed(1);
        held.forEach(r => { targets[r.sym] = w; }); render();
      }
    });
    dlg.addEventListener("input", ev => {
      if (dlg.dataset.kind !== "portfolio" || tab !== "rebal") return;
      if (ev.target.id === "rbExtra") extraUsd = +ev.target.value || 0;
      else if (ev.target.dataset.rb) targets[ev.target.dataset.rb] = +ev.target.value || 0;
      else return;
      const note = $("rbNote");
      if (note) note.innerHTML = rebalSummaryHtml(heldRows().filter(r => r.price > 0));
    });
    dlg.addEventListener("close", () => { seq++; if (chart) { chart.destroy(); chart = null; } });
  }

  return { init, open };
})();
