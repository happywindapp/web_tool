// "Tin tức" detail tab: per-coin filtered news + full market crypto feed (Tree News) + Binance announcements.
const NewsView = (() => {
  let sym = "", mode = "coin", seq = 0, wired = false;
  const e = s => Dom.esc(s ?? "");

  function ago(ms) {
    if (!(ms > 0)) return "";
    const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 60) return T("{n}s trước", { n: diff });
    if (diff < 3600) return T("{n}p trước", { n: Math.floor(diff / 60) });
    if (diff < 86400) return T("{n}h trước", { n: Math.floor(diff / 3600) });
    return Fmt.date(ms);
  }

  function itemHtml(x) {
    const title = x.url ? `<a href="${e(x.url)}" target="_blank" rel="noopener noreferrer">${e(x.title)} ↗</a>` : `<span>${e(x.title)}</span>`;
    const tags = (x.coins || []).map(c => `<button class="rchip" data-coin="${e(c)}">${e(c)}</button>`).join("");
    return `<li class="nw-item"><div class="nw-t">${title}</div><div class="nw-m"><span class="badge">${e(x.source || "News")}</span><span class="muted">${e(ago(x.time))}</span>${tags}</div></li>`;
  }

  async function render() {
    const el = $("dNews"); if (!el) return;
    const my = ++seq, name = Coins.name(sym);
    const seg = `<div class="dsec"><b>📰 ${e(T("Tin tức"))}</b><span class="seg">`
      + `<button data-nm="coin"${mode === "coin" ? ' class="on"' : ""}>${e(sym)}</button>`
      + `<button data-nm="all"${mode === "all" ? ' class="on"' : ""}>${e(T("Thị trường"))}</button>`
      + `<button data-nm="binance"${mode === "binance" ? ' class="on"' : ""}>Binance</button></span></div>`;
    el.innerHTML = seg + `<p class="pad muted">${e(T("Đang tải tin tức…"))}</p>`;
    try {
      const list = mode === "binance" ? await NewsClient.binance() : await NewsClient.market();
      if (my !== seq) return;
      const shown = mode === "coin" ? NewsClient.filterCoin(list, sym, name) : list;
      el.innerHTML = seg + (shown.length ? `<ul class="nw-list">${shown.slice(0, 40).map(itemHtml).join("")}</ul>`
        : `<p class="pad muted">${e(T("Chưa có tin gần đây nhắc tới {s}. Thử chuyển sang mục Thị trường.", { s: sym }))}</p>`)
        + `<p class="sc-note">${e(T("Nguồn: Tree News & Thông báo Binance (chỉ đọc, mở liên kết ngoài ở tab mới)."))}</p>`;
    } catch (err) {
      if (my !== seq) return;
      console.warn("NewsView.render - fail", mode, err.message);
      el.innerHTML = seg + `<div class="errbox">${e(T("Không tải được tin tức lúc này."))} <button data-nm="${e(mode)}">${e(T("Thử lại"))}</button></div>`;
    }
  }

  function wire() {
    if (wired) return; wired = true;
    $("dNews").addEventListener("click", ev => {
      const b = ev.target.closest("[data-nm]");
      if (b) { mode = b.dataset.nm; render(); }
    });
  }

  function open(s) { wire(); sym = s; render(); }
  function close() { seq++; }

  return { open, close };
})();
