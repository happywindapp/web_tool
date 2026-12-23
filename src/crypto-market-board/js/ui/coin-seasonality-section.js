// Monthly & Quarterly Returns Heatmap (Seasonality) inside the coin detail "Tổng quan" tab, lazy-loaded on click.
const SeasonView = (() => {
  const MONTHS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];
  const cache = new Map();
  let curSym = "", openSym = "", seq = 0, wired = false;
  const e = s => Dom.esc(s ?? "");

  function cell(v) {
    if (v == null) return `<td class="muted">–</td>`;
    const p = Math.min(100, Math.round(Math.abs(v) * 2.5));
    return `<td style="background:color-mix(in srgb, var(${v >= 0 ? "--cr-pos" : "--cr-neg"}) ${p}%, var(--panel))" class="${Fmt.tone(v)}">${e(Fmt.pct(v, 1))}</td>`;
  }

  function tableHtml(res) {
    const head = `<tr><th>${e(T("Năm"))}</th>${MONTHS.map(m => `<th>${e(T(m))}</th>`).join("")}<th>Q1</th><th>Q2</th><th>Q3</th><th>Q4</th><th>${e(T("Cả năm"))}</th></tr>`;
    const body = res.years.map(y => `<tr><td><b>${y}</b></td>`
      + Array.from({ length: 12 }, (_, m) => cell(res.cells.get(`${y}-${m}`))).join("")
      + [1, 2, 3, 4].map(q => cell(res.quarters.get(`${y}-Q${q}`))).join("")
      + cell(res.yearTotal.get(y)) + `</tr>`).join("");
    const avg = `<tr class="ss-sum"><td>${e(T("Trung bình"))}</td>${res.monthAvg.map(cell).join("")}<td colspan="5"></td></tr>`;
    const med = `<tr class="ss-sum"><td>${e(T("Trung vị"))}</td>${res.monthMed.map(cell).join("")}<td colspan="5"></td></tr>`;
    return `<div class="wl-scroll"><table class="dtable ss-tbl"><thead>${head}</thead><tbody>${body}${avg}${med}</tbody></table></div>`
      + `<p class="sc-note">${e(T("Tính theo nến ngày Binance (UTC, tối đa ~8 năm). Quá khứ không bảo đảm tương lai."))}</p>`;
  }

  async function load(sym) {
    const box = $("dSeasonBody"); if (!box) return;
    const pair = Coins.pair(sym);
    if (!pair) { box.innerHTML = `<p class="muted">${e(T("{s} không có cặp USDT trên Binance.", { s: sym }))}</p>`; return; }
    const hit = cache.get(pair);
    if (hit && Date.now() - hit.at < 15 * 60e3) { box.innerHTML = tableHtml(hit.res); return; }
    const my = ++seq;
    box.innerHTML = `<p class="muted">${e(T("Đang tải lịch sử nến ngày…"))}</p>`;
    try {
      const bars = await Spot.klines(pair, "1d", 3000);
      if (my !== seq || curSym !== sym) return;
      const res = SeasonRrg.monthlyReturns(bars);
      if (!res) { box.innerHTML = `<p class="muted">${e(T("Không đủ dữ liệu lịch sử."))}</p>`; return; }
      cache.set(pair, { at: Date.now(), res });
      const b = $("dSeasonBody"); if (b) b.innerHTML = tableHtml(res);
    } catch (err) {
      if (my === seq) { console.warn("SeasonView.load - fail", pair, err.message); const b = $("dSeasonBody"); if (b) b.innerHTML = `<div class="errbox">${e(T("Không tải được dữ liệu từ Binance."))}</div>`; }
    }
  }

  function wire() {
    if (wired) return; wired = true;
    $("detail").addEventListener("click", ev => {
      if (!ev.target.closest("#dSeasonBtn")) return;
      openSym = openSym === curSym ? "" : curSym;
      render(curSym);
    });
  }

  function html(sym) {
    curSym = sym;
    const pair = Coins.pair(sym);
    if (!pair) return "";
    const isOpen = openSym === sym;
    return `<div class="dsec"><b>📅 ${e(T("Lợi suất theo tháng / quý"))}</b><button id="dSeasonBtn">${e(isOpen ? T("Thu gọn") : T("Xem bảng mùa vụ"))}</button></div><div id="dSeasonBody">${isOpen ? "" : ""}</div>`;
  }

  function render(sym) {
    wire();
    const wrap = $("dSeason");
    if (!wrap) return;
    wrap.innerHTML = html(sym);
    if (openSym === sym) load(sym);
  }

  return { render };
})();
