// Personal overlay on coin charts: cost basis dashed line (Holdings), active price alerts (above/below), grouped buy/sell markers (full chart only), and click-to-alert popover.
const ChartMine = (() => {
  const e = s => Dom.esc(s ?? "");
  const EMPTY = { lines: 0, markers: 0, dropped: 0 };
  let pop = null, curSym = "", curLast = 0, onDone = null, errKey = "";

  const usd = p => "$" + Fmt.price(p);
  const canOverlay = ctx => !!(ctx && ctx.enabled && ctx.sym && ctx.quote === "USDT" && ctx.scale !== "pct" && !(ctx.compare && ctx.compare.length));
  const dirOf = (val, last) => last > 0 && val < last ? "below" : "above";
  const fmtInput = p => {
    if (!Number.isFinite(p) || p <= 0) return "";
    return p >= 1 ? String(+p.toFixed(p >= 100 ? 2 : 4)) : String(+p.toPrecision(5));
  };

  function apply(view, ctx) {
    if (!view || !canOverlay(ctx)) return EMPTY;
    const main = view.main(), LW = globalThis.LightweightCharts;
    if (!main || !LW) return EMPTY;

    const css = getComputedStyle(document.documentElement);
    const light = document.documentElement.dataset.theme === "light";
    const costCol = light ? "#a16207" : "#eab308";
    const upCol = css.getPropertyValue("--up").trim() || "#16a34a";
    const downCol = css.getPropertyValue("--down").trim() || "#dc2626";
    let lines = 0;

    const h = Holdings.get(ctx.sym);
    if (h && Number.isFinite(h.qty) && h.qty > 0 && Number.isFinite(h.cost) && h.cost > 0) {
      main.createPriceLine({
        price: h.cost,
        color: costCol,
        lineWidth: 2,
        lineStyle: LW.LineStyle.Dashed,
        axisLabelVisible: true,
        title: T("Vốn {p}", { p: usd(h.cost) }),
      });
      lines++;
    }

    for (const a of Alerts.all()) {
      if (a.fired || a.sym !== ctx.sym || (a.type !== "above" && a.type !== "below")) continue;
      if (!Number.isFinite(a.value) || a.value <= 0) continue;
      main.createPriceLine({
        price: a.value,
        color: a.type === "above" ? upCol : downCol,
        lineWidth: 1,
        lineStyle: LW.LineStyle.Solid,
        axisLabelVisible: true,
        title: "🔔",
      });
      lines++;
    }

    if (ctx.compact || ctx.type === "ha" || !Array.isArray(ctx.bars) || !ctx.bars.length) {
      return { lines, markers: 0, dropped: 0 };
    }

    const r = TradeMarkers.mapTrades(TxLog.all(), ctx.bars, {
      sym: ctx.sym,
      interval: ctx.interval,
      tzOffsetSec: Spot.TZ,
    });
    if (r.markers.length) {
      LW.createSeriesMarkers(main, r.markers.map(m => ({
        time: m.time,
        position: m.position,
        color: m.side === "buy" ? upCol : downCol,
        shape: m.side === "buy" ? "arrowUp" : "arrowDown",
        text: T(m.side === "buy" ? "M {q}" : "B {q}", { q: TradeMarkers.shortQty(m.qty) }),
      })));
    }
    return { lines, markers: r.markers.length, dropped: r.dropped };
  }

  function updatePrompt() {
    if (!pop || pop.hidden) return;
    const val = +(pop.querySelector("#mineAlertPrice").value);
    const q = pop.querySelector("#mineAlertQ");
    if (!Number.isFinite(val) || val <= 0) { q.textContent = T("Nhập mức giá hợp lệ để tạo cảnh báo."); return; }
    const type = dirOf(val, curLast);
    q.textContent = type === "above"
      ? T("{sym} vượt lên {p}?", { sym: curSym, p: usd(val) })
      : T("{sym} xuống dưới {p}?", { sym: curSym, p: usd(val) });
  }

  function closeAlertBox() {
    if (!pop) return;
    pop.hidden = true;
    curSym = "";
    onDone = null;
    errKey = "";
  }

  function confirmAlert() {
    if (!pop || !curSym) return;
    const val = +(pop.querySelector("#mineAlertPrice").value);
    const errEl = pop.querySelector("#mineAlertErr");
    if (!Number.isFinite(val) || val <= 0) {
      errKey = "Giá cảnh báo phải lớn hơn 0.";
      errEl.textContent = T(errKey);
      errEl.hidden = false;
      return;
    }
    const type = dirOf(val, curLast);
    if (!Alerts.add(curSym, type, val)) {
      errKey = "Đã đạt giới hạn 100 cảnh báo.";
      errEl.textContent = T(errKey);
      errEl.hidden = false;
      return;
    }
    const sym = curSym, cb = onDone;
    closeAlertBox();
    if (cb) cb({ key: "Đã tạo cảnh báo {sym} {op} {p}.", p: { sym, op: T(AlertRule.TYPES[type]), p: usd(val) } });
  }

  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement("div");
    pop.id = "mineAlertPop";
    pop.className = "mine-pop";
    pop.setAttribute("role", "dialog");
    pop.hidden = true;
    pop.addEventListener("input", ev => {
      if (ev.target.id === "mineAlertPrice") {
        errKey = "";
        pop.querySelector("#mineAlertErr").hidden = true;
        updatePrompt();
      }
    });
    pop.addEventListener("click", ev => {
      const b = ev.target.closest("[data-ma]");
      if (!b) return;
      if (b.dataset.ma === "ok") confirmAlert();
      else closeAlertBox();
    });
    pop.addEventListener("keydown", ev => {
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeAlertBox(); }
      else if (ev.key === "Enter") { ev.preventDefault(); confirmAlert(); }
    });
    $("chartDlg").appendChild(pop);
    return pop;
  }

  function openAlertBox(sym, price, cb) {
    if (!CoinParse.isSymbol(sym) || !Number.isFinite(price) || price <= 0) return;
    curSym = sym;
    curLast = Coins.row(sym).last || 0;
    onDone = cb || null;
    errKey = "";
    const el = ensurePop();
    el.setAttribute("aria-label", T("Đặt cảnh báo giá nhanh"));
    el.innerHTML = `<b id="mineAlertQ"></b>`
      + (curLast > 0 ? `<span class="muted mine-cur">${e(T("Giá hiện tại: {p}", { p: usd(curLast) }))}</span>` : "")
      + `<label>${e(T("Giá cảnh báo (USD)"))}<input type="number" id="mineAlertPrice" step="any" min="0" value="${e(fmtInput(price))}"></label>`
      + `<p id="mineAlertErr" class="mine-err" hidden></p>`
      + `<div class="mine-acts"><button type="button" data-ma="ok" class="main">${e(T("Tạo cảnh báo"))}</button><button type="button" data-ma="cancel">${e(T("Huỷ"))}</button></div>`;
    el.hidden = false;
    updatePrompt();
    const inp = el.querySelector("#mineAlertPrice");
    if (inp) { inp.focus(); inp.select(); }
  }

  function relabel() {
    if (!pop || pop.hidden || !curSym) return;
    const rawVal = pop.querySelector("#mineAlertPrice")?.value ?? "";
    const curEl = pop.querySelector(".mine-cur"), lblEl = pop.querySelector("label"), errEl = pop.querySelector("#mineAlertErr"), btns = pop.querySelectorAll("[data-ma]");
    pop.setAttribute("aria-label", T("Đặt cảnh báo giá nhanh"));
    if (curEl && curLast > 0) curEl.textContent = T("Giá hiện tại: {p}", { p: usd(curLast) });
    if (lblEl) { lblEl.firstChild.textContent = T("Giá cảnh báo (USD)"); lblEl.querySelector("input").value = rawVal; }
    if (errEl && errKey) errEl.textContent = T(errKey);
    if (btns[0]) btns[0].textContent = T("Tạo cảnh báo");
    if (btns[1]) btns[1].textContent = T("Huỷ");
    updatePrompt();
  }

  return { apply, canOverlay, openAlertBox, closeAlertBox, relabel, isAlertBoxOpen: () => !!(pop && !pop.hidden) };
})();
