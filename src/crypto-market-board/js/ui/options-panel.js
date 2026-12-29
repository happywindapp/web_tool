// Deribit BTC/ETH Options panel inside the Futures tab (mode "options"): DVOL, P/C ratios, total OI, implied move, expiry table, strike OI chart.
const OptionsPanel = (() => {
  const REFRESH_MS = 120e3;
  const e = s => Dom.esc(s ?? "");
  const card = (l, v, sub = "", cls = "") => `<div class="card"><span>${e(l)}</span><b class="${cls}">${e(v)}</b>${sub ? `<em class="muted">${e(sub)}</em>` : ""}</div>`;
  const fresh = () => ({ book: null, dvol: null, errBook: null, errDvol: null, loading: false, at: 0, ver: 0 });
  const store = { BTC: fresh(), ETH: fresh() };
  let cur = "BTC", selectedExp = "", host = null, active = false, timer = 0, gen = 0, lastKey = "", visBound = false;

  const expDate = ms => new Date(ms).toISOString().slice(0, 10);
  const fmtPc = v => v == null || !Number.isFinite(v) ? "—" : Fmt.en(v, 2);
  const fmtDays = d => d < 1 ? T("{h} giờ", { h: Math.max(0, Math.round(d * 24)) }) : T("{d} ngày", { d: Math.round(d) });

  function clearTimer() { if (timer) { clearInterval(timer); timer = 0; } }

  function onVis() {
    if (!active) { clearTimer(); return; }
    if (document.hidden) clearTimer();
    else {
      if (Date.now() - store[cur].at >= REFRESH_MS) load(cur, false);
      startTimer();
    }
  }

  function bindVis() {
    if (visBound) return;
    visBound = true;
    document.addEventListener("visibilitychange", onVis);
  }

  function startTimer() {
    clearTimer();
    if (!active || document.hidden) return;
    timer = setInterval(() => { if (active && !document.hidden) load(cur, false); }, REFRESH_MS);
  }

  function renderKey() {
    const s = store[cur];
    return `${cur}|${selectedExp}|${s.ver}|${s.loading ? 1 : 0}|${I18n.lang}|${Currency.active()}|${Currency.rate()}`;
  }

  async function load(c, force = false) {
    const s = store[c], my = gen;
    if (s.loading && !force) return;
    s.loading = true;
    if (force) { s.errBook = null; s.errDvol = null; }
    s.ver++;
    if (active && c === cur) render(host, true);
    const [bRes, dRes] = await Promise.allSettled([DeribitOptions.book(c, force), DeribitOptions.dvol(c)]);
    if (my !== gen) return;
    s.loading = false;
    if (bRes.status === "fulfilled") { s.at = Date.now(); s.book = OptionsMath.analyzeBook(bRes.value, Date.now(), c); s.errBook = null; }
    else { s.errBook = bRes.reason || new Error("book fail"); console.warn("OptionsPanel.load - book fail", c, s.errBook.message); }
    if (dRes.status === "fulfilled") { s.dvol = OptionsMath.analyzeDvol(dRes.value); s.errDvol = null; }
    else { s.errDvol = dRes.reason || new Error("dvol fail"); console.warn("OptionsPanel.load - dvol fail", c, s.errDvol.message); }
    if (c === cur && s.book) {
      if (!s.book.expiries.some(x => x.expiry === selectedExp)) {
        selectedExp = (s.book.nearest7d && s.book.nearest7d.expiry) || (s.book.expiries[0] && s.book.expiries[0].expiry) || "";
      }
    }
    s.ver++;
    if (active && c === cur) render(host, true);
  }

  function strikeSvg(ex) {
    const rows = ex.strikes.filter(s => s.callOI > 0 || s.putOI > 0);
    if (!rows.length) return `<p class="muted pad">${e(T("Kỳ đáo hạn này chưa có hợp đồng mở (OI = 0)."))}</p>`;
    const W = 760, H = 220, padL = 46, padR = 16, padT = 26, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxOI = Math.max(...rows.map(r => Math.max(r.callOI, r.putOI)), 1);
    const step = plotW / rows.length, bw = Math.max(2, Math.min(12, step * 0.42));
    const idxX = i => padL + (i + 0.5) * step;
    const valY = v => padT + plotH - (v / maxOI) * plotH;
    const strikeToX = k => {
      if (k <= rows[0].strike) return idxX(0);
      if (k >= rows[rows.length - 1].strike) return idxX(rows.length - 1);
      for (let i = 0; i < rows.length - 1; i++) {
        const a = rows[i].strike, b = rows[i + 1].strike;
        if (k >= a && k <= b) return idxX(i) + ((k - a) / (b - a)) * step;
      }
      return idxX(0);
    };
    const labelEvery = Math.max(1, Math.ceil(rows.length / 10));
    const bars = rows.map((r, i) => {
      const cx = idxX(i), hc = (r.callOI / maxOI) * plotH, hp = (r.putOI / maxOI) * plotH;
      const tip = `${Fmt.en(r.strike, 0)} · Call ${Fmt.en(r.callOI, 1)} · Put ${Fmt.en(r.putOI, 1)}`;
      return `<g><title>${e(tip)}</title>`
        + `<rect x="${(cx - bw - 0.5).toFixed(1)}" y="${(padT + plotH - hp).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(hp, 0).toFixed(1)}" fill="var(--down)" opacity="0.85"/>`
        + `<rect x="${(cx + 0.5).toFixed(1)}" y="${(padT + plotH - hc).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(hc, 0).toFixed(1)}" fill="var(--up)" opacity="0.85"/>`
        + (i % labelEvery === 0 ? `<text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" class="opt-ax">${e(Fmt.big(r.strike))}</text>` : "")
        + `</g>`;
    }).join("");
    const spotX = ex.underlying > 0 ? strikeToX(ex.underlying) : null;
    const mpX = ex.maxPain != null ? strikeToX(ex.maxPain) : null;
    const closeLabels = spotX != null && mpX != null && Math.abs(spotX - mpX) < 95;
    const spotLine = spotX != null ? (() => {
      const anchor = closeLabels && spotX <= mpX ? "end" : closeLabels ? "start" : "middle";
      const tx = anchor === "end" ? spotX - 4 : anchor === "start" ? spotX + 4 : Math.min(W - 44, Math.max(padL + 26, spotX));
      return `<line x1="${spotX.toFixed(1)}" y1="${padT - 8}" x2="${spotX.toFixed(1)}" y2="${padT + plotH}" stroke="var(--acc)" stroke-width="1.6" stroke-dasharray="4 3"/>`
        + `<text x="${tx.toFixed(1)}" y="14" text-anchor="${anchor}" class="opt-mk-spot">${e(T("Giá {p}", { p: Fmt.big(ex.underlying) }))}</text>`;
    })() : "";
    const mpLine = mpX != null ? (() => {
      const anchor = closeLabels && mpX < spotX ? "end" : closeLabels ? "start" : "middle";
      const tx = anchor === "end" ? mpX - 4 : anchor === "start" ? mpX + 4 : Math.min(W - 44, Math.max(padL + 30, mpX));
      return `<line x1="${mpX.toFixed(1)}" y1="${padT - 2}" x2="${mpX.toFixed(1)}" y2="${padT + plotH}" stroke="var(--ref)" stroke-width="1.6" stroke-dasharray="2 2"/>`
        + `<text x="${tx.toFixed(1)}" y="${padT + 10}" text-anchor="${anchor}" class="opt-mk-mp">${e(T("Max pain {p}", { p: Fmt.big(ex.maxPain) }))}</text>`;
    })() : "";
    const yTicks = [0, 0.5, 1].map(f => {
      const y = valY(maxOI * f);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-opacity="0.4"/>`
        + `<text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="opt-ax">${e(Fmt.big(maxOI * f))}</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}" class="opt-svg opt-chart-desk" role="img" aria-label="${e(T("Biểu đồ OI theo giá thực hiện"))}">${yTicks}${bars}${spotLine}${mpLine}</svg>`;
  }

  function strikeList(ex) {
    const rows = ex.strikes.filter(s => s.callOI > 0 || s.putOI > 0);
    if (!rows.length) return `<p class="muted pad">${e(T("Kỳ đáo hạn này chưa có hợp đồng mở (OI = 0)."))}</p>`;
    const maxOI = Math.max(...rows.map(r => Math.max(r.callOI, r.putOI)), 1);
    let spotIdx = -1, minDiff = Infinity;
    if (ex.underlying > 0) rows.forEach((r, i) => { const d = Math.abs(r.strike - ex.underlying); if (d < minDiff) { minDiff = d; spotIdx = i; } });
    return `<div class="opt-strikes opt-chart-mob" data-i18n-skip>`
      + rows.map((r, i) => {
        const pw = (r.putOI / maxOI * 100).toFixed(1), cw = (r.callOI / maxOI * 100).toFixed(1);
        const badges = (i === spotIdx ? ` <span class="badge opt-b-spot">${e(T("Gần giá"))}</span>` : "")
          + (ex.maxPain != null && r.strike === ex.maxPain ? ` <span class="badge opt-b-mp">${e(T("Max pain"))}</span>` : "");
        return `<div class="opt-srow${ex.maxPain === r.strike ? " is-mp" : ""}">`
          + `<div class="opt-sbar put"><span class="muted">${e(Fmt.big(r.putOI))}</span><i style="width:${pw}%"></i></div>`
          + `<div class="opt-sk"><b>${e(Fmt.en(r.strike, 0))}</b>${badges}</div>`
          + `<div class="opt-sbar call"><i style="width:${cw}%"></i><span class="muted">${e(Fmt.big(r.callOI))}</span></div>`
          + `</div>`;
      }).join("")
      + `</div>`;
  }

  function html() {
    const s = store[cur], b = s.book, d = s.dvol;
    const head = `<div class="opt-bar"><div class="seg" role="group" aria-label="${e(T("Chọn tài sản"))}">`
      + `<button data-opt-act="cur" data-v="BTC" class="${cur === "BTC" ? "on" : ""}">BTC</button>`
      + `<button data-opt-act="cur" data-v="ETH" class="${cur === "ETH" ? "on" : ""}">ETH</button></div>`
      + `<span class="muted opt-meta">${s.at ? e(T("Cập nhật {t}", { t: new Date(s.at).toLocaleTimeString(I18n.lang, { hour12: false }) })) : ""}</span>`
      + `<button data-opt-act="retry" class="opt-refresh" title="${e(T("Tải lại"))}">↻ ${e(T("Tải lại"))}</button></div>`;
    if (!b && s.errBook) {
      return `<div data-fm="opt">${head}<div class="errbox">${e(T("Không tải được dữ liệu quyền chọn Deribit."))}<button data-opt-act="retry">${e(T("Thử lại"))}</button></div></div>`;
    }
    if (!b) {
      return `<div data-fm="opt">${head}<p class="muted pad">${e(T("Đang tải dữ liệu quyền chọn Deribit…"))}</p></div>`;
    }
    const n7 = b.nearest7d;
    const dvolSub = d ? T("Phân vị 365 ngày: {p}% · {lo}–{hi}", { p: Fmt.en(d.percentile, 0), lo: Fmt.en(d.min, 1), hi: Fmt.en(d.max, 1) })
      : s.errDvol ? T("Lỗi tải DVOL") : T("Đang tải DVOL…");
    const cards = `<div class="cards opt-cards">`
      + card("DVOL", d ? Fmt.en(d.current, 2) : "—", dvolSub)
      + card(T("Put / Call (OI)"), fmtPc(b.pcOi), T("Theo KL 24h: {v}", { v: fmtPc(b.pcVol) }))
      + card(T("Tổng OI (USD)"), b.totalOiUsd > 0 ? Fmt.moneyBig(b.totalOiUsd) : "—", `${Fmt.big(b.totalOI)} ${cur}`)
      + card(T("Biên độ ngụ ý (≥ 7 ngày)"), n7 && n7.movePct != null ? `±${Fmt.en(n7.movePct, 1)}%` : "—", n7 ? T("{exp} · IV {iv}%", { exp: n7.expiry, iv: Fmt.en(n7.iv, 1) }) : "—")
      + `</div>`;
    const staleHtml = s.errBook || (d && s.errDvol) ? `<div class="errbox opt-stale">${e(T("Không tải được số mới từ Deribit, đang hiện số cũ."))}<button data-opt-act="retry">${e(T("Thử lại"))}</button></div>` : "";
    const dvolErrHtml = !d && s.errDvol ? `<div class="errbox">${e(T("Không tải được chỉ số DVOL Deribit."))}<button data-opt-act="retry">${e(T("Thử lại"))}</button></div>` : "";
    const tbl = `<div class="opt-tbl-wrap"><table class="dtable opt-tbl"><thead><tr>`
      + `<th>${e(T("Đáo hạn (08:00 UTC)"))}</th><th>${e(T("OI (USD)"))}</th><th>P/C</th><th>Max pain</th><th>${e(T("Cách giá"))}</th><th>IV</th>`
      + `</tr></thead><tbody>`
      + b.expiries.map(x => `<tr data-opt-exp="${e(x.expiry)}" class="${x.expiry === selectedExp ? "sel" : ""}">`
        + `<td><b>${e(x.expiry)}</b> <span class="muted">${e(expDate(x.expiryMs))} · ${e(fmtDays(x.daysLeft))}</span></td>`
        + `<td>${x.oiUsd > 0 ? e(Fmt.moneyBig(x.oiUsd)) : "—"}</td>`
        + `<td>${e(fmtPc(x.pcOi))}</td>`
        + `<td>${x.maxPain != null ? `<b>${e(Fmt.en(x.maxPain, 0))}</b>` : "—"}</td>`
        + `<td class="${x.distPct != null ? Fmt.tone(x.distPct) : "muted"}">${x.distPct != null ? e(Fmt.pct(x.distPct, 1)) : "—"}</td>`
        + `<td>${x.iv != null ? e(Fmt.en(x.iv, 1) + "%") : "—"}</td></tr>`).join("")
      + `</tbody></table></div>`;
    const sel = b.expiries.find(x => x.expiry === selectedExp) || b.expiries[0];
    const chartHtml = sel ? `<div class="opt-detail"><div class="dsec"><b>${e(T("OI theo giá thực hiện — {exp}", { exp: sel.expiry }))}</b>`
      + `<span class="opt-leg"><i class="dot put"></i>Put (${e(Fmt.big(sel.putOI))}) <i class="dot call"></i>Call (${e(Fmt.big(sel.callOI))})</span>`
      + (sel.underlying > 0 ? `<span class="muted">${e(T("Giá cơ sở: {p}", { p: Fmt.money(sel.underlying) }))}</span>` : "")
      + (sel.maxPain != null ? `<span class="ref">Max pain: ${e(Fmt.en(sel.maxPain, 0))}</span>` : `<span class="muted">Max pain: —</span>`)
      + `</div>${strikeSvg(sel)}${strikeList(sel)}</div>` : "";
    const skipNote = b.skipped > 0 ? ` ${T("Đã bỏ qua {n} mã tên lạ.", { n: b.skipped })}` : "";
    const note = `<p class="sc-note">${e(T("Dữ liệu chỉ từ Deribit (không đại diện toàn thị trường). Max pain là thống kê vị thế mở, không phải dự báo giá. Quyền chọn SOL nằm ở nhóm USDC, ngoài phạm vi."))}${e(skipNote)}</p>`;
    return `<div data-fm="opt">${head}${staleHtml}${dvolErrHtml}${cards}${tbl}${chartHtml}${note}</div>`;
  }

  function render(box, force = false) {
    if (!box) return;
    host = box;
    bindVis();
    if (!active) { active = true; startTimer(); }
    if (!store[cur].book && !store[cur].errBook && !store[cur].loading) { load(cur, false); return; }
    const k = renderKey();
    if (!force && k === lastKey && box.querySelector(".opt-bar")) return;
    const scroller = $("boardBox"), topMain = scroller ? scroller.scrollTop : 0;
    const oldList = box.querySelector(".opt-strikes"), topList = oldList ? oldList.scrollTop : 0;
    const oldTbl = box.querySelector(".opt-tbl-wrap"), leftTbl = oldTbl ? oldTbl.scrollLeft : 0;
    lastKey = k;
    box.innerHTML = html();
    if (scroller) scroller.scrollTop = topMain;
    const newList = box.querySelector(".opt-strikes"); if (newList) newList.scrollTop = topList;
    const newTbl = box.querySelector(".opt-tbl-wrap"); if (newTbl) newTbl.scrollLeft = leftTbl;
  }

  function act(el) {
    const a = el.closest("[data-opt-act]");
    if (a) {
      const k = a.dataset.optAct;
      if (k === "cur") {
        const next = a.dataset.v === "ETH" ? "ETH" : "BTC";
        if (next !== cur) {
          cur = next;
          selectedExp = "";
          const b = store[cur].book;
          if (b) selectedExp = (b.nearest7d && b.nearest7d.expiry) || (b.expiries[0] && b.expiries[0].expiry) || "";
          if (!b || Date.now() - store[cur].at >= REFRESH_MS) load(cur, false);
          else render(host, true);
        }
        return true;
      }
      if (k === "retry") { load(cur, true); return true; }
    }
    const tr = el.closest("[data-opt-exp]");
    if (tr) { selectedExp = tr.dataset.optExp; render(host, true); return true; }
    return false;
  }

  function onLeave() {
    active = false;
    gen++;
    store.BTC.loading = false;
    store.ETH.loading = false;
    clearTimer();
    lastKey = "";
  }

  return { render, act, onLeave, _timerActive: () => timer !== 0 };
})();
