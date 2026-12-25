// "Hiệu suất" tab of the 💼 dialog: realised + unrealised P&L, dividends, win rate, by month / ticker, and the VNINDEX comparison.
const PerfView = (() => {
  let bars = null, state = "idle";
  const e = s => Dom.esc(s ?? "");

  async function load() {
    const first = LedgerStore.all().map(x => x.date).filter(Boolean).sort()[0];
    if (!first || state === "loading") return;
    state = "loading";
    try {
      const now = Math.floor(Date.now() / 1000), from = Math.floor(Date.parse(first) / 1000) - 30 * 86400;
      bars = await History.load("VNINDEX", "D", from, now);
      state = bars.length ? "ok" : "error";
    } catch (err) { console.warn("PerfView.load - get VNINDEX bars fail", err); state = "error"; }
    if (PortfolioDlg.isOpen()) PortfolioDlg.render();
  }

  const signed = v => `<b class="${Portfolio.tone(v)}">${e(Portfolio.fmtSignedVnd(v))}</b>`;
  const stat = (l, v, title = "") => `<div${title ? ` title="${e(title)}"` : ""}><span>${e(l)}</span>${v}</div>`;
  const table = (heads, rows) => `<div class="fscroll"><table class="dtable num"><thead><tr>${heads.map(h => `<th>${e(T(h))}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;

  function indexHtml(entries, rep) {
    const head = `<div class="dsec"><b>${e(T("So với VNINDEX"))}</b></div>`;
    if (state === "error") return head + `<p class="bad pad">${e(T("Không tải được dữ liệu VNINDEX từ VNDirect. Mở lại mục này để thử lại."))}</p>`;
    if (state !== "ok") return entries.some(x => x.date) ? head + `<p class="muted pad">${e(T("Đang tải dữ liệu VNINDEX…"))}</p>` : "";
    const r = PerfMath.versusIndex(entries, rep, bars, PortfolioDlg.priceOf);
    const skipped = r.skipped.length ? `<p class="muted pad">${e(T("Không tính {n} mã vì thiếu ngày mua, thiếu giá hoặc lệnh lỗi: {list}.", { n: r.skipped.length, list: r.skipped.slice(0, 15).join(", ") }))}</p>` : "";
    if (r.mine == null) return head + `<p class="muted pad">${e(T("Chưa có mã nào đủ dữ liệu để so sánh (cần ngày mua)."))}</p>` + skipped;
    return head + `<div class="stats">${stat(T("Danh mục của bạn"), signed(r.mine))}${stat(T("Nếu mua VNINDEX"), signed(r.index))}${stat(T("Chênh lệch"), signed(r.diff))}${stat(T("Tổng tiền đã mua"), `<b>${e(Portfolio.fmtVnd(r.paid))}</b>`)}</div>`
      + `<p class="muted pad">${e(T("Giả định mỗi lần mua / bán, cùng số tiền đó được mua / bán VNINDEX theo giá đóng cửa ngày ấy (dữ liệu tới {d}). VNINDEX không gồm cổ tức; chưa trừ phí bán của phần đang giữ.", { d: TradeInput.dmy(r.asOf) }))}</p>` + skipped;
  }

  function html() {
    const entries = LedgerStore.all(), rep = LedgerStore.replay();
    if (!entries.length) return `<p class="muted pad">${e(T("Sổ chưa có lệnh nào. Ghi lệnh ở mục Sổ lệnh để xem hiệu suất."))}</p>`;
    const r = PerfMath.results(entries, rep), open = Portfolio.summary(PortfolioDlg.quotes), noPrice = open.items.filter(x => !x.hasQuote).map(x => x.sym);
    const na = "<b>–</b>", month = m => `${m.slice(5)}/${m.slice(0, 4)}`;
    return `<div class="stats">${stat(T("Lãi / Lỗ đã chốt"), signed(r.realized), T("Tiền bán sau phí và thuế trừ giá vốn bình quân (gồm phí mua)"))}${stat(T("Lãi / Lỗ tạm tính"), signed(open.totalPnl))}`
      + `${stat(T("Cổ tức tiền đã nhận"), signed(r.dividends), T("Sau thuế 5%; không trừ vào giá vốn"))}${stat(T("Tổng lãi / lỗ"), signed(r.realized + r.dividends + open.totalPnl))}`
      + `${stat(T("Tỷ lệ lệnh bán có lãi"), r.winRate == null ? na : `<b>${Fmt.en(r.winRate, 0)}% (${r.wins}/${r.sells})</b>`)}${stat(T("Phí + thuế đã trả"), `<b>${e(Portfolio.fmtVnd(r.fees + r.taxes))}</b>`)}`
      + `${stat(T("Lãi TB mỗi lệnh có lãi"), r.avgWin == null ? na : signed(r.avgWin))}${stat(T("Lỗ TB mỗi lệnh lỗ"), r.avgLoss == null ? na : signed(r.avgLoss))}</div>`
      + (noPrice.length ? `<p class="warn pad">${e(T("Chưa có giá của {list} nên các mã này đang tạm tính theo giá vốn.", { list: noPrice.join(", ") }))}</p>` : "")
      + indexHtml(entries, rep)
      + (r.syms.length ? `<div class="dsec"><b>${e(T("Theo mã"))}</b></div>` + table(["Mã", "Đã chốt", "Cổ tức", "Lệnh bán", "Có lãi", "Còn giữ"], r.syms.map(s => `<tr data-sym="${e(s.sym)}"><td><b>${e(s.sym)}</b></td><td>${signed(s.realized)}</td><td>${s.dividends ? signed(s.dividends) : "–"}</td><td>${s.sells}</td><td>${s.wins}</td><td>${Fmt.en(s.qty)}</td></tr>`)) : "")
      + (r.months.length ? `<div class="dsec"><b>${e(T("Theo tháng"))}</b></div>` + table(["Tháng", "Đã chốt", "Cổ tức", "Lệnh bán"], r.months.map(m => `<tr><td>${month(m.month)}</td><td>${signed(m.realized)}</td><td>${m.dividends ? signed(m.dividends) : "–"}</td><td>${m.sells}</td></tr>`)) : "");
  }

  return { load, html };
})();
