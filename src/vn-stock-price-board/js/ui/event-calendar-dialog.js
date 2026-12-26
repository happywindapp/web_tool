// 📅 event calendar: watchlist / holdings / whole market from one VNDirect request, with yield, last day to buy, sorting and CSV.
const CalDlg = (() => {
  const SCOPES = [["watch", "★ Danh mục"], ["held", "Đang nắm"], ["all", "Toàn thị trường"]], DAYS = [7, 30, 90], BACK = 3, AHEAD = 90, PAGE = 200;
  const GROUP = { cash: "Cổ tức tiền", stock: "Cổ tức CP / thưởng", issue: "Phát hành", meeting: "Họp / lấy ý kiến cổ đông", status: "Cảnh báo, chuyển sàn", listed: "Niêm yết bổ sung" };
  const COLS = [["date", "GDKHQ / hiệu lực"], ["sym", "Mã"], ["name", "Sự kiện"], ["yield", "Tỷ suất"], ["buyBy", "Mua chậm nhất"], ["exec", "Thực hiện"]];
  // Status notices matter for your own tickers; market-wide they are hundreds of routine rows.
  const OFF = { mine: ["listed"], all: ["status", "listed"] };
  const e = s => Dom.esc(s ?? ""), dmy = TradeInput.dmy, dlg = () => $("toolDlg"), isOpen = () => dlg().open && dlg().dataset.kind === "calendar";
  const day = n => new Date(Date.parse(QuoteModel.vnIso()) + n * 864e5).toISOString().slice(0, 10);
  let opt = clean(Prefs.get("cal", null)), rows = null, cut = false, state = "idle", sort = { key: "date", dir: 1 }, shown = PAGE, seq = 0;

  function clean(o) {
    const off = k => Array.isArray(o?.off?.[k]) ? CalRows.GROUPS.filter(g => o.off[k].includes(g)) : OFF[k];
    return { scope: SCOPES.some(s => s[0] === o?.scope) ? o.scope : "watch", days: DAYS.includes(o?.days) ? o.days : 90, off: { mine: off("mine"), all: off("all") } };
  }
  const side = () => opt.scope === "all" ? "all" : "mine";
  const price = PortfolioDlg.priceOf;
  const picked = (off = opt.off[side()]) => CalRows.filter(rows || [], { syms: opt.scope === "all" ? null : new Set(opt.scope === "held" ? Portfolio.symbols() : Watch.all()), off, from: day(-BACK), to: day(opt.days) });
  const list = () => CalRows.sort(picked(), sort.key, sort.dir, price);

  // Shares entitled: for a past ex-date the ledger knows how many were held the day before it.
  function estimate(r) {
    if (!r.dividend) return "";
    const qty = r.date <= QuoteModel.vnIso() ? CorpAction.base(LedgerStore.all(), r) : Portfolio.get(r.sym)?.qty, d = PortfolioMath.dividendCash(qty, r);
    return d ? T("Ước tính nhận ~{v} (sau thuế 5%, trên {q} CP)", { v: Portfolio.fmtVnd(d.netVnd), q: Fmt.en(qty) }) : "";
  }

  function rowHtml(r) {
    const y = CalRows.yieldPct(r, price(r.sym)), est = estimate(r), today = QuoteModel.vnIso();
    return `<tr data-sym="${e(r.sym)}"><td>${dmy(r.date)}</td><td><b>${e(r.sym)}</b></td><td class="cal-ev">${e(r.name)}${r.note ? `<div class="muted">${e(r.note)}</div>` : ""}${r.due ? `<div class="muted">${e(T("Hạn nộp tiền {d}.", { d: dmy(r.due) }))}</div>` : ""}${est ? `<div class="up">${e(est)}</div>` : ""}</td>`
      + `<td>${y == null ? "–" : Fmt.en(y, 2) + "%"}</td><td class="${r.buyBy && r.buyBy < today ? "muted" : ""}">${dmy(r.buyBy) || "–"}</td><td>${dmy(r.exec) || "–"}</td></tr>`;
  }

  function body() {
    if (state === "error") return `<p class="bad pad">${e(T("Không tải được lịch sự kiện từ VNDirect."))} <button data-cal="retry">${e(T("Thử lại"))}</button></p>`;
    if (!rows) return `<p class="muted pad">${e(T("Đang tải lịch sự kiện…"))}</p>`;
    const l = list(), n = {};
    for (const r of picked([])) n[r.group] = (n[r.group] || 0) + 1;
    const chips = CalRows.GROUPS.map(g => `<label class="chk"><input type="checkbox" data-cal="group" data-v="${g}"${opt.off[side()].includes(g) ? "" : " checked"}>${e(T(GROUP[g]))} (${n[g] || 0})</label>`).join("");
    const th = COLS.map(([k, h]) => `<th aria-sort="${k !== sort.key ? "none" : sort.dir > 0 ? "ascending" : "descending"}"><button data-cal="sort" data-v="${k}">${e(T(h))}${k === sort.key ? (sort.dir > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("");
    const none = opt.scope === "held" && !Portfolio.count() ? T("Chưa có vị thế nào trong 💼.") : T("Không có sự kiện nào khớp bộ lọc.");
    return `<div class="cbar cal-chips">${chips}</div>` + (cut ? `<p class="warn pad">⚠ ${e(T("VNDirect trả thiếu dữ liệu nên lịch có thể chưa đủ."))}</p>` : "")
      + (l.length ? `<div class="fscroll"><table class="dtable cal-table"><thead><tr>${th}</tr></thead><tbody>${l.slice(0, shown).map(rowHtml).join("")}</tbody></table></div>` : `<p class="muted pad">${e(none)}</p>`)
      + (l.length > shown ? `<div class="cbar"><button data-cal="more">${e(T("Xem thêm ({n})", { n: l.length - shown }))}</button></div>` : "");
  }

  function render() {
    const a = dlg().contains(document.activeElement) ? document.activeElement.dataset : null, top = dlg().scrollTop, left = dlg().querySelector(".fscroll")?.scrollLeft || 0;
    const seg = (k, items, cur) => `<span class="seg">${items.map(([v, l]) => `<button data-cal="${k}" data-v="${v}" class="${v === cur ? "on" : ""}" aria-pressed="${v === cur}">${e(l)}</button>`).join("")}</span>`;
    dlg().innerHTML = `<div class="dlg-head"><b>📅 ${e(T("Lịch sự kiện"))}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`
      + `<div class="cbar">${seg("scope", SCOPES.map(([k, l]) => [k, T(l)]), opt.scope)}${seg("days", DAYS.map(n => [n, T("{n} ngày tới", { n })]), opt.days)}<button data-cal="csv"${rows ? "" : " disabled"}>⬇ CSV</button></div>${body()}`
      + `<p class="muted pad">${e(T("Gồm cả {n} ngày vừa qua. Tỷ suất = cổ tức tiền mỗi CP / giá hiện tại (trước thuế). Mua chậm nhất = phiên liền trước ngày GDKHQ.", { n: BACK }))}</p>`;
    dlg().scrollTop = top;
    const box = dlg().querySelector(".fscroll");
    if (box) box.scrollLeft = left;
    if (a) (a.cal && dlg().querySelector(`[data-cal="${a.cal}"]${a.v ? `[data-v="${a.v}"]` : ""}`) || dlg().querySelector("[data-x=close]")).focus({ preventScroll: true });
  }

  // Tickers outside the board tab are fetched on every open: their remembered price may be hours old.
  async function loadPrices(my) {
    const need = [...new Set(rows.filter(r => r.dividend && !Board.state().quotes.has(r.sym)).map(r => r.sym))];
    if (!need.length) return;
    try { await PortfolioDlg.fetchQuotes(need); } catch (err) { console.warn("CalDlg.loadPrices - get quotes fail", err); return; }
    if (my === seq && isOpen()) render();
  }

  async function load() {
    const my = ++seq, from = day(-BACK), to = day(AHEAD), en = I18n.lang === "en";
    state = "loading"; rows = null; render();
    try {
      const [vi, tr] = await Promise.all([Finfo.eventsBetween(from, to, "VN"), en ? Finfo.eventsBetween(from, to, "EN_GB").catch(err => { console.warn("CalDlg.load - get English events fail", err); return { data: [] }; }) : { data: [] }]);
      if (my !== seq) return;
      rows = CalRows.build(vi.data, tr.data); cut = vi.total > vi.data.length; state = "ok";
    } catch (err) {
      if (my !== seq) return;
      console.warn("CalDlg.load - get events fail", err); state = "error";
    }
    if (!isOpen()) return;
    render();
    if (rows) loadPrices(my);
  }

  function open() {
    dlg().dataset.kind = "calendar"; shown = PAGE;
    load();
    if (!dlg().open) dlg().showModal();
    dlg().scrollTop = 0;
  }

  function exportCsv() {
    const l = list();
    if (!l.length) { Controls.say("warn", "Không có sự kiện nào khớp bộ lọc."); return; }
    const head = [...COLS.slice(0, 3).map(c => T(c[1])), T("Nội dung"), T("Tỷ suất") + " (%)", T("Mua chậm nhất"), T("Thực hiện")];
    Dom.download(CalRows.csv(head, l.map(r => { const y = CalRows.yieldPct(r, price(r.sym)); return [dmy(r.date), r.sym, r.name, r.note, y == null ? "" : Math.round(y * 100) / 100, dmy(r.buyBy), dmy(r.exec)]; })), `${T("lich-su-kien")}-${QuoteModel.vnDate()}.csv`, "text/csv;charset=utf-8");
  }

  function act(b) {
    const a = b.dataset.cal, v = b.dataset.v;
    if (a === "retry") { load(); return; }
    if (a === "csv") { exportCsv(); return; }
    if (a === "more") shown += PAGE; else shown = PAGE;
    if (a === "sort") sort = { key: v, dir: sort.key === v ? -sort.dir : v === "yield" ? -1 : 1 };
    if (a === "scope") opt.scope = v;
    if (a === "days") opt.days = +v;
    if (a === "group") { const s = side(), off = opt.off[s]; opt.off[s] = off.includes(v) ? off.filter(g => g !== v) : [...off, v]; }
    Prefs.set("cal", opt);
    render();
  }

  function init() {
    $("calBtn").onclick = open;
    dlg().addEventListener("click", ev => {
      if (dlg().dataset.kind !== "calendar") return;
      const b = ev.target.closest("button[data-cal]"), tr = ev.target.closest("tr[data-sym]");
      if (b) act(b); else if (tr) { dlg().close(); Board.selectAny(tr.dataset.sym); }
    });
    dlg().addEventListener("change", ev => { if (dlg().dataset.kind === "calendar" && ev.target.dataset.cal === "group") act(ev.target); });
    I18n.onChange(() => { if (isOpen()) load(); });
  }
  return { init, open };
})();
