// Portfolio holdings & realtime P&L: localStorage store, watchlist summary banner, detail inline editor, and full management dialog.
const Portfolio = (() => {
  const PALETTE = ["#0ea5e9", "#22c55e", "#f59e0b", "#a855f7", "#ec4899", "#14b8a6", "#64748b"];
  let all = PortfolioMath.clean(Prefs.get("positions", {}));
  let netFee = Prefs.get("posNetFee", true) !== false;
  let allocMode = Prefs.get("posAlloc", "sym") === "sec" ? "sec" : "sym";
  const listeners = [];
  const e = s => Dom.esc(s ?? "");
  const dlg = () => $("toolDlg");
  const changed = () => { Prefs.set("positions", all); listeners.forEach(f => f()); };
  const reload = () => { all = PortfolioMath.clean(Prefs.get("positions", {})); };
  addEventListener("storage", ev => { if (ev.key && ev.key.endsWith(".positions")) { reload(); listeners.forEach(f => f()); } });

  const get = sym => all[sym] || null;
  const symbols = () => Object.keys(all);
  const entries = () => ({ ...all });
  const count = () => Object.keys(all).length;

  function set(sym, qty, avgCost) {
    reload();
    const cleaned = PortfolioMath.clean({ [sym]: { qty, avgCost } })[sym];
    if (cleaned) all[sym] = cleaned; else delete all[sym];
    changed();
    return !!cleaned;
  }
  function remove(sym) { reload(); if (all[sym]) { delete all[sym]; changed(); } }

  function decorate(quotes) {
    for (const q of quotes) q.pos = all[q.sym] ? PortfolioMath.evalOne(all[q.sym], q, { netFee }) : null;
  }

  const fmtVnd = v => {
    const a = Math.abs(v), s = v < 0 ? "-" : "";
    if (a >= 1e9) return s + Fmt.en(a / 1e9, 2) + " " + T("tỷ");
    if (a >= 1e6) return s + Fmt.en(a / 1e6, 1) + " " + T("tr");
    return s + Fmt.en(a, 0) + " đ";
  };
  const fmtSignedVnd = v => (v > 0 ? "+" : "") + fmtVnd(v);
  const tone = v => v > 0 ? "up" : v < 0 ? "down" : "ref";

  function allocBar(sum) {
    if (!sum.totalMarket) return "";
    const sec = Market.sectors();
    const segs = allocMode === "sec"
      ? sum.bySector.map(x => ({ label: x.code === "other" ? T("Khác") : Market.sectorName(x.code, I18n.lang), w: x.weight }))
      : sum.items.map(x => ({ label: x.sym, w: x.weight }));
    const top = segs.slice(0, 6);
    const rest = segs.slice(6).reduce((s, x) => s + x.w, 0);
    if (rest > 0.1) top.push({ label: T("Khác"), w: rest });
    const bar = top.map((x, i) => `<i style="width:${x.w.toFixed(1)}%;background:${PALETTE[i % PALETTE.length]}" title="${e(x.label)} ${Fmt.en(x.w, 1)}%"></i>`).join("");
    const leg = top.map((x, i) => `<span><em style="background:${PALETTE[i % PALETTE.length]}"></em>${e(x.label)} ${Fmt.en(x.w, 1)}%</span>`).join("");
    return `<div class="pos-abar">${bar}</div><div class="pos-aleg">${leg}`
      + (sec ? `<button type="button" class="pos-mode" data-pos="alloc">${e(allocMode === "sec" ? T("Theo mã") : T("Theo ngành"))}</button>` : "") + `</div>`;
  }

  function renderBanner(quotesMap) {
    const host = $("posBanner");
    if (!host) return;
    const onWatch = Board.state().tab === "watch" && count() > 0;
    host.hidden = !onWatch;
    if (!onWatch) { host.innerHTML = ""; return; }
    const sec = Market.sectors();
    const sum = PortfolioMath.summary(all, quotesMap, s => sec?.of.get(s)?.[2], { netFee });
    host.innerHTML = `<div class="pos-sum">`
      + `<div><span>${e(T("Giá trị thị trường"))}</span><b>${e(fmtVnd(sum.totalMarket))}</b></div>`
      + `<div><span>${e(T("Tổng giá vốn"))}</span><b>${e(fmtVnd(sum.totalCost))}</b></div>`
      + `<div><span>${e(T("Lãi / Lỗ tạm tính"))}</span><b class="${tone(sum.totalPnl)}">${e(fmtSignedVnd(sum.totalPnl))} (${Fmt.signed(sum.totalPnlPct, 2)}%)</b></div>`
      + `<div><span>${e(T("Lãi / Lỗ hôm nay"))}</span><b class="${tone(sum.totalDayPnl)}">${e(fmtSignedVnd(sum.totalDayPnl))} (${Fmt.signed(sum.totalDayPnlPct, 2)}%)</b></div>`
      + `<div class="pos-acts"><label class="chk" title="${e(T("Trừ ước tính phí bán 0,15% + thuế bán 0,1%"))}"><input type="checkbox" data-pos="netFee"${netFee ? " checked" : ""}>${e(T("Trừ phí+thuế bán"))}</label>`
      + `<button data-pos="open">💼 ${e(T("Quản lý vị thế"))}</button></div>`
      + `</div>${allocBar(sum)}`;
  }

  function inlineHtml(sym, q) {
    if (!sym || (q && q.fut)) return "";
    const cur = get(sym), ev = cur ? PortfolioMath.evalOne(cur, q, { netFee }) : null;
    const livePx = q && (q.last || q.ref) ? Fmt.price(q.last || q.ref) : "";
    return `<div class="dsec"><b>💼 ${e(T("Vị thế nắm giữ của bạn"))}</b>${livePx ? `<button type="button" data-pos-in="usePx" data-px="${e(livePx)}">${e(T("Dùng giá {p}", { p: livePx }))}</button>` : ""}</div>`
      + `<div class="pos-in pad" data-sym="${e(sym)}">`
      + `<label>${e(T("Số CP"))} <input type="number" id="posQty" min="0" step="100" value="${cur ? cur.qty : ""}"></label>`
      + `<label>${e(T("Giá vốn (nghìn đ)"))} <input type="number" id="posCost" min="0" step="0.05" value="${cur ? cur.avgCost : ""}"></label>`
      + `<button type="button" data-pos-in="save" class="main">${e(T("Lưu"))}</button>`
      + (cur ? `<button type="button" data-pos-in="del">${e(T("Xoá"))}</button>` : "")
      + (ev ? `<div class="pos-in-res">${e(T("GT: {v}", { v: fmtVnd(ev.marketVnd) }))} · <b class="${tone(ev.pnlVnd)}">${e(fmtSignedVnd(ev.pnlVnd))} (${Fmt.signed(ev.pnlPct, 2)}%)</b> · ${e(T("Hôm nay:"))} <span class="${tone(ev.dayPnlVnd)}">${e(fmtSignedVnd(ev.dayPnlVnd))}</span></div>` : "")
      + `</div>`;
  }

  function dialogHtml(sym = "") {
    const S = Board.state(), sec = Market.sectors();
    const sum = PortfolioMath.summary(all, S.quotes, s => sec?.of.get(s)?.[2], { netFee });
    const cur = sym ? get(sym) : null, q = sym ? S.quotes.get(sym) : null;
    const rows = sum.items.map(it => `<tr data-sym="${e(it.sym)}"><td><b>${e(it.sym)}</b></td><td>${Fmt.en(it.qty)}</td><td>${Fmt.price(it.avgCost)}</td>`
      + `<td>${Fmt.price(it.price)}</td><td>${e(fmtVnd(it.marketVnd))}</td><td class="${tone(it.pnlVnd)}"><b>${e(fmtSignedVnd(it.pnlVnd))}</b> (${Fmt.signed(it.pnlPct, 1)}%)</td>`
      + `<td class="${tone(it.dayPnlVnd)}">${e(fmtSignedVnd(it.dayPnlVnd))}</td><td>${Fmt.en(it.weight, 1)}%</td>`
      + `<td><button data-x="editPos" data-s="${e(it.sym)}" title="${e(T("Sửa"))}">✎</button><button data-x="delPos" data-s="${e(it.sym)}" title="${e(T("Xoá"))}">✕</button></td></tr>`).join("");
    return `<div class="dlg-head"><b>💼 ${e(T("Danh mục nắm giữ & Lãi/Lỗ"))}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`
      + `<div class="cbar"><input type="text" id="pSym" value="${e(sym)}" placeholder="${e(T("Mã"))}" spellcheck="false" autocomplete="off">`
      + `<input type="number" id="pQty" min="1" step="100" value="${cur ? cur.qty : ""}" placeholder="${e(T("Số CP"))}">`
      + `<input type="number" id="pCost" min="0" step="0.05" value="${cur ? cur.avgCost : (q && (q.last || q.ref) ? (q.last || q.ref) : "")}" placeholder="${e(T("Giá vốn (nghìn đ)"))}">`
      + `<button class="main" data-x="savePos">${e(T("Lưu vị thế"))}</button>`
      + `<button data-x="addLot" title="${e(T("Cộng thêm lô mới và tự tính lại giá vốn bình quân"))}">${e(T("+ Mua thêm (TB giá)"))}</button>`
      + `<label class="chk"><input type="checkbox" id="pNetFee"${netFee ? " checked" : ""}>${e(T("Trừ phí+thuế bán"))}</label></div>`
      + `<p class="muted pad">${e(T("Dữ liệu vị thế chỉ lưu trong trình duyệt này (và file Xuất danh mục JSON), KHÔNG đưa vào link chia sẻ."))}</p>`
      + (sum.count ? `<div class="stats"><div><span>${e(T("Giá trị thị trường"))}</span><b>${e(fmtVnd(sum.totalMarket))}</b></div>`
        + `<div><span>${e(T("Tổng giá vốn"))}</span><b>${e(fmtVnd(sum.totalCost))}</b></div>`
        + `<div><span>${e(T("Lãi / Lỗ tạm tính"))}</span><b class="${tone(sum.totalPnl)}">${e(fmtSignedVnd(sum.totalPnl))} (${Fmt.signed(sum.totalPnlPct, 2)}%)</b></div>`
        + `<div><span>${e(T("Lãi / Lỗ hôm nay"))}</span><b class="${tone(sum.totalDayPnl)}">${e(fmtSignedVnd(sum.totalDayPnl))} (${Fmt.signed(sum.totalDayPnlPct, 2)}%)</b></div></div>`
        + `<div class="pad">${allocBar(sum)}</div>`
        + `<div class="fscroll"><table class="dtable num"><thead><tr><th>${e(T("Mã"))}</th><th>${e(T("SL CP"))}</th><th>${e(T("Giá vốn"))}</th><th>${e(T("Giá TT"))}</th><th>${e(T("Giá trị"))}</th><th>${e(T("Lãi / Lỗ"))}</th><th>${e(T("Hôm nay"))}</th><th>${e(T("Tỷ trọng"))}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        + `<div class="cbar"><button data-x="syncWatch">${e(T("★ Thêm các mã đang nắm vào Danh mục"))}</button></div>`
        : `<p class="muted pad">${e(T("Chưa có vị thế nào. Nhập mã, số cổ phiếu và giá vốn ở trên để theo dõi lãi/lỗ realtime."))}</p>`);
  }

  function openDialog(sym = "") {
    dlg().dataset.kind = "portfolio";
    dlg().innerHTML = dialogHtml(sym);
    if (!dlg().open) dlg().showModal();
  }

  function handleDlgClick(ev) {
    if (dlg().dataset.kind !== "portfolio") return false;
    const b = ev.target.closest("button[data-x], button[data-pos]");
    if (!b) {
      const tr = ev.target.closest("tr[data-sym]");
      if (tr) { dlg().close(); Board.selectAny(tr.dataset.sym); return true; }
      return false;
    }
    if (b.dataset.pos === "alloc") { allocMode = allocMode === "sec" ? "sym" : "sec"; Prefs.set("posAlloc", allocMode); openDialog($("pSym")?.value || ""); Board.draw(); return true; }
    const x = b.dataset.x;
    if (x === "editPos") { openDialog(b.dataset.s); $("pQty")?.focus(); return true; }
    if (x === "delPos") { remove(b.dataset.s); openDialog(); return true; }
    if (x === "syncWatch") { const n = Watch.add(symbols()).length; Controls.say("good", "✔ Đã thêm {n} mã vào danh mục.", { n }); return true; }
    if (x === "savePos" || x === "addLot") {
      const sym = String($("pSym").value || "").trim().toUpperCase(), qty = +$("pQty").value, cost = +$("pCost").value;
      if (!WatchParse.isSymbol(sym) || !(qty > 0) || !(cost > 0)) { Controls.say("bad", "Nhập mã hợp lệ, số CP > 0 và giá vốn > 0."); return true; }
      if (x === "addLot" && all[sym]) {
        const merged = PortfolioMath.addLot(all[sym], qty, cost);
        if (merged) set(sym, merged.qty, merged.avgCost);
      } else set(sym, qty, cost);
      Watch.add([sym]);
      openDialog("");
      Controls.say("good", "✔ Đã lưu vị thế {s}.", { s: sym });
      return true;
    }
    return false;
  }

  function init() {
    const btn = $("posBtn");
    if (btn) btn.onclick = () => openDialog(Board.state().sel);
    const label = () => { if (btn) { const n = count(); btn.textContent = "💼 " + T("Vị thế") + (n ? ` (${n})` : ""); } };
    listeners.push(() => { label(); Board.draw(true); });
    I18n.onChange(() => { label(); renderBanner(Board.state().quotes); });
    $("posBanner")?.addEventListener("click", ev => {
      const b = ev.target.closest("[data-pos]");
      if (!b) return;
      if (b.dataset.pos === "open") openDialog(Board.state().sel);
      if (b.dataset.pos === "alloc") { allocMode = allocMode === "sec" ? "sym" : "sec"; Prefs.set("posAlloc", allocMode); renderBanner(Board.state().quotes); }
    });
    $("posBanner")?.addEventListener("change", ev => {
      if (ev.target.dataset.pos === "netFee") { netFee = ev.target.checked; Prefs.set("posNetFee", netFee); Board.draw(true); }
    });
    dlg().addEventListener("click", handleDlgClick);
    dlg().addEventListener("change", ev => {
      if (dlg().dataset.kind === "portfolio" && ev.target.id === "pNetFee") { netFee = ev.target.checked; Prefs.set("posNetFee", netFee); openDialog($("pSym")?.value || ""); Board.draw(true); }
    });
    $("detail").addEventListener("click", ev => {
      const b = ev.target.closest("[data-pos-in]");
      if (!b) return;
      const box = b.closest(".pos-in"), sym = box?.dataset.sym || Board.state().sel;
      const act = b.dataset.posIn;
      if (act === "usePx") { const el = $("posCost"); if (el) el.value = b.dataset.px; return; }
      if (act === "del") { remove(sym); Controls.say("muted", "Đã xoá vị thế {s}.", { s: sym }); return; }
      if (act === "save") {
        const qty = +$("posQty").value, cost = +$("posCost").value;
        if (!(qty > 0) || !(cost > 0)) { Controls.say("bad", "Nhập mã hợp lệ, số CP > 0 và giá vốn > 0."); return; }
        set(sym, qty, cost);
        Controls.say("good", "✔ Đã lưu vị thế {s}.", { s: sym });
      }
    });
    label();
  }

  return { init, get, set, remove, symbols, entries, count, decorate, renderBanner, inlineHtml, openDialog, onChange: f => listeners.push(f), fmtVnd, fmtSignedVnd };
})();
