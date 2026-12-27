// 💼 dialog shell: tabs "Đang giữ" / "Sổ lệnh" / "Hiệu suất", in-dialog messages, quotes of holdings outside the current board tab.
const PortfolioDlg = (() => {
  const VIEWS = [["hold", "Đang giữ"], ["ledger", "Sổ lệnh"], ["perf", "Hiệu suất"]];
  const extra = new Map();
  let view = "hold", form = { sym: "", qty: "", cost: "" }, msg = null, shown = "", askedAt = 0, oldPrices = false;
  const e = s => Dom.esc(s ?? "");
  const dlg = () => $("toolDlg");
  const isOpen = () => dlg().open && dlg().dataset.kind === "portfolio";
  const quotes = { get: s => Board.state().quotes.get(s) || extra.get(s) };
  const priceOf = s => { const q = quotes.get(s); return q ? q.last || q.ref || 0 : 0; };

  const prices = () => Portfolio.symbols().map(priceOf).join();

  // The status footer sits behind the dialog (hidden on phones), so messages are shown in both places.
  function tell(cls, key, params) { msg = { cls, key, params }; Controls.say(cls, key, params); }
  const fail = (code, sym) => tell("bad", Portfolio.FAIL[code], { s: sym });

  function holdHtml() {
    const sum = Portfolio.summary(quotes), known = Portfolio.priced(sum), all = LedgerStore.all(), today = QuoteModel.vnIso(), tone = Portfolio.tone, vnd = v => e(Portfolio.fmtVnd(v)), sg = v => e(Portfolio.fmtSignedVnd(v));
    const wait = s => { const a = PerfMath.shares(all, s, today); return Fmt.en(a.sellable) + a.pending.map(p => `<div class="muted">${e(T("+{q} về {d}", { q: Fmt.en(p.qty), d: TradeInput.dmy(p.date).slice(0, 5) }))}</div>`).join("")
      + (a.wait ? `<div class="muted ca-wait">${e(T("+{q} chờ về", { q: Fmt.en(a.wait) }))} <button data-ca="arrived" data-s="${e(s)}" title="${e(T("Bấm khi cổ phiếu thưởng / quyền mua đã vào tài khoản"))}">${e(T("đã về"))}</button></div>` : ""); };
    const rows = sum.items.map(it => `<tr data-sym="${e(it.sym)}"><td><b>${e(it.sym)}</b></td><td>${Fmt.en(it.qty)}</td><td>${wait(it.sym)}</td><td>${Fmt.priceFor(it.sym, it.avgCost)}</td>`
      + `<td>${it.hasQuote ? Fmt.priceFor(it.sym, it.price) : "–"}</td><td>${it.hasQuote ? vnd(it.marketVnd) : "–"}</td><td class="${it.hasQuote ? tone(it.pnlVnd) : ""}">${it.hasQuote ? `<b>${sg(it.pnlVnd)}</b> (${it.pnlPct == null ? "–" : Fmt.signed(it.pnlPct, 1) + "%"})` : "–"}${CorpView.tag(it.sym)}</td>`
      + `<td class="${it.hasQuote ? tone(it.dayPnlVnd) : ""}">${it.hasQuote ? sg(it.dayPnlVnd) : "–"}</td><td>${Fmt.en(it.weight, 1)}%</td>`
      + `<td class="lg-acts"><button data-pf="edit" data-s="${e(it.sym)}" title="${e(T("Sửa"))}">✎</button><button data-pf="trades" data-s="${e(it.sym)}" title="${e(T("Xem sổ lệnh của mã này"))}">📒</button>`
      + `<button data-pf="del" data-s="${e(it.sym)}" title="${e(T("Xoá"))}">✕</button></td></tr>`).join("");
    const th = ["Mã", "SL CP", "Bán được", "Giá vốn", "Giá TT", "Giá trị", "Lãi / Lỗ", "Hôm nay", "Tỷ trọng"].map(h => `<th>${e(T(h))}</th>`).join("");
    return `<div class="cbar"><input type="text" data-h="sym" value="${e(form.sym)}" placeholder="${e(T("Mã"))}" spellcheck="false" autocomplete="off" autocapitalize="characters">`
      + `<input type="number" data-h="qty" min="1" step="100" value="${e(form.qty)}" placeholder="${e(T("Số CP"))}">`
      + `<input type="number" data-h="cost" min="0" step="0.05" value="${e(form.cost)}" placeholder="${e(T("Giá vốn (nghìn đ)"))}">`
      + `<button class="main" data-pf="save">${e(T("Lưu vị thế"))}</button>`
      + `<button data-pf="newTrade" title="${e(T("Ghi lệnh có ngày để tính lãi/lỗ đã chốt và ngày cổ phiếu về"))}">${e(T("+ Ghi lệnh mua/bán"))}</button>`
      + `<label class="chk"><input type="checkbox" data-pf="netFee"${Portfolio.netFee() ? " checked" : ""}>${e(T("Trừ phí+thuế bán"))}</label></div>`
      + `<p class="muted pad">${e(T("Dữ liệu vị thế chỉ lưu trong trình duyệt này (và file Xuất danh mục JSON), KHÔNG đưa vào link chia sẻ."))}</p>`
      + CorpView.html()
      + (sum.count ? `<div class="stats"><div><span>${e(T("Giá trị thị trường"))}</span><b>${known ? vnd(sum.totalMarket) : "–"}</b></div><div><span>${e(T("Tổng giá vốn"))}</span><b>${vnd(sum.totalCost)}</b></div>`
        + `<div><span>${e(T("Lãi / Lỗ tạm tính"))}</span>${known ? `<b class="${tone(sum.totalPnl)}">${sg(sum.totalPnl)} (${Fmt.signed(sum.totalPnlPct, 2)}%)</b>` : "<b>–</b>"}</div>`
        + `<div><span>${e(T("Lãi / Lỗ hôm nay"))}</span>${known ? `<b class="${tone(sum.totalDayPnl)}">${sg(sum.totalDayPnl)} (${Fmt.signed(sum.totalDayPnlPct, 2)}%)</b>` : "<b>–</b>"}</div></div>` + Portfolio.noPriceHtml(sum)
        + `<div class="pad">${Portfolio.allocBar(sum)}</div>`
        + `<div class="fscroll"><table class="dtable num"><thead><tr>${th}<th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        + `<div class="cbar"><button data-pf="syncWatch">${e(T("★ Thêm các mã đang nắm vào Danh mục"))}</button></div>`
        : `<p class="muted pad">${e(T("Chưa có vị thế nào. Nhập mã, số cổ phiếu và giá vốn ở trên để theo dõi lãi/lỗ realtime."))}</p>`);
  }

  function render() {
    if (dlg().dataset.kind !== "portfolio") return;
    const el = dlg().contains(document.activeElement) ? document.activeElement : null, top = dlg().scrollTop, inPanel = !!el?.closest(".ca-box"), listTop = dlg().querySelector(".ca-box ul")?.scrollTop || 0, lefts = [...dlg().querySelectorAll(".fscroll")].map(x => x.scrollLeft);
    shown = prices();
    const keep = el ? ["f", "h", "q", "i", "c", "ca", "pf", "lg", "v", "s", "id"].filter(k => el.dataset[k]).map(k => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join("") : "";
    const tabs = VIEWS.map(([k, l]) => `<button role="tab" aria-selected="${k === view}" class="${k === view ? "on" : ""}" data-pf="view" data-v="${k}">${e(T(l))}</button>`).join("");
    const st = LedgerStore.status();
    dlg().innerHTML = `<div class="dlg-head"><b>💼 ${e(T("Danh mục nắm giữ & Lãi/Lỗ"))}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`
      + `<div class="cbar"><div class="seg" role="tablist">${tabs}</div></div>`
      + (SampleLedger.on ? `<p class="pad preview-note">🧪 ${e(T("Sổ mẫu để xem thử — thao tác ở đây không được lưu."))}</p>` : "")
      + `<p id="pfMsg" class="pad ${msg ? msg.cls : ""}" role="status"${msg ? "" : " hidden"}>${msg ? e(T(msg.key, msg.params)) : ""}</p>`
      + (st.locked ? `<p class="bad pad">${e(T(Portfolio.FAIL.locked))}</p>` : (st.unsaved ? `<p class="bad pad">${e(T(Portfolio.FAIL.storage))}</p>` : "") + (st.rejected ? `<p class="warn pad">${e(T("Sổ giao dịch có {n} dòng không hợp lệ — chưa tính vào vị thế, vẫn giữ nguyên trong bộ nhớ trình duyệt.", { n: st.rejected }))}</p>` : ""))
      + (oldPrices && view !== "ledger" ? `<p class="warn pad">${e(T("Chưa cập nhật được giá của các mã ngoài bảng, đang dùng giá tải lần trước. Tool sẽ tự thử lại."))}</p>` : "")
      + (st.locked ? "" : view === "ledger" ? LedgerView.html() : view === "perf" ? PerfView.html() : holdHtml());
    dlg().scrollTop = top;
    dlg().querySelectorAll(".fscroll").forEach((x, i) => { if (lefts[i]) x.scrollLeft = lefts[i]; });
    const list = dlg().querySelector(".ca-box ul");
    if (list) list.scrollTop = listTop;
    // The button of a settled event is gone → keyboard users continue at the next one.
    if (keep) (dlg().querySelector(keep) || (inPanel ? dlg().querySelector(".ca-box button") || dlg().querySelector("[data-pf=view].on") : null))?.focus({ preventScroll: true });
  }
  // Background refresh: never redraws under someone who is typing.
  const refresh = () => { if (isOpen() && !document.activeElement?.closest("#toolDlg :is(input, select, textarea)")) render(); };

  const fetchQuotes = async syms => { for (const q of await Feed.quotes(syms)) extra.set(q.sym, q); };
  // Tickers outside the current board tab are fetched again each time: only the board keeps its own quotes fresh.
  async function loadQuotes() {
    const need = Portfolio.symbols().filter(s => !Board.state().quotes.has(s)), was = oldPrices;
    let failed = false;
    askedAt = Date.now();
    if (need.length) try { await fetchQuotes(need); } catch (err) { console.warn("PortfolioDlg.loadQuotes - get quotes fail", err); failed = true; }
    oldPrices = failed;
    if (was !== oldPrices || prices() !== shown) refresh();
  }
  // After each board poll: redraw when a price moved; tickers outside the board are asked for at most every 30 s.
  function live() {
    if (!isOpen() || view === "ledger") return;
    if (Date.now() - askedAt >= 30e3) loadQuotes(); else if (prices() !== shown) refresh();
  }

  function fillForm(sym) {
    const cur = Portfolio.get(sym), p = priceOf(sym);
    form = { sym, qty: cur ? cur.qty : "", cost: cur ? cur.avgCost : p || "" };
  }

  // opt.view: which tab; opt.sym: pre-filled ticker (tab "ledger" filters by it).
  function open(opt = {}) {
    if (opt.view) view = opt.view;
    msg = null;
    dlg().dataset.kind = "portfolio";
    if (view === "ledger" && opt.sym) LedgerView.focusOn(opt.sym);
    if (view === "hold") fillForm(opt.sym || "");
    if (view === "perf") PerfView.load();
    CorpView.opened();
    render();
    if (!dlg().open) { dlg().showModal(); dlg().scrollTop = 0; }
    loadQuotes();
  }

  const show = v => { view = v; msg = null; render(); dlg().scrollTop = 0; };

  function act(b) {
    const a = b.dataset.pf, sym = b.dataset.s;
    if (a === "view") { view = b.dataset.v; msg = null; if (view === "perf") PerfView.load(); }
    else if (a === "alloc") { Portfolio.toggleAlloc(); }
    else if (a === "netFee") Portfolio.setNetFee(b.checked);
    else if (a === "syncWatch") { const n = Watch.add(Portfolio.symbols()).length; tell("good", "✔ Đã thêm {n} mã vào danh mục.", { n }); }
    else if (a === "trades") { open({ view: "ledger", sym }); return; }
    else if (a === "edit") {
      if (LedgerStore.of(sym).some(x => x.type !== "OPEN")) { open({ view: "ledger", sym }); return; }
      fillForm(sym); render(); dlg().querySelector("[data-h=qty]").focus(); return;
    }
    else if (a === "del") { const code = Portfolio.remove(sym); if (code) fail(code, sym); else if (code === "") tell("muted", "Đã xoá vị thế {s}.", { s: sym }); }
    else if (a === "newTrade") { LedgerView.draftFrom({ sym: form.sym, qty: form.qty, price: form.cost }); view = "ledger"; msg = null; }
    else if (a === "save") {
      const s = String(form.sym).trim().toUpperCase(), code = Portfolio.set(s, +form.qty, +form.cost);
      if (code && code !== "storage") fail(code, s);
      else { Watch.add([s]); fillForm(""); if (code) fail(code, s); else tell("good", "✔ Đã lưu vị thế {s}.", { s }); loadQuotes(); }
    }
    else return;
    render();
  }

  function init() {
    const mine = fn => ev => { if (dlg().dataset.kind === "portfolio") fn(ev); };
    dlg().addEventListener("click", mine(ev => {
      const b = ev.target.closest("[data-pf], [data-lg], [data-pos], [data-ca]");
      if (b && b.matches("input, select, label")) return;
      if (b && b.dataset.ca) { CorpView.act(b); return; }
      if (b && b.dataset.lg) { LedgerView.act(b); return; }
      if (b) { act(b.dataset.pos ? { dataset: { pf: b.dataset.pos } } : b); return; }
      const tr = ev.target.closest("tr[data-sym]");
      if (tr && !ev.target.closest("button")) { dlg().close(); Board.selectAny(tr.dataset.sym); }
    }));
    dlg().addEventListener("input", mine(ev => {
      const k = ev.target.dataset.h;
      if (k) form[k] = ev.target.value; else if (ev.target.dataset.c) CorpView.onInput(ev.target); else if (view === "ledger") LedgerView.onInput(ev.target);
    }));
    dlg().addEventListener("change", mine(ev => { if (ev.target.dataset.pf) act(ev.target); else if (view === "ledger") LedgerView.onChange(ev.target); }));
    dlg().addEventListener("keydown", mine(ev => {
      if (ev.key !== "Enter" || !ev.target.matches("input:not([type=checkbox]):not([type=date]):not([type=file])")) return;
      const main = ev.target.dataset.h ? dlg().querySelector("[data-pf=save]") : ev.target.dataset.f ? dlg().querySelector("[data-lg=save]") : ev.target.dataset.c ? CorpView.enter(ev.target) : null;
      if (main) { ev.preventDefault(); main.click(); }
    }));
    LedgerStore.onChange(refresh);
    CorpStore.onChange(refresh);
  }

  return { init, open, show, render, tell, fail, priceOf, quotes, isOpen, live, loadQuotes, fetchQuotes };
})();
