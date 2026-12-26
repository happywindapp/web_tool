// Put-through trades: the "Thoả thuận" part of the "Dòng tiền" tab and the block in the "Khớp lệnh" detail tab.
const PtView = (() => {
  const MINS = [0, 1, 10, 50, 100], BACK = 20, days = new Map(), listeners = [], RETRY = 60e3;
  let min = MINS.includes(Prefs.get("ptMin")) ? Prefs.get("ptMin") : 0, date = "", openSym = "", detailOpen = false;
  const e = s => Dom.esc(s ?? ""), dmy = TradeInput.dmy, changed = () => listeners.forEach(f => f());
  const bn = v => Fmt.en(v / 1e9, v >= 1e11 ? 0 : v >= 1e9 ? 1 : 2), share = (a, b) => !(b > 0) ? "–" : a / b >= 10 ? Fmt.en(a / b, 1) + "×" : Fmt.en(a / b * 100, 1) + "%";

  // date "" = the latest session trade by trade; another day = totals per ticker from VNDirect.
  function load() {
    if (!date) { PtStore.load(); return; }
    const d = date, hit = days.get(d);
    if (hit && (hit.rows || hit.busy || Date.now() - hit.at < RETRY)) return;
    const s = { busy: true, rows: null, at: 0 };
    days.set(d, s);
    Finfo.putThroughDay(d).then(r => { s.rows = r.map(PutThrough.day).filter(Boolean); }, err => { console.warn("PtView.load - get put-through day fail", d, err); s.at = Date.now(); })
      .finally(() => { s.busy = false; if (d === date) changed(); });
  }
  // An older day keeps the exchange of that day → show where the ticker is listed now, like the filter.
  const source = () => (date ? days.get(date)?.rows : PtStore.all() && PutThrough.sum(PtStore.all()))?.map(x => ({ ...x, ex: x.ex && (Universe.exchange(x.sym) || x.ex) }));
  const picked = floor => PutThrough.rank(source() || [], floor, min * 1e9);

  // Average price against the reference price of the same day.
  function diff(p, q) {
    if (!q?.ref || !p) return "<td>–</td>";
    return `<td class="${QuoteModel.tone(p, q)}">${Fmt.signed((p / q.ref - 1) * 100)}%</td>`;
  }
  function deals(sym, q) {
    const list = (PtStore.all() || []).filter(t => t.sym === sym).sort((a, b) => a.time < b.time ? 1 : -1);
    const head = ["Giờ", "Giá", "So với TC", "KL (CP)", "GT (tỷ)"].map(h => `<th>${e(T(h))}</th>`).join("");
    return `<table class="dtable num"><thead><tr>${head}</tr></thead><tbody>`
      + list.map(t => `<tr><td>${e(t.time)}</td><td>${Fmt.price(t.price)}</td>${diff(t.price, q)}<td>${Fmt.en(t.vol)}</td><td>${bn(t.val)}</td></tr>`).join("") + "</tbody></table>";
  }

  function row(x, qm) {
    const q = date ? x : qm.get(x.sym), on = !date && openSym === x.sym;
    return `<tr data-sym="${e(x.sym)}"><td><b>${e(x.sym)}</b> <span class="muted">${e(x.ex)}</span></td><td><b>${bn(x.val)}</b></td><td>${Fmt.en(x.vol)}</td><td>${Fmt.price(x.avg)}</td>${diff(x.avg, q)}`
      + `<td>${share(x.val, date ? x.matched : (q?.val || 0) * 1e9)}</td>${date ? "" : `<td><button data-fl="deals" data-v="${e(x.sym)}" aria-expanded="${on}" title="${e(T("Xem từng lệnh thoả thuận"))}">${x.n} ${on ? "▴" : "▾"}</button></td>`}</tr>`
      + (on ? `<tr class="pt-deals"><td colspan="7">${deals(x.sym, q)}</td></tr>` : "");
  }

  function html(qm, floor, floorSelect) {
    load();
    const last = PtStore.session(), opts = [["", T("{d} (từng lệnh)", { d: dmy(last) })], ...Array.from({ length: BACK }, (_, i) => PtStore.before(last, i + 1)).filter(Boolean).map(d => [d, dmy(d)])];
    const select = (k, label, items, cur) => `<label>${e(label)} <select data-fl="${k}">${items.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
    const bar = `<div class="dsec flow-bar-ctl">${select("ptDate", T("Phiên giao dịch"), opts, date)}${floorSelect}${select("ptMin", T("GT mỗi mã từ"), MINS.map(m => [m, m ? T("{n} tỷ", { n: m }) : T("Tất cả")]), min)}</div>`;
    const src = source(), failed = date ? days.get(date).at > 0 && !days.get(date).busy : PtStore.failed();
    const failText = src ? T("Không tải được bản mới — đang hiện dữ liệu cũ, tool sẽ tự thử lại.") : T("Không tải được giao dịch thoả thuận. Tool sẽ tự thử lại."), warn = failed ? `<p class="bad pad">${e(failText)}</p>` : "";
    if (!src) return bar + (warn || `<p class="mk-progress">${e(T("Đang tải giao dịch thoả thuận…"))}</p>`);
    const r = picked(floor);
    if (!r.list.length) return bar + warn + `<p class="muted pad">${e(date && !src.length ? T("VNDirect chưa có dữ liệu của phiên này.") : src.some(x => x.val > 0) ? T("Không có mã nào khớp bộ lọc.") : T("Chưa có giao dịch thoả thuận cổ phiếu nào."))}</p>`;
    const head = ["Mã", "GT (tỷ)", "KL (CP)", "Giá TB", "So với TC", "So với khớp lệnh", ...(date ? [] : ["Số lệnh"])];
    return bar + warn + `<div class="dsec"><b>${e(T("Thoả thuận {v} tỷ · {n} mã", { v: bn(r.tot), n: r.list.length }))}</b>${date ? "" : ` <span class="muted">${e(T("{n} lệnh", { n: Fmt.en(r.n) }))}</span>`}</div>`
      + `<div class="fscroll"><table class="dtable num pt-table"><thead><tr>${head.map(h => `<th>${e(T(h))}</th>`).join("")}</tr></thead><tbody>${r.list.map(x => row(x, qm)).join("")}</tbody></table></div>`
      + `<p class="muted pad">${e(T("Cổ phiếu, ETF và chứng quyền; không gồm trái phiếu, phái sinh. So với TC = giá thoả thuận bình quân so với giá tham chiếu cùng phiên. So với khớp lệnh = GT thoả thuận / GT khớp lệnh của mã. Nguồn: {s}.", { s: date ? "VNDirect" : "VPS" }))}</p>`;
  }

  // Detail tab: d = { days } (60 sessions from VNDirect, null when that load failed).
  function symbolHtml(sym, d, q) {
    if (d.off) return "";
    const all = PtStore.all(), x = all && PutThrough.sum(all.filter(t => t.sym === sym))[0], ses = PtStore.session();
    const hist = (d.days || []).map(PutThrough.day).filter(r => r && !(x && r.date === ses)).sort((a, b) => a.date < b.date ? -1 : 1);
    if (x && hist.length) hist.push({ ...x, date: ses, matched: (q?.val || 0) * 1e9 });
    const title = !all ? (PtStore.failed() ? T("không tải được") : T("Đang tải…")) : x ? T("{v} tỷ · {q} CP · {n} lệnh", { v: bn(x.val), q: Fmt.en(x.vol), n: x.n }) : T("không có");
    const tot = hist.reduce((s, r) => ({ v: s.v + r.val, m: s.m + r.matched, n: s.n + (r.val > 0) }), { v: 0, m: 0, n: 0 });
    const chart = !d.days ? `<p class="bad pad">${e(T("Không tải được lịch sử thoả thuận từ VNDirect."))}</p>` : !tot.n ? `<p class="muted pad">${e(T("{n} phiên gần đây không có thoả thuận.", { n: hist.length }))}</p>`
      : `<p class="muted pad">${e(T("GT thoả thuận {n} phiên (tỷ đồng): tổng {v} tỷ, {k} phiên có thoả thuận, bằng {p} khớp lệnh.", { n: hist.length, v: bn(tot.v), k: tot.n, p: share(tot.v, tot.m) }))}</p>`
        + VSvg.bars(hist.map((r, i) => (hist.length - 1 - i) % 12 ? "" : `${r.date.slice(8, 10)}/${r.date.slice(5, 7)}`), [{ cls: "barA", values: hist.map(r => r.val / 1e9) }]);
    return `<details class="pt-box"${detailOpen ? " open" : ""}><summary><b>${e(T("Thoả thuận phiên {d}", { d: dmy(ses).slice(0, 5) }))}</b>: ${e(title)}</summary>`
      + (x ? `<p class="pad">${e(T("Giá bình quân {p}, bằng {s} GT khớp lệnh của mã.", { p: Fmt.price(x.avg), s: share(x.val, (q?.val || 0) * 1e9) }))}</p>` : "") + chart + (x ? deals(sym, q) : "") + "</details>";
  }

  // Returns true when the view has to be drawn again.
  function act(k, v) {
    if (k === "deals") openSym = openSym === v ? "" : v;
    else if (k === "ptDate") date = v;
    else if (k === "ptMin" && MINS.includes(+v)) { min = +v; Prefs.set("ptMin", min); }
    else return false;
    return true;
  }
  PtStore.onChange(changed);
  return { html, symbolHtml, act, symbols: floor => picked(floor).list.map(x => x.sym), setOpen: v => { detailOpen = v; }, onChange: f => listeners.push(f) };
})();
