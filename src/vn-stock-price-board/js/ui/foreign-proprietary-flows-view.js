// "Dòng tiền" tab: put-through trades (PtView) or top net buy / sell of foreign investors and proprietary desks over 1–20 sessions (VNDirect finfo), filter by exchange.
const FlowsView = (() => {
  const DAYS = [1, 5, 10, 20], FLOORS = ["", "HOSE", "HNX", "UPCOM"], N = 15;
  let days = DAYS.includes(Prefs.get("flowDays")) ? Prefs.get("flowDays") : 1, floor = FLOORS.includes(Prefs.get("flowFloor")) ? Prefs.get("flowFloor") : "";
  let mode = Prefs.get("flowMode") === "pt" ? "pt" : "net", data = null, key = "", busy = false, failed = 0, at = 0, seq = 0;
  const listeners = [], RETRY = 60e3, TTL = 30 * 60e3;
  const e = s => Dom.esc(s ?? "");
  // Old rows keep the exchange of their day → group by where the ticker is listed now.
  const exOf = r => Universe.exchange(r.code) || r.floor, exchange = () => Universe.floors().includes(floor) ? floor : "";
  const bn = v => Fmt.signed(v / 1e9, 1);
  const dmy = s => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

  // failed = time of the last failure for this key → retry at most once a minute (render → load runs on every poll).
  async function load() {
    const k = String(days);
    if (key === k && (busy || Date.now() - failed < RETRY || (data && Date.now() - at < TTL))) return;
    if (key !== k) data = null;
    const my = ++seq; key = k; busy = true; failed = 0;
    try {
      const dates = await Finfo.tradingDates(days + 1);
      if (dates.length < days) throw new Error("no trading dates");
      // Proprietary data lags a day → read one session earlier and keep its own newest N dates.
      const [fr, pr] = await Promise.all([Finfo.foreignsSince(dates[days - 1]), Finfo.proprietarySince(dates[Math.min(days, dates.length - 1)])]);
      if (my !== seq) return;
      const f = fr.map(FlowRank.norm), p = pr.map(FlowRank.norm);
      data = { f, fd: FlowRank.lastDates(f, days), p, pd: FlowRank.lastDates(p, days) };
      at = Date.now();
    } catch (err) {
      if (my !== seq) return;
      console.warn("FlowsView.load - get foreign / proprietary flows fail", err);
      failed = Date.now();
    }
    busy = false;
    listeners.forEach(fn => fn());
  }

  function table(list, max, quotes) {
    if (!list.length) return `<p class="muted pad">${e(T("Không có dữ liệu."))}</p>`;
    return `<table class="dtable flow"><tbody>` + list.map(x => {
      const q = quotes.get(x.code), w = Math.max(2, Math.abs(x.net) / max * 100).toFixed(0);
      return `<tr data-sym="${e(x.code)}"><td><b>${e(x.code)}</b> <span class="muted">${e(x.floor)}</span></td>`
        + `<td>${q && q.last ? `<span class="${QuoteModel.tone(q.last, q)}">${Fmt.price(q.last)} ${Fmt.pct(q, q.pct)}</span>` : ""}</td>`
        + `<td class="${x.net > 0 ? "up" : "down"}"><b>${bn(x.net)}</b></td><td class="flow-bar"><i class="${x.net > 0 ? "upb" : "downb"}" style="width:${w}%"></i></td></tr>`;
    }).join("") + `</tbody></table>`;
  }

  function block(title, rows, dates, quotes, note) {
    if (!dates.length) return `<div class="dsec"><b>${e(title)}</b></div><p class="muted pad">${e(T("Không có dữ liệu."))}</p>`;
    const r = FlowRank.rank(FlowRank.sum(rows, dates, exchange(), exOf), N), max = Math.max(1, ...[...r.buy, ...r.sell].map(x => Math.abs(x.net)));
    const span = dates.length > 1 ? `${dmy(dates[dates.length - 1])} – ${dmy(dates[0])}` : dmy(dates[0]);
    const tot = T("Ròng {n} tỷ · mua {b} tỷ · bán {s} tỷ", { n: bn(r.tot.net), b: Fmt.en(r.tot.buy / 1e9, 0), s: Fmt.en(r.tot.sell / 1e9, 0) });
    return `<div class="dsec"><b>${e(title)}</b> <span class="muted">${e(span)}</span> <b class="${r.tot.net >= 0 ? "up" : "down"}">${e(tot)}</b></div>`
      + (note ? `<p class="muted pad">${e(note)}</p>` : "")
      + `<div class="mk-tops"><div class="mk-top"><b class="up">${e(T("Top mua ròng (tỷ đồng)"))}</b>${table(r.buy, max, quotes)}</div>`
      + `<div class="mk-top"><b class="down">${e(T("Top bán ròng (tỷ đồng)"))}</b>${table(r.sell, max, quotes)}</div></div>`;
  }

  function html(quotes) {
    const qm = new Map(quotes.map(q => [q.sym, q])), seg = [["net", "Khối ngoại & tự doanh"], ["pt", "Thoả thuận"]].map(([k, l]) => `<button data-fl="mode" data-v="${k}" class="${k === mode ? "on" : ""}" aria-pressed="${k === mode}">${e(T(l))}</button>`).join("");
    const head = `<div class="dsec"><span class="seg">${seg}</span></div>`;
    const floorSelect = `<label>${e(T("Sàn giao dịch"))} <select data-fl="floor">${["", ...Universe.floors()].map(f => `<option value="${f}"${f === exchange() ? " selected" : ""}>${e(f || T("Tất cả"))}</option>`).join("")}</select></label>`;
    if (mode === "pt") return `<div class="market">${head}${PtView.html(qm, exchange(), floorSelect)}</div>`;
    load();
    const bar = `${head}<div class="dsec flow-bar-ctl"><label>${e(T("Số phiên"))} <select data-fl="days">${DAYS.map(d => `<option value="${d}"${d === days ? " selected" : ""}>${d}</option>`).join("")}</select></label>${floorSelect}</div>`;
    const wait = T(days >= 10 ? "Đang tải dòng tiền {n} phiên (khoảng 3 MB)…" : "Đang tải dòng tiền {n} phiên…", { n: days });
    const body = failed && !data ? `<p class="muted pad">${e(T("Không tải được dữ liệu từ VNDirect. Thử lại sau."))}</p>`
      : !data ? `<p class="mk-progress">${e(wait)}</p>`
      : block(T("Khối ngoại"), data.f, data.fd, qm, "")
        + block(T("Tự doanh CTCK"), data.p, data.pd, qm, T("Tự doanh công bố sau phiên khoảng 1 ngày, chủ yếu cổ phiếu HOSE."));
    return `<div class="market">${bar}${body}<p class="muted pad">${e(T("Nguồn: VNDirect finfo, cuối ngày (không phải realtime). Bấm mã để xem chi tiết."))}</p></div>`;
  }

  // Select change or button click → true when the view was redrawn.
  function act(el) {
    const k = el.dataset?.fl, v = el.dataset?.v ?? el.value;
    if (!k) return false;
    if (k === "days") { days = +v; Prefs.set("flowDays", days); }
    else if (k === "floor") { floor = FLOORS.includes(v) ? v : ""; Prefs.set("flowFloor", floor); }
    else if (k === "mode") { mode = v; Prefs.set("flowMode", mode); }
    else if (!PtView.act(k, v)) return false;
    listeners.forEach(fn => fn());
    return true;
  }
  PtView.onChange(() => { if (mode === "pt") listeners.forEach(fn => fn()); });

  // Tickers on screen → the board polls only these for the price column (not the whole market).
  function symbols() {
    if (mode === "pt") return PtView.symbols(exchange());
    if (!data) return [];
    const top = (rows, dates) => { const r = FlowRank.rank(FlowRank.sum(rows, dates, exchange(), exOf), N); return [...r.buy, ...r.sell].map(x => x.code); };
    return [...new Set([...top(data.f, data.fd), ...top(data.p, data.pd)])];
  }

  return { html, act, symbols, onChange: f => listeners.push(f) };
})();
