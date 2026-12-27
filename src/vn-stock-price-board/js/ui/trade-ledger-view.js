// "Sổ lệnh" tab of the 💼 dialog: add / edit / delete trades with undo, filters, CSV export; hands over to LedgerImport for CSV import.
const LedgerView = (() => {
  const TYPES = [["BUY", "Mua"], ["SELL", "Bán"], ["DIV_CASH", "Cổ tức tiền / coupon"], ["DIV_STOCK", "Cổ tức / thưởng CP"], ["RIGHTS", "Quyền mua"], ["OPEN", "Số dư đầu"]];
  const PAGE = 200, UNDO_MAX = 20;
  let draft = null, filter = { sym: "", type: "", range: "" }, shown = PAGE, undo = [], importing = false;
  const e = s => Dom.esc(s ?? "");
  const dlg = () => $("toolDlg");
  const label = t => T(TYPES.find(x => x[0] === t)[1]);
  const feePct = () => { const v = Prefs.get("tradeFee", 0.15); return Number.isFinite(v) && v >= 0 && v <= 5 ? v : 0.15; };
  const blank = (x = {}) => ({ id: "", type: "BUY", sym: "", date: TradeInput.dmy(QuoteModel.vnIso()), qty: "", price: "", fee: "", tax: "", ...x });
  const get = () => draft ||= blank();
  const draftFrom = x => { draft = blank(x); importing = false; };
  const focusOn = sym => { filter = { sym, type: "", range: "" }; shown = PAGE; draft = blank({ sym }); importing = false; };

  const bonusOf = (sym, date, id) => Ledger.bonusLeft(LedgerStore.all(), sym, date, id);
  // Another ticker or type is no longer the row of that event.
  function origin(d, old, sym) {
    const from = old || d.link;
    if (!from || (from.sym === sym && from.type === d.type)) return from;
    const { eventId, eventSig, wait, ...rest } = from;
    return old ? rest : {};
  }

  function built() {
    const d = get(), old = d.id ? LedgerStore.all().find(x => x.id === d.id) : null, date = TradeInput.date(d.date);
    if (d.date.trim() && !date) return { err: "Ngày không hợp lệ (dd/mm/yyyy)" };
    // Cash dividends are typed in đồng per share, everything else in thousand đồng.
    const price = parseFloat(d.price) / (d.type === "DIV_CASH" ? 1000 : 1);
    return TradeInput.build({ ...origin(d, old, String(d.sym).trim().toUpperCase()), sym: d.sym, date, type: d.type, qty: +d.qty, price, fee: d.fee, tax: d.tax }, { today: QuoteModel.vnIso(), feePct: feePct(), bonus: d.type === "SELL" ? bonusOf(String(d.sym).trim().toUpperCase(), date, d.id) : 0 });
  }

  function previewText() {
    const d = get();
    if (!d.qty || (!d.price && d.type !== "DIV_STOCK")) return "";
    const r = built();
    if (r.err) return T(r.err);
    const x = r.entry, gross = x.qty * x.price * 1000, out = x.type === "SELL" || x.type === "DIV_CASH" ? gross - x.fee - x.tax : gross + x.fee;
    if (x.type === "DIV_STOCK") return "";
    const own = x.type === "SELL" && !String(d.tax).trim() ? Math.min(x.qty, bonusOf(x.sym, x.date, d.id)) : 0;
    return T(x.type === "SELL" || x.type === "DIV_CASH" ? "Giá trị {g} đ · phí {f} đ · thuế {t} đ · thực nhận {n} đ" : "Giá trị {g} đ · phí {f} đ · thuế {t} đ · tổng tiền {n} đ",
      { g: Fmt.en(gross), f: Fmt.en(x.fee), t: Fmt.en(x.tax), n: Fmt.en(out) })
      + (own ? " " + T("(thuế gồm {b} đ = 5% mệnh giá của {q} CP cổ tức / thưởng được tính bán trước)", { b: Fmt.en(TradeInput.bonusTax(x.qty, x.price, own)), q: Fmt.en(own) }) : "");
  }

  function formHtml() {
    const d = get(), trade = d.type === "BUY" || d.type === "SELL", stock = d.type === "DIV_STOCK";
    const tax = d.type === "SELL" ? TradeInput.SELL_TAX : d.type === "DIV_CASH" ? TradeInput.DIV_TAX : 0, pct = v => Fmt.en(v, v % 1 ? 2 : 0) + "%";
    const field = (k, l, attr, hint = "") => `<label><span>${e(l)}</span><input data-f="${k}" value="${e(d[k])}" autocomplete="off" ${attr}${hint ? ` placeholder="${e(hint)}"` : ""}></label>`;
    return `<div class="lg-form${d.id ? " edit" : ""}">`
      + `<label><span>${e(T("Loại"))}</span><select data-f="type">${TYPES.map(([k]) => `<option value="${k}"${k === d.type ? " selected" : ""}>${e(label(k))}</option>`).join("")}</select></label>`
      + field("sym", T("Mã"), `type="text" spellcheck="false" autocapitalize="characters"`)
      + `<label><span>${e(T("Ngày GD"))}</span><span class="lg-date"><input data-f="date" type="text" inputmode="numeric" autocomplete="off" placeholder="dd/mm/yyyy" value="${e(d.date)}">`
      + `<span class="lg-pick" title="${e(T("Chọn ngày trên lịch"))}"><span aria-hidden="true">📅</span><input type="date" data-pick="1" aria-label="${e(T("Chọn ngày trên lịch"))}" max="${QuoteModel.vnIso()}" value="${TradeInput.date(d.date)}"></span></span></label>`
      + field("qty", T("Số lượng"), `type="number" min="1" step="1" inputmode="numeric"`)
      + field("price", d.type === "DIV_CASH" ? T("Tiền mỗi CP / TP (đồng)") : T("Giá (nghìn đ)"), `type="number" min="0" step="any" inputmode="decimal"${stock ? " disabled" : ""}`)
      + field("fee", T("Phí"), `type="text" title="${e(T("Gõ % (vd 0,15%) hoặc số tiền đồng; để trống = mặc định"))}"`, trade ? pct(feePct()) : "0")
      + field("tax", T("Thuế"), `type="text" title="${e(T("Gõ % (vd 0,15%) hoặc số tiền đồng; để trống = mặc định"))}"`, tax ? pct(tax) : "0")
      + `<div class="lg-go"><button class="main" data-lg="save">${e(d.id ? T("Lưu thay đổi") : T("Ghi lệnh"))}</button>${d.id || d.link ? `<button data-lg="cancel">${e(T("Huỷ"))}</button>` : ""}</div>`
      + `<p id="lgSum" class="muted">${e(previewText())}</p></div>`;
  }

  function visible(all) {
    const today = QuoteModel.vnIso(), from = /^\d+$/.test(filter.range) && filter.range.length < 4 ? new Date(Date.parse(today) - filter.range * 864e5).toISOString().slice(0, 10) : "";
    const q = filter.sym.trim().toUpperCase();
    return all.filter(x => (!q || x.sym.startsWith(q)) && (!filter.type || x.type === filter.type) && (!filter.range || (from ? x.date >= from : x.date.startsWith(filter.range))));
  }

  function rowsHtml() {
    const all = LedgerStore.all(), rep = LedgerStore.replay(), after = new Map(), order = new Map(all.map((x, i) => [x.id, i]));
    for (const s of Object.values(rep)) for (const r of s.rows) after.set(r.id, r);
    const list = visible(all).sort((a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : order.get(b.id) - order.get(a.id));
    if (!list.length) return `<p class="muted pad">${e(all.length ? T("Không có lệnh nào khớp bộ lọc.") : T("Sổ chưa có lệnh nào. Ghi lệnh ở trên hoặc nhập từ file CSV."))}</p>`;
    const row = x => {
      const r = after.get(x.id), gross = x.qty * x.price * 1000, pnl = r && (x.type === "SELL" || x.type === "DIV_CASH") ? r.pnl : null;
      return `<tr class="${x.id === get().id ? "on" : ""}"><td>${e(TradeInput.dmy(x.date) || "–")}</td><td><b>${e(x.sym)}</b></td><td class="lg-${x.type === "SELL" ? "s" : x.type === "BUY" ? "b" : "o"}">${e(label(x.type))}</td>`
        + `<td>${Fmt.en(x.qty)}</td><td>${x.type === "DIV_CASH" ? e(T("{n} đ", { n: Fmt.en(x.price * 1000) })) : x.price ? Fmt.en(x.price, Math.abs(x.price * 100 % 1) > 1e-6 ? 3 : 2) : "–"}</td><td>${gross ? Fmt.en(gross) : "–"}</td><td>${Fmt.en(x.fee + x.tax)}</td>`
        + (r ? `<td class="${pnl == null ? "" : Portfolio.tone(pnl)}">${pnl == null ? "" : Fmt.signed(Math.round(pnl), 0)}</td><td>${Fmt.en(r.qty)}</td>` : `<td colspan="2" class="bad">${e(T("Bán nhiều hơn số đang giữ"))}</td>`)
        + `<td class="lg-acts"><button data-lg="edit" data-id="${e(x.id)}" title="${e(T("Sửa"))}">✎</button><button data-lg="del" data-id="${e(x.id)}" title="${e(T("Xoá"))}">✕</button></td></tr>`;
    };
    const th = ["Ngày GD", "Mã", "Loại", "SL", "Giá", "Giá trị (đ)", "Phí + thuế", "Lãi / Lỗ (đ)", "Còn giữ"].map(h => `<th>${e(T(h))}</th>`).join("");
    return `<div class="fscroll"><table class="dtable num lg-table"><thead><tr>${th}<th></th></tr></thead><tbody>${list.slice(0, shown).map(row).join("")}</tbody></table></div>`
      + (list.length > shown ? `<div class="cbar"><button data-lg="more">${e(T("Xem thêm ({n})", { n: list.length - shown }))}</button></div>` : "");
  }

  function html() {
    if (importing) return LedgerImport.html();
    const years = [...new Set(LedgerStore.all().map(x => x.date.slice(0, 4)).filter(Boolean))].sort().reverse();
    const opt = (v, l, cur) => `<option value="${e(v)}"${v === cur ? " selected" : ""}>${e(l)}</option>`;
    return formHtml() + `<div class="cbar lg-bar"><input type="text" data-q="sym" value="${e(filter.sym)}" placeholder="${e(T("Lọc mã"))}" spellcheck="false" autocomplete="off">`
      + `<select data-q="type" aria-label="${e(T("Loại"))}">${opt("", T("Mọi loại"), filter.type)}${TYPES.map(([k]) => opt(k, label(k), filter.type)).join("")}</select>`
      + `<select data-q="range" aria-label="${e(T("Khoảng ngày"))}">${opt("", T("Mọi ngày"), filter.range)}${opt("30", T("30 ngày"), filter.range)}${opt("90", T("90 ngày"), filter.range)}${years.map(y => opt(y, y, filter.range)).join("")}</select>`
      + `<button data-lg="undo"${undo.length ? "" : " disabled"}>↶ ${e(T("Hoàn tác"))}</button><button data-lg="import">⬆ ${e(T("Nhập CSV"))}</button><button data-lg="export">⬇ CSV</button></div>`
      + `<div id="lgRows">${rowsHtml()}</div>`;
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Runs one ledger change and remembers how to reverse it: ids that were added, and removed / replaced rows with their position. → LedgerStore.update code.
  function commit(change, back, sym) {
    const before = LedgerStore.all(), code = LedgerStore.update(change);
    if (code === "oversell") sym = Ledger.newErrors(before, change(before))[0]?.sym || sym;
    if (code && code !== "storage") { PortfolioDlg.fail(code, sym); return code; }
    const symOf = new Map(LedgerStore.all().map(x => [x.id, x.sym]));
    undo = [...undo, { added: back.added.map(id => ({ id, sym: symOf.get(id) })), removed: back.removed }].slice(-UNDO_MAX);
    if (code) PortfolioDlg.fail(code, sym);
    PortfolioDlg.loadQuotes();
    return code;
  }
  // The quick form / delete rewrote this ticker: older undo steps would bring its previous rows back.
  function forget(sym) {
    undo = undo.map(u => ({ added: u.added.filter(x => x.sym !== sym), removed: u.removed.filter(r => r.e.sym !== sym) })).filter(u => u.added.length || u.removed.length);
  }
  function revert() {
    const u = undo.at(-1);
    if (!u) return;
    const code = LedgerStore.update(es => {
      const next = es.filter(x => !u.added.some(a => a.id === x.id) && !u.removed.some(r => r.e.id === x.id));
      for (const r of u.removed) next.splice(Math.min(r.i, next.length), 0, r.e);
      return next;
    });
    if (code && code !== "storage") { PortfolioDlg.fail(code, T("mã này")); return; }
    undo.pop();
    if (code) PortfolioDlg.fail(code); else PortfolioDlg.tell("good", "↶ Đã hoàn tác.");
  }

  function save() {
    const d = get(), r = built();
    if (r.err) { PortfolioDlg.tell("bad", r.err); return; }
    const x = r.entry, all = LedgerStore.all(), i = d.id ? all.findIndex(y => y.id === d.id) : -1;
    if (d.id && i < 0) { PortfolioDlg.tell("bad", "Lệnh này vừa bị xoá ở tab khác."); draft = null; return; }
    if (d.link && x.eventId && all.some(y => y.eventId === x.eventId && y.sym === x.sym)) { PortfolioDlg.tell("warn", "Sự kiện này đã có trong sổ."); draft = null; return; }
    // The id of an event's row may already be taken by a row the user changed.
    if (!d.id && all.some(y => y.id === x.id)) x.id = Ledger.newId();
    const own = PerfMath.shares(all.filter(y => y.id !== x.id), x.sym, x.date || QuoteModel.vnIso());
    const done = i >= 0 ? commit(es => es.map(y => y.id === x.id ? x : y), { added: [], removed: [{ e: all[i], i }] }, x.sym) : commit(es => [...es, x], { added: [x.id], removed: [] }, x.sym);
    if (/%\s*$/.test(d.fee) && (x.type === "BUY" || x.type === "SELL")) { const v = TradeInput.number(d.fee.replace("%", ""), false); if (v <= 5) Prefs.set("tradeFee", v); }
    if (done && done !== "storage") return;
    draft = blank({ type: d.type, date: d.date, fee: /%\s*$/.test(d.fee) ? d.fee : "" });
    if (x.type !== "SELL") Watch.add([x.sym]);
    if (done) return;
    if (x.type === "SELL" && x.qty > own.sellable) PortfolioDlg.tell("warn", "✔ Đã ghi, nhưng ngày {d} mới có {n} {s} về tài khoản — kiểm lại ngày hoặc số lượng.", { d: TradeInput.dmy(x.date), n: Fmt.en(own.sellable), s: x.sym });
    else if (Universe.ready() && !Universe.has(x.sym)) PortfolioDlg.tell("warn", "✔ Đã ghi, nhưng {s} không có trong danh sách mã đang niêm yết — kiểm lại mã.", { s: x.sym });
    else PortfolioDlg.tell("good", "✔ Đã ghi lệnh {t} {n} {s}.", { t: label(x.type), n: Fmt.en(x.qty), s: x.sym });
  }

  // Default charges stay blank so that they follow a corrected quantity or price.
  function charges(x) {
    const gross = x.qty * x.price * 1000, usual = TradeInput.build({ ...x, fee: "", tax: "" }, { today: QuoteModel.vnIso(), feePct: feePct(), bonus: x.type === "SELL" ? bonusOf(x.sym, x.date, x.id) : 0 }).entry;
    return { fee: gross && usual?.fee === x.fee ? "" : Fmt.en(x.fee), tax: gross && usual?.tax === x.tax ? "" : Fmt.en(x.tax) };
  }

  function act(b) {
    const a = b.dataset.lg, all = LedgerStore.all(), x = all.find(y => y.id === b.dataset.id);
    if (LedgerImport.act(a)) return;
    if (a === "save") save();
    else if (a === "cancel") draft = null;
    else if (a === "undo") revert();
    else if (a === "more") shown += PAGE;
    else if (a === "import") { importing = true; LedgerImport.reset(); }
    else if (a === "importClose") importing = false;
    else if (a === "export") { if (!all.length) PortfolioDlg.tell("warn", "Sổ chưa có lệnh nào."); else Dom.download(TradeCsv.build(visible(all).sort((p, q) => p.date < q.date ? -1 : p.date > q.date ? 1 : 0), ["Ngày GD", "Loại", "Mã", "Số lượng", "Giá (nghìn đ)", "Phí (đ)", "Thuế (đ)"].map(h => T(h)), label), `${T("so-lenh")}-${QuoteModel.vnDate()}.csv`, "text/csv;charset=utf-8"); }
    else if (a === "edit" && x) draft = { id: x.id, type: x.type, sym: x.sym, date: TradeInput.dmy(x.date), qty: x.qty, price: x.type === "DIV_CASH" ? Math.round(x.price * 1e6) / 1e3 : x.price, ...charges(x) };
    else if (a === "del" && x) {
      if (!commit(es => es.filter(y => y.id !== x.id), { added: [], removed: [{ e: x, i: all.indexOf(x) }] }, x.sym)) PortfolioDlg.tell("muted", "Đã xoá 1 lệnh {s}. Bấm ↶ Hoàn tác để lấy lại.", { s: x.sym });
      if (get().id === x.id && !LedgerStore.all().some(y => same(y, x))) draft = null;
    }
    PortfolioDlg.render();
    if (a === "edit") { dlg().scrollTop = 0; dlg().querySelector("[data-f=qty]")?.focus(); }
    if (a === "save" && !get().sym) dlg().querySelector("[data-f=sym]")?.focus();
  }

  function onInput(el) {
    if (importing) { LedgerImport.onInput(el); return; }
    if (el.dataset.q === "sym") { filter.sym = el.value; shown = PAGE; $("lgRows").innerHTML = rowsHtml(); return; }
    const k = el.dataset.f;
    if (!k || k === "type") return;
    // Phone number pads have no "/" key → add the slashes while typing forward; a typed "/" must not double them.
    if (k === "date" && el.value.includes("//")) el.value = el.value.replace(/\/{2,}/g, "/");
    if (k === "date" && /^(\d{2}|\d{2}\/\d{2})$/.test(el.value) && el.value.length > get().date.length) el.value += "/";
    get()[k] = el.value;
    $("lgSum").textContent = previewText();
  }
  function onChange(el) {
    if (importing) { LedgerImport.onChange(el); return; }
    if (el.dataset.pick) { if (el.value) { get().date = TradeInput.dmy(el.value); PortfolioDlg.render(); } return; }
    if (el.dataset.f === "type") { Object.assign(get(), { type: el.value, fee: "", tax: "" }); PortfolioDlg.render(); }
    else if (el.dataset.q && el.dataset.q !== "sym") { filter[el.dataset.q] = el.value; shown = PAGE; $("lgRows").innerHTML = rowsHtml(); }
  }

  const closeImport = () => { importing = false; };
  return { html, act, onInput, onChange, focusOn, draftFrom, commit, forget, label, feePct, closeImport, canUndo: () => undo.length > 0 };
})();
