// Personal tools: 📰 watchlist news, notes / own target block in the "Định giá" tab.
const PersonalUI = (() => {
  const NEWS_MAX = 30;
  const e = s => Dom.esc(s ?? "");
  const dlg = () => $("toolDlg");
  const dmy = s => /^\d{4}-\d{2}-\d{2}/.test(s || "") ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "";
  const head = title => `<div class="dlg-head"><b>${e(title)}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`;

  // Unsaved note text / target of the ticker on screen (null when the block belongs to another ticker).
  const noteDraft = sym => { const box = document.querySelector(".notes[data-sym]"); return box && box.dataset.sym === sym ? { t: $("noteText").value, g: $("noteTarget").value } : null; };
  const restoreDraft = d => { if (d && $("noteText")) { $("noteText").value = d.t; $("noteTarget").value = d.g; } };

  async function openWatchNews() {
    const syms = Watch.all().slice(0, NEWS_MAX), my = (openWatchNews.seq = (openWatchNews.seq || 0) + 1);
    dlg().dataset.kind = "watchNews";
    dlg().innerHTML = head("📰 " + T("Tin tức danh mục")) + `<p class="muted pad">${e(T("Đang tải tin mới của {n} mã…", { n: syms.length }))}</p>`;
    if (!dlg().open) dlg().showModal();
    const items = [];
    let next = 0;
    const worker = async () => {
      while (next < syms.length) {
        const s = syms[next++];
        try { const r = await Finfo.news(s, 1, 5); for (const n of r.data) items.push({ ...n, sym: s }); }
        catch (err) { console.warn("PersonalUI.openWatchNews - get news fail", s, err); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (my !== openWatchNews.seq || dlg().dataset.kind !== "watchNews") return;
    items.sort((a, b) => `${b.newsDate || ""} ${b.newsTime || ""}`.localeCompare(`${a.newsDate || ""} ${a.newsTime || ""}`));
    const seen = new Set(), uniq = [];
    for (const n of items) {
      const k = n.newsUrl || n.dstockUrl || n.newsTitle;
      if (!k || seen.has(k)) continue;
      seen.add(k); uniq.push(n);
      if (uniq.length >= 50) break;
    }
    const body = uniq.length ? uniq.map(n => {
      const u = TabHtml.url(n.newsUrl || n.dstockUrl);
      const title = u ? `<a href="${e(u)}" target="_blank" rel="noopener noreferrer">${e(String(n.newsTitle || "").trim())}</a>` : e(String(n.newsTitle || "").trim());
      return `<article class="nitem"><button type="button" class="badge wn-sym" data-sym="${e(n.sym)}">${e(n.sym)}</button> <b>${title}</b>`
        + `<div class="muted">${e(n.newsSource)} · ${dmy(n.newsDate)} ${e(String(n.newsTime || "").slice(0, 5))}</div>`
        + (n.newsAbstract ? `<p>${e(String(n.newsAbstract).trim())}</p>` : "") + `</article>`;
    }).join("") : `<p class="muted pad">${e(T("Chưa có tin tức cho danh mục này."))}</p>`;
    dlg().innerHTML = head("📰 " + T("Tin tức danh mục"))
      + `<p class="muted pad">${e(T("Tin mới nhất của các mã trong ★ Danh mục (tối đa {n} mã). Nguồn: VNDirect (tiếng Việt).", { n: NEWS_MAX }))}</p>${body}`;
  }

  function notesHtml(sym, price) {
    const n = Notes.get(sym), up = AlertRule.upside(n.target, price);
    return `<div class="dsec"><b>${e(T("Ghi chú & giá mục tiêu của bạn"))}</b></div><div class="notes pad" data-sym="${e(sym)}">`
      + `<label>${e(T("Giá mục tiêu (nghìn đồng)"))} <input type="number" step="any" id="noteTarget" value="${n.target ?? ""}"></label>`
      + (up != null ? ` <b class="${up > 0 ? "up" : "down"}">${Fmt.signed(up, 1)}%</b>` : "")
      + `<textarea id="noteText" rows="3" maxlength="2000" placeholder="${e(T("Luận điểm đầu tư, điều kiện mua/bán… (lưu trong trình duyệt này)"))}">${e(n.text)}</textarea>`
      + `<button data-act="saveNote">${e(T("Lưu ghi chú"))}</button></div>`;
  }

  function init() {
    const nb = $("newsBtn");
    if (nb) nb.onclick = openWatchNews;
    dlg().addEventListener("click", ev => {
      const b = ev.target.closest("button[data-x]"), wn = ev.target.closest("button.wn-sym");
      if (wn && dlg().dataset.kind === "watchNews") { dlg().close(); Board.selectAny(wn.dataset.sym); return; }
      if (!b) return;
      if (b.dataset.x === "close") dlg().close();
    });
  }

  return { init, openWatchNews, notesHtml, noteDraft, restoreDraft };
})();
