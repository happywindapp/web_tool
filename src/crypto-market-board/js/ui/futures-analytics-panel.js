// Futures tab sub-bar & specialized panels: All Perpetuals summary bar, Cash & Carry Funding Arbitrage scanner, Realtime Liquidations & OI Divergence.
const FuturesPanel = (() => {
  const MODES = [["all", "Tất cả hợp đồng"], ["arb", "💰 Funding Arbitrage"], ["liq", "🔥 Thanh lý & OI"], ["options", "🎯 Quyền chọn"]];
  let mode = "all", posOnly = true, minLiq = 0, oiMap = new Map(), oiLoading = false, unsubLiq = null, liqTimer = 0, pressAt = 0, redrawLater = false;
  const PRESS_MS = 2000;
  const e = s => Dom.esc(s ?? "");
  const card = (l, v, sub = "", cls = "") => `<div class="card"><span>${e(l)}</span><b class="${cls}">${e(v)}</b>${sub ? `<em class="muted">${e(sub)}</em>` : ""}</div>`;

  // Background redraws wait while a button is held down, else the click is lost; PRESS_MS covers a release we never see.
  function holdRedraw() {
    if (Date.now() - pressAt >= PRESS_MS) return false;
    redrawLater = true;
    return true;
  }
  function release() {
    if (!pressAt) return;
    pressAt = 0;
    if (redrawLater) { redrawLater = false; if (Board.state().tab === "futures") Board.draw(true); }
  }
  document.addEventListener("pointerdown", ev => { if (ev.target.closest("#futExtra, #subBar")) pressAt = Date.now(); }, true);
  // On touch the click can arrive in a later task than pointerup.
  for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => setTimeout(release, 60), true);

  function ensureOi(futRows) {
    if (oiLoading || !futRows.length || oiMap.size >= 15) return;
    oiLoading = true;
    const topPairs = futRows.slice().sort((a, b) => b.qvol - a.qvol).slice(0, 20).map(f => f.pair);
    Futures.oiBatch(topPairs, 20).then(m => { oiMap = m; oiLoading = false; if (Board.state().tab === "futures") Board.draw(true); }).catch(() => { oiLoading = false; });
  }

  function ensureLiq(active) {
    if (active && !unsubLiq) {
      unsubLiq = LiqStream.sub(() => {
        if (!liqTimer) liqTimer = setTimeout(() => { liqTimer = 0; if (mode === "liq" && Board.state().tab === "futures" && !holdRedraw()) renderPanel(); }, 400);
      });
    } else if (!active && unsubLiq) { unsubLiq(); unsubLiq = null; clearTimeout(liqTimer); liqTimer = 0; }
  }

  function overviewCards(futRows) {
    const ov = DerivMath.marketOverview(futRows, oiMap), lt = LiqStream.totals();
    if (!ov) return "";
    return `<div class="cards fut-cards">`
      + card(T("KL futures 24h"), Fmt.moneyBig(ov.totalVol), T("{n} hợp đồng coin · bỏ {x} cổ phiếu, vàng, FX", { n: ov.count, x: Futures.tradfiCount() }))
      + card(ov.weightedBy === "oi" ? T("Funding TB (theo OI)") : T("Funding TB (theo KL)"), Fmt.pct(ov.weightedFunding, 4), `≈ ${Fmt.pct(ov.weightedFunding * 3 * 365, 1)}/y`, BoardCols.C.funding.f({ funding: ov.weightedFunding }).c)
      + (ov.totalOi > 0 ? card(T("OI top 20 hợp đồng"), Fmt.moneyBig(ov.totalOi)) : "")
      + card(T("Funding nóng / âm"), `${ov.hotLong} / ${ov.negShort}`, T("> 0,03% / < 0%"))
      + (lt.count > 0 ? card(T("Thanh lý phiên (L / S)"), `${Fmt.moneyBig(lt.longUsd)} / ${Fmt.moneyBig(lt.shortUsd)}`, T("{n} lệnh", { n: lt.count })) : "")
      + `</div>`;
  }

  function arbHtml(futRows) {
    const list = DerivMath.cashAndCarry(futRows, s => Coins.row(s).src === "binance" ? Coins.row(s).last : null, { posOnly }).slice(0, 60);
    const body = list.length ? `<table class="dtable"><thead><tr><th>Coin</th><th>${e(T("Giá Spot"))}</th><th>${e(T("Giá mark"))}</th><th>${e(T("Chênh Basis"))}</th><th>Funding 8h</th><th>${e(T("Kỳ funding"))}</th><th>${e(T("APR ước tính"))}</th><th>${e(T("Hoà phí"))}</th><th>${e(T("KL 24h"))}</th></tr></thead><tbody>`
      + list.map(r => `<tr data-coin="${e(r.sym)}"><td><b>${e(r.sym)}</b>${r.mult > 1 ? ` <span class="muted">×${r.mult}</span>` : ""}</td><td>${e(Fmt.money(r.spot))}</td><td>${e(Fmt.money(r.mark))}</td>`
        + `<td class="${Fmt.tone(r.basisPct)}">${e(Fmt.pct(r.basisPct, 3))}</td><td class="${BoardCols.C.funding.f(r).c}">${e(Fmt.pct(r.funding, 4))}</td><td class="muted">${r.hours}h</td>`
        + `<td class="${Fmt.tone(r.apr)}"><b>${e(Fmt.pct(r.apr, 1))}</b></td><td class="muted">${r.breakEvenPeriods != null ? e(T("{n} kỳ (~{d}d)", { n: r.breakEvenPeriods, d: r.breakEvenDays })) : "—"}</td><td>${e(Fmt.moneyBig(r.qvol))}</td></tr>`).join("")
      + `</tbody></table>` : `<p class="muted pad">${e(T("Chưa có cặp đủ điều kiện (cần cùng niêm yết Spot & Futures Binance, KL ≥ $1M)."))}</p>`;
    return `<div class="dsec"><b>💰 ${e(T("Quét Funding Rate Arbitrage (Long Spot + Short Perp)"))}</b>`
      + `<label class="chk"><input type="checkbox" data-fm="posOnly"${posOnly ? " checked" : ""}> ${e(T("Chỉ hiện Funding dương"))}</label></div>${body}`
      + `<p class="sc-note">${e(T("Chiến lược delta-neutral: mua Spot và bán khống (Short) hợp đồng vĩnh cửu cùng giá trị để hưởng phí Funding (trả mỗi 1h, 4h hoặc 8h tuỳ hợp đồng, bảng đã quy về 8h). Hoà phí tạm tính 0,28% khứ hồi; funding có thể đảo chiều bất cứ lúc nào. Không phải lời khuyên đầu tư."))}</p>`;
  }

  function liqOiHtml(futRows) {
    const tot = LiqStream.totals(), all = LiqStream.recent(), shown = minLiq ? all.filter(x => x.usd >= minLiq) : all;
    const totUsd = tot.longUsd + tot.shortUsd, lPct = totUsd > 0 ? tot.longUsd / totUsd * 100 : 50;
    const st = LiqStream.status();
    const divRows = futRows.filter(f => oiMap.has(f.pair)).sort((a, b) => (oiMap.get(b.pair).oiv || 0) - (oiMap.get(a.pair).oiv || 0)).map(f => {
      const o = oiMap.get(f.pair), d = DerivMath.oiDivergence(f.pct, o.oiPct24h);
      return `<tr data-coin="${e(f.sym)}"><td><b>${e(f.sym)}</b></td><td class="${Fmt.tone(f.pct)}">${e(Fmt.pct(f.pct, 1))}</td><td>${e(Fmt.moneyBig(o.oiv))}</td><td class="${Fmt.tone(o.oiPct24h)}">${o.oiPct24h == null ? "—" : e(Fmt.pct(o.oiPct24h, 1))}</td><td class="${d.tone}">${e(T(d.label))}</td></tr>`;
    }).join("");
    const fmtT = t => new Date(t).toLocaleTimeString(I18n.lang, { hour12: false });
    return `<div class="dsec"><b>🔥 ${e(T("Thanh lý phái sinh realtime (Binance Futures)"))}</b>`
      + `<span class="badge ${st === "live" ? "live" : ""}">${e(st === "live" ? T("● Đang nhận") : T("Đang kết nối…"))}</span>`
      + `<span class="seg">${[0, 10e3, 50e3, 100e3].map(v => `<button data-fm="minLiq" data-v="${v}"${v === minLiq ? ' class="on"' : ""}>${v ? "≥$" + Fmt.big(v) : e(T("Tất cả"))}</button>`).join("")}</span>`
      + `<button data-fm="resetLiq" title="${e(T("Xoá bộ đếm phiên"))}">↺</button></div>`
      + `<div class="sides"><span class="down">${e(T("Cháy Long {v}", { v: Fmt.moneyBig(tot.longUsd) }))}</span><span class="muted">${e(T("{n} lệnh trong phiên", { n: tot.count }))}</span><span class="up">${e(T("Cháy Short {v}", { v: Fmt.moneyBig(tot.shortUsd) }))}</span>`
      + `<div class="sbar"><i class="down" style="width:${lPct.toFixed(1)}%"></i><i class="up" style="flex:1"></i></div></div>`
      + (shown.length ? `<table class="dtable"><thead><tr><th>${e(T("Giờ"))}</th><th>Coin</th><th>${e(T("Vị thế bị cháy"))}</th><th>${e(T("Giá"))}</th><th>${e(T("Giá trị"))}</th></tr></thead><tbody>`
        + shown.slice(0, 40).map(x => `<tr data-coin="${e(x.sym)}"${x.usd >= 50e3 ? ' class="wall"' : ""}><td class="muted">${e(fmtT(x.t))}</td><td><b>${e(x.sym)}</b></td><td class="${x.side === "LONG" ? "down" : "up"}"><b>${x.side}</b></td><td>${e(Fmt.money(x.price))}</td><td><b>${e(Fmt.moneyBig(x.usd))}</b></td></tr>`).join("") + `</tbody></table>`
        : `<p class="muted pad">${e(T("Đang lắng nghe luồng thanh lý từ Binance Futures… (lệnh sẽ hiện ngay khi có vị thế bị thanh lý)"))}</p>`)
      + `<div class="dsec"><b>📊 ${e(T("Phân kỳ Giá & Hợp đồng mở (OI) 24h — Top 20"))}</b></div>`
      + (divRows ? `<table class="dtable"><thead><tr><th>Coin</th><th>${e(T("Giá 24h"))}</th><th>OI (USD)</th><th>${e(T("OI 24h"))}</th><th>${e(T("Diễn giải"))}</th></tr></thead><tbody>${divRows}</tbody></table>`
        : `<p class="muted pad">${e(T("Đang tải dữ liệu OI 24h…"))}</p>`);
  }

  function renderPanel() {
    const box = $("futExtra"), futRows = Board.state().fut || [];
    if (!box) return;
    if (mode === "all") { OptionsPanel.onLeave(); box.hidden = true; box.innerHTML = ""; $("board").hidden = false; return; }
    $("board").hidden = true;
    box.hidden = false;
    if (mode === "options") { ensureLiq(false); OptionsPanel.render(box); return; }
    OptionsPanel.onLeave();
    box.innerHTML = mode === "arb" ? arbHtml(futRows) : liqOiHtml(futRows);
  }

  function barHtml() {
    const futRows = Board.state().fut || [];
    ensureOi(futRows);
    ensureLiq(futRows.length > 0 && mode !== "options");
    return `<div class="fut-sub"><div class="seg">${MODES.map(([k, l]) => `<button data-fm="mode" data-v="${k}"${k === mode ? ' class="on"' : ""}>${e(T(l))}</button>`).join("")}</div>${overviewCards(futRows)}</div>`;
  }

  function act(el) {
    if (mode === "options" && OptionsPanel.act(el)) return false;
    const b = el.closest("[data-fm]");
    if (!b) return false;
    const f = b.dataset.fm;
    if (f === "mode") { const prev = mode; mode = b.dataset.v; if (prev === "options" && mode !== "options") OptionsPanel.onLeave(); renderPanel(); return true; }
    if (f === "posOnly") { posOnly = b.checked; renderPanel(); return false; }
    if (f === "minLiq") { minLiq = +b.dataset.v || 0; renderPanel(); return false; }
    if (f === "resetLiq") { LiqStream.reset(); renderPanel(); return false; }
    return false;
  }

  function onLeave() { OptionsPanel.onLeave(); ensureLiq(false); const box = $("futExtra"); if (box) { box.hidden = true; box.innerHTML = ""; } $("board").hidden = false; }

  function setMode(m) {
    if (!MODES.some(([k]) => k === m)) return;
    if (mode === "options" && m !== "options") OptionsPanel.onLeave();
    mode = m;
    if (Board.state().tab === "futures") { renderPanel(); }
  }

  return { barHtml, renderPanel, act, onLeave, setMode, holdRedraw, isCustomMode: () => mode !== "all" };
})();
