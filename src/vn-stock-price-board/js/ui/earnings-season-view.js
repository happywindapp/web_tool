// "Mùa BCTC" tab: who has reported the quarter, net profit vs a year earlier, by ticker and by ICB sector.
const EarnView = (() => {
  const PAGE = 100, TTL = 30 * 60e3, RETRY = 60e3, MINS = [0, 10, 50, 100, 500], FLOORS = ["HOSE", "HNX", "UPCOM"], SCOPES = [["all", "Mọi mã"], ["watch", "★ Danh mục"], ["held", "Đang nắm"]];
  const STATE = { toProfit: ["Lỗ → lãi", "up"], toLoss: ["Lãi → lỗ", "down"], lessLoss: ["Giảm lỗ", "up"], moreLoss: ["Tăng lỗ", "down"] };
  const COLS = [["sym", "Mã"], ["sector", "Ngành"], ["updated", "Ngày cập nhật"], ["profit", "LNST (tỷ)"], ["before", "Cùng kỳ (tỷ)"], ["growth", "Tăng trưởng"], ["", "% hôm nay"], ["pe", "P/E"]];
  const e = s => Dom.esc(s ?? ""), dmy = TradeInput.dmy, bn = v => v === null ? "–" : Fmt.en(v / 1e9, Math.abs(v) >= 1e11 ? 0 : 1), tone = v => v > 0 ? "up" : v < 0 ? "down" : "";
  const listeners = [], cache = new Map();
  let opt = clean(Prefs.get("earn", null)), quarter = "", shown = PAGE, sectorsOpen = false;

  function clean(o) {
    const key = COLS.some(c => c[0] && c[0] === o?.key) ? o.key : "updated";
    return { ex: FLOORS.includes(o?.ex) ? o.ex : "", sector: /^\d{4}$/.test(o?.sector || "") ? o.sector : "", min: MINS.includes(o?.min) ? o.min : 0, scope: SCOPES.some(s => s[0] === o?.scope) ? o.scope : "all", recent: o?.recent === true, key, dir: o?.dir === 1 ? 1 : -1 };
  }

  const list = () => Earnings.quarters(QuoteModel.vnIso());
  function load() {
    const all = list(), q = quarter = all.includes(quarter) ? quarter : Earnings.current(QuoteModel.vnIso(), all);
    const s = cache.get(q) || cache.set(q, { data: null, at: 0, failed: 0, busy: false }).get(q);
    if (s.busy || Date.now() - (s.failed || s.at) < (s.failed ? RETRY : TTL)) return s;
    s.busy = true;
    Finfo.quarterProfit(q, Earnings.yearBefore(q)).then(r => { if (!r.length) throw new Error("empty reply"); s.data = Earnings.build(r, q); s.at = Date.now(); s.failed = 0; }).catch(err => { console.warn("EarnView.load - get quarter profits fail", q, err); s.failed = Date.now(); setTimeout(() => { if (q === quarter) listeners.forEach(f => f()); }, RETRY + 100); })
      .finally(() => { s.busy = false; if (q === quarter) listeners.forEach(f => f()); });
    return s;
  }

  // A saved sector only filters once the sector list is loaded and still has it.
  const sector = () => Market.sectorOrder(I18n.lang).has(opt.sector) ? opt.sector : "";
  const sectorOf = Market.sectorOf, sectorName = c => c ? Market.sectorName(c, I18n.lang) : "";
  const floor = () => Universe.ready() && Universe.floors().includes(opt.ex) ? opt.ex : "";
  const listed = sym => !Universe.ready() || Universe.has(sym), peOf = sym => { const v = Market.ratios()?.get(sym)?.pe; return v > 0 ? v : null; };
  // Everything but the sector filter → the sector table keeps showing all sectors.
  function base() {
    const data = cache.get(quarter)?.data;
    if (!data) return [];
    const ex = floor(), syms = opt.scope === "all" ? null : new Set(opt.scope === "held" ? Portfolio.symbols() : Watch.all()), since = opt.recent ? new Date(Date.parse(QuoteModel.vnIso()) - 7 * 864e5).toISOString().slice(0, 10) : "";
    return data.rows.filter(r => listed(r.sym) && (!syms || syms.has(r.sym)) && (!ex || Universe.exchange(r.sym) === ex) && (!opt.min || r.profit >= opt.min * 1e9) && (!since || r.updated >= since));
  }
  function rows() {
    const sec = sector(), order = Market.sectorOrder(I18n.lang), val = { sector: r => order.get(sectorOf(r.sym)), updated: r => r.updated || null, pe: r => peOf(r.sym) }[opt.key] || (r => r[opt.key]);
    return Earnings.sort(base().filter(r => !sec || sectorOf(r.sym) === sec), val, opt.dir);
  }

  const change = x => x.state ? `<span class="${STATE[x.state][1]}">${e(T(STATE[x.state][0]))}</span>` : x.growth === null ? "–" : `<span class="${tone(x.growth)}">${Fmt.signed(x.growth, 1)}%</span>`;

  function sectorTable(all) {
    const list = Earnings.sectors(all, sectorOf), cur = sector();
    if (!list.length) return "";
    const head = ["Ngành", "Số mã", "LNST (tỷ)", "Tăng trưởng", "Mã tăng"].map(h => `<th>${e(T(h))}</th>`).join("");
    return `<details class="er-sectors" data-er-box${sectorsOpen ? " open" : ""}><summary>${e(T("Theo ngành ({n})", { n: list.length }))}</summary><table class="dtable num"><thead><tr>${head}</tr></thead><tbody>`
      + list.map(s => `<tr><td><button data-er="sector" data-v="${e(s.code)}" aria-pressed="${s.code === cur}" class="${s.code === cur ? "on" : ""}">${e(sectorName(s.code))}</button></td><td>${s.n}</td><td>${bn(s.profit)}</td><td>${change(s)}</td><td>${s.better === null ? "–" : Fmt.en(s.better, 0) + "%"}</td></tr>`).join("") + "</tbody></table></details>";
  }

  function row(r, q) {
    const pe = peOf(r.sym), sec = sectorName(sectorOf(r.sym));
    return `<tr data-sym="${e(r.sym)}" data-dtab-go="finance"><td><b>${e(r.sym)}</b> <span class="muted">${e(Universe.exchange(r.sym))}</span></td><td class="er-sec" title="${e(sec)}">${e(sec) || "–"}</td><td>${dmy(r.updated) || "–"}</td><td class="${r.profit < 0 ? "down" : ""}"><b>${bn(r.profit)}</b></td><td class="${r.before < 0 ? "down" : ""}">${bn(r.before)}</td>`
      + `<td>${change(r)}</td><td>${q?.last ? `<span class="${QuoteModel.tone(q.last, q)}">${Fmt.pct(q, q.pct)}</span>` : "–"}</td><td>${pe === null ? "–" : Fmt.en(pe, 1)}</td></tr>`;
  }

  function html(quotes) {
    const s = load(), all = base(), found = rows(), sum = Earnings.summary(found), qm = new Map(quotes.map(q => [q.sym, q]));
    if (Market.sectorsFailed()) Market.sectorsLoad().then(() => listeners.forEach(f => f()), () => { /* tried again on the next redraw */ });
    const select = (k, name, items, cur) => `<select data-er="${k}" aria-label="${e(name)}">${items.map(([v, l]) => `<option value="${e(v)}"${v === cur ? " selected" : ""}>${e(l)}</option>`).join("")}</select>`;
    const secs = [...Market.sectorOrder(I18n.lang).keys()].map(c => [c, sectorName(c)]);
    const bar = `<div class="dsec er-bar">${select("quarter", T("Quý báo cáo"), list().map(q => [q, Earnings.label(q)]), quarter)}${select("scope", T("Phạm vi mã"), SCOPES.map(([k, l]) => [k, T(l)]), opt.scope)}${select("ex", T("Sàn giao dịch"), [["", T("Mọi sàn")], ...Universe.floors().map(f => [f, f])], floor())}`
      + `${select("sector", T("Ngành"), [["", T("Mọi ngành")], ...secs], sector())}${select("min", T("LNST từ"), MINS.map(m => [m, m ? T("LNST ≥ {n} tỷ", { n: m }) : T("Mọi mức LNST")]), opt.min)}<label class="chk"><input type="checkbox" data-er="recent"${opt.recent ? " checked" : ""}>${e(T("Cập nhật trong 7 ngày"))}</label><button data-er="csv"${found.length ? "" : " disabled"}>⬇ CSV</button></div>`;
    const fail = s.failed ? `<p class="bad pad">${e(T("Không tải được kết quả kinh doanh quý từ VNDirect. Tool sẽ tự thử lại."))}</p>` : "";
    if (!s.data) return `<div class="market">${bar}${fail || `<p class="mk-progress">${e(T("Đang tải kết quả kinh doanh quý…"))}</p>`}</div>`;
    const done = s.data.rows.filter(r => listed(r.sym)).length, expect = s.data.beforeSyms.filter(listed).length;
    const text = [T("{q}: {n} mã đã có số liệu", { q: Earnings.label(quarter), n: Fmt.en(done) }), T("cùng quý năm trước có {n} mã", { n: Fmt.en(expect) })].join(" · ");
    const head = COLS.map(([k, l]) => k ? `<th aria-sort="${k !== opt.key ? "none" : opt.dir > 0 ? "ascending" : "descending"}"><button data-er="sort" data-v="${k}">${e(T(l))}${k === opt.key ? (opt.dir > 0 ? " ▲" : " ▼") : ""}</button></th>` : `<th>${e(T(l))}</th>`).join("");
    const total = `<div class="dsec"><b>${e(T("{n} mã khớp", { n: Fmt.en(found.length) }))}</b> <span>${e(T("LNST {v} tỷ", { v: bn(sum.profit) }))} ${change(sum)}</span>${sum.better === null ? "" : ` <span class="muted">${e(T("{p}% số mã tốt hơn cùng kỳ", { p: Fmt.en(sum.better, 0) }))}</span>`}</div>`;
    return `<div class="market">${bar}${fail}${MarketView.partialNote()}${Market.sectorsFailed() ? `<p class="bad pad">${e(T("Không tải được phân ngành ICB từ VNDirect. Tool sẽ tự thử lại."))}</p>` : ""}<p class="muted pad">${e(text)}</p>${sectorTable(all)}${total}`
      + (found.length ? `<div class="fscroll"><table class="dtable num er-table"><thead><tr>${head}</tr></thead><tbody>${found.slice(0, shown).map(r => row(r, qm.get(r.sym))).join("")}</tbody></table></div>` : `<p class="muted pad">${e(T("Không có mã nào khớp bộ lọc."))}</p>`)
      + (found.length > shown ? `<div class="cbar"><button data-er="more">${e(T("Xem thêm ({n})", { n: found.length - shown }))}</button></div>` : "")
      + `<p class="muted pad">${e(T("LNST = lợi nhuận sau thuế của công ty mẹ trong quý, so với cùng quý năm trước. Tổng và tăng trưởng của nhóm chỉ so các mã có đủ hai kỳ. Ngày cập nhật là ngày VNDirect nhập số liệu, có thể sau ngày công bố. Bấm mã để xem báo cáo tài chính."))}</p></div>`;
  }

  function csv() {
    const pct = v => v === null ? "" : Math.round(v * 10) / 10, val = v => v === null ? "" : Math.round(v / 1e6) / 1e3;
    const head = [T("Mã"), T("Sàn giao dịch"), T("Ngành"), T("Ngày cập nhật"), T("LNST (tỷ)"), T("Cùng kỳ (tỷ)"), T("Tăng trưởng") + " (%)", T("Ghi chú"), "P/E"];
    Dom.download(CalRows.csv(head, rows().map(r => [r.sym, Universe.exchange(r.sym), sectorName(sectorOf(r.sym)), dmy(r.updated), val(r.profit), val(r.before), pct(r.growth), r.state ? T(STATE[r.state][0]) : "", pct(peOf(r.sym))])), `${T("ket-qua-quy")}-${Earnings.label(quarter).replace("/", "-")}.csv`, "text/csv;charset=utf-8");
  }

  function act(el) {
    const k = el.dataset.er, v = el.dataset.v ?? el.value;
    if (!k) return;
    if (k === "csv") { csv(); return; }
    shown = k === "more" ? shown + PAGE : PAGE;
    if (k === "quarter") quarter = v;
    else if (k === "recent") opt.recent = el.checked;
    else if (k === "sort") opt = { ...opt, key: v, dir: opt.key === v ? -opt.dir : v === "sym" || v === "sector" || v === "pe" ? 1 : -1 };
    else if (k !== "more") opt = clean({ ...opt, [k]: k === "min" ? +v : k === "sector" && v === sector() ? "" : v });
    Prefs.set("earn", opt);
    listeners.forEach(f => f());
  }

  // Tickers on screen → only these are polled for today's price change.
  return { html, act, symbols: () => rows().slice(0, shown).map(r => r.sym), setOpen: v => { sectorsOpen = v; }, onChange: f => listeners.push(f) };
})();
