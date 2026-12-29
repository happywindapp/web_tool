// Document Picture-in-Picture floating price window (max 12 watchlist coins + total P&L) and live tab title price updater.
const FloatingWin = (() => {
  const MAX_COINS = 12, STALE_MS = 90000;
  const e = s => Dom.esc(s ?? "");
  const supported = () => typeof globalThis.documentPictureInPicture === "object" && typeof globalThis.documentPictureInPicture?.requestWindow === "function";
  const throttle = TitleFmt.createThrottle(1000);
  let pipWin = null, unsubRaw = null, obs = null, staleTimer = 0, renders = 0, lastRenderAt = 0, inited = false, shape = "";
  const syms = () => pipWin ? Watch.all().slice(0, MAX_COINS) : [];

  function themeVars() {
    const cs = getComputedStyle(document.documentElement);
    const v = (k, d) => cs.getPropertyValue(k).trim() || d;
    return {
      bg: v("--bg", "#0f172a"), panel: v("--panel", "#1e293b"), ink: v("--ink", "#e2e8f0"),
      muted: v("--muted", "#94a3b8"), line: v("--line", "#334155"), acc: v("--acc", "#0ea5e9"),
      up: v("--up", "#22c55e"), down: v("--down", "#f87171"), warn: v("--warn", "#f59e0b"),
      uiK: v("--ui-k", "1"),
    };
  }

  function applyStyle() {
    if (!pipWin) return;
    const c = themeVars(), doc = pipWin.document;
    let st = doc.getElementById("pipStyle");
    if (!st) { st = doc.createElement("style"); st.id = "pipStyle"; doc.head.appendChild(st); }
    doc.title = T("Bảng giá Crypto nổi");
    st.textContent = `
      :root{color-scheme:${document.documentElement.dataset.theme === "light" ? "light" : "dark"}}
      *{box-sizing:border-box}
      body{margin:0;padding:8px;background:${c.bg};color:${c.ink};font:calc(12.5px * ${c.uiK})/1.35 system-ui,-apple-system,sans-serif;font-variant-numeric:tabular-nums}
      .hdr{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:0 2px 6px;border-bottom:1px solid ${c.line};font-size:calc(11.5px * ${c.uiK})}
      .hdr b{font-size:calc(12.5px * ${c.uiK})}
      .ts{color:${c.muted}}.ts.stale{color:${c.warn};font-weight:700}
      .rows{display:flex;flex-direction:column;margin-top:4px}
      .row{display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:center;width:100%;padding:5px 6px;border:0;border-bottom:1px solid color-mix(in srgb,${c.line} 55%,transparent);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:4px}
      .row:hover{background:${c.panel}}
      .sym{font-weight:700}
      .pr{font-weight:600;text-align:right}
      .pct{min-width:52px;text-align:right}
      .up{color:${c.up}}.down{color:${c.down}}.ref{color:${c.muted}}
      .pnl{margin-top:6px;padding:6px 8px;border:1px solid ${c.line};border-radius:6px;background:${c.panel};display:flex;justify-content:space-between;gap:8px;font-size:calc(12px * ${c.uiK})}
      .empty{color:${c.muted};padding:12px 4px;text-align:center}
    `;
  }

  function pnlHtml() {
    const opts = Board.getOpts();
    if (!opts.pos || !Holdings.any()) return "";
    const held = Object.entries(Holdings.entries()).filter(([, h]) => h.qty > 0).map(([s, h]) => ({ sym: s, qty: h.qty, cost: h.cost, price: Coins.row(s).last })).filter(x => x.price > 0);
    if (!held.length) return "";
    const s = Pnl.summary(held);
    const valTxt = Fmt.moneyBig(s.value);
    const pnlTxt = s.pnl != null ? `<b class="${Fmt.tone(s.pnl)}">${s.pnl >= 0 ? "+" : "-"}${e(Fmt.moneyBig(Math.abs(s.pnl)))} (${e(Fmt.pct(s.pnlPct))})</b>` : "";
    return `<div class="pnl"><span>${e(T("Vị thế"))}: <b>${e(valTxt)}</b></span>${pnlTxt}</div>`;
  }

  function draw(force = false) {
    if (!pipWin || pipWin.closed) { cleanup(); return; }
    if (!throttle.shouldRun(force)) return;
    const root = pipWin.document.getElementById("pipRoot");
    if (!root) return;
    const at = Live.status().at, now = Date.now(), stale = TitleFmt.isStale(at, now, STALE_MS);
    const tsText = at ? T("Cập nhật {t}", { t: new Date(at).toLocaleTimeString(I18n.lang, { hour12: false }) }) : T("Đang chờ giá…");
    const list = syms(), nextShape = I18n.lang + "|" + list.join();
    // Rebuild only when the coin list changes: replacing a button between press and release loses the click.
    if (nextShape !== shape) {
      shape = nextShape;
      root.innerHTML = `<div class="hdr"><b>★ ${e(T("Danh mục"))}</b><span class="ts"></span></div>`
        + (list.length ? `<div class="rows">${list.map(sym => `<button type="button" class="row" data-pip-coin="${e(sym)}"><span class="sym">${e(sym)}</span><span class="pr"></span><span class="pct"></span></button>`).join("")}</div>` : `<div class="empty">${e(T("Danh mục trống."))}</div>`)
        + `<div class="pnl-box"></div>`;
    }
    const put = (el, cls, text) => { el.className = cls; el.textContent = text; };
    put(root.querySelector(".ts"), stale ? "ts stale" : "ts", stale ? `${tsText} · ${T("giá cũ")}` : tsText);
    const prices = root.querySelectorAll(".pr"), pcts = root.querySelectorAll(".pct");
    list.forEach((sym, i) => {
      const r = Coins.row(sym), tone = Fmt.tone(r.pct);
      put(prices[i], `pr ${tone}`, Fmt.money(r.last) || "—");
      put(pcts[i], `pct ${tone}`, Fmt.pct(r.pct, 2) || "—");
    });
    root.querySelector(".pnl-box").innerHTML = pnlHtml();
    renders++; lastRenderAt = now;
  }

  function onPipClick(ev) {
    const b = ev.target.closest("[data-pip-coin]");
    if (b && CoinParse.isSymbol(b.dataset.pipCoin)) Board.select(b.dataset.pipCoin, false);
  }

  function cleanup() {
    if (unsubRaw) { unsubRaw(); unsubRaw = null; }
    if (obs) { obs.disconnect(); obs = null; }
    if (staleTimer) { clearInterval(staleTimer); staleTimer = 0; }
    if (pipWin) {
      const w = pipWin;
      pipWin = null;
      try { w.document.removeEventListener("click", onPipClick); } catch {}
      try { w.removeEventListener("pagehide", cleanup); } catch {}
      shape = "";
      Live.keepAwake(false);
      Board.syncLive();
    }
    throttle.reset();
  }

  async function open() {
    if (!supported()) return;
    if (pipWin && !pipWin.closed) { pipWin.focus(); return; }
    cleanup();
    let win;
    try { win = await globalThis.documentPictureInPicture.requestWindow({ width: 320, height: 420 }); }
    catch (err) { console.warn("FloatingWin.open fail", err && err.message); Controls.say("warn", "Không mở được cửa sổ nổi."); return; }
    pipWin = win;
    renders = 0; lastRenderAt = 0;
    const root = win.document.createElement("div");
    root.id = "pipRoot";
    win.document.body.innerHTML = "";
    win.document.body.appendChild(root);
    applyStyle();
    win.document.addEventListener("click", onPipClick);
    win.addEventListener("pagehide", cleanup);
    obs = new MutationObserver(() => { applyStyle(); draw(true); });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-ui-size", "style"] });
    Live.keepAwake(true);
    Board.syncLive();
    unsubRaw = Live.onRawTick(() => draw(false));
    staleTimer = setInterval(() => draw(true), 15000);
    draw(true);
  }

  function init() {
    const btn = $("pipBtn");
    if (btn) {
      btn.hidden = !supported();
      if (supported()) btn.onclick = open;
    }
    if (inited) return;
    inited = true;
    Watch.onChange(() => { if (pipWin) { Board.syncLive(); draw(true); } });
    Holdings.onChange(() => { if (pipWin) draw(true); });
    I18n.onChange(() => { if (pipWin) { applyStyle(); draw(true); } });
    addEventListener("pagehide", cleanup);
  }

  const refresh = (force = false) => { if (pipWin) draw(force); };
  const status = () => ({ supported: supported(), open: !!(pipWin && !pipWin.closed), rawSubs: Live.rawSubCount(), renders, lastRenderAt });

  return { init, open, syms, close: () => { const w = pipWin; cleanup(); if (w && !w.closed) w.close(); }, refresh, status, _supported: supported };
})();

const TitlePrice = (() => {
  const BASE_KEY = "Bảng giá Crypto & On-chain";
  const throttle = TitleFmt.createThrottle(1000);
  let inited = false;

  function render(force = false) {
    const base = T(BASE_KEY);
    if (!Board.getOpts().titlePrice) {
      if (document.title !== base) document.title = base;
      return;
    }
    if (!throttle.shouldRun(force)) return;
    const sym = Board.state().sel, r = Coins.row(sym);
    const priceText = r && r.last > 0 && Currency.active() === "VND" ? Fmt.big(Currency.conv(r.last)) + "₫" : "";
    const next = TitleFmt.formatTitle({ sym, last: r ? r.last : null, pct: r ? r.pct : null, priceText, baseTitle: base }, base);
    if (document.title !== next) document.title = next;
  }

  function init() {
    if (inited) return;
    inited = true;
    Live.onRawTick(() => render(false));
    I18n.onChange(() => render(true));
    render(true);
  }

  return { init, refresh: (force = true) => render(force) };
})();
