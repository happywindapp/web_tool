// Personal tools: 🔔 price alerts dialog + firing, 📅 watchlist event calendar, notes / own target block in the "Định giá" tab.
const PersonalUI = (() => {
  const TYPES = [["above", "Giá ≥"], ["below", "Giá ≤"], ["pctUp", "Tăng ≥ (%)"], ["pctDown", "Giảm ≥ (%)"]];
  // [type, label ({v} = the alert value), default value]; types without {v} take no value.
  const SIG = [["maUp", "Giá cắt lên MA {v}", 20], ["maDown", "Giá cắt xuống MA {v}", 20], ["rsiUp", "RSI 14 vượt lên {v}", 70], ["rsiDown", "RSI 14 xuống dưới {v}", 30],
    ["macdUp", "MACD cắt lên đường tín hiệu", 0], ["macdDown", "MACD cắt xuống đường tín hiệu", 0],
    ["planBuy", "Giá vào vùng mua hôm nay (tab Khuyến nghị)", 0], ["planStop", "Giá thủng dừng lỗ trung hạn (tab Khuyến nghị)", 0]];
  const CAL_MAX = 40, NEWS_MAX = 30;
  let soundOn = Prefs.get("alertSound", true) !== false;
  const e = s => Dom.esc(s ?? "");
  const dlg = () => $("toolDlg");
  const sigOf = t => SIG.find(x => x[0] === t);
  const typeLabel = t => T((TYPES.find(x => x[0] === t) || ["", t])[1]);
  const alertLabel = a => { const s = sigOf(a.type); return s ? T(s[1], { v: a.value }) : `${typeLabel(a.type)} ${Fmt.en(a.value, 2)}`; };

  // Two-tone chime via Web Audio API (offline, no external audio asset).
  function playBeep() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC(), now = ctx.currentTime;
      for (const [t, f] of [[0, 880], [0.11, 1175]]) {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = "sine"; osc.frequency.setValueAtTime(f, now + t);
        g.gain.setValueAtTime(0.0001, now + t);
        g.gain.exponentialRampToValueAtTime(0.14, now + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.12);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now + t); osc.stop(now + t + 0.13);
      }
      setTimeout(() => ctx.close().catch(() => {}), 400);
    } catch { /* audio blocked until user gesture */ }
  }
  function syncValue() {
    const s = sigOf($("alType").value), box = $("alVal");
    box.disabled = !!s && !s[1].includes("{v}");
    if (s) box.value = s[2] || "";
  }
  const dmy = s => /^\d{4}-\d{2}-\d{2}/.test(s || "") ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "";
  const canNotify = () => "Notification" in globalThis;
  const head = title => `<div class="dlg-head"><b>${e(title)}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`;

  function quickPills(sym) {
    const q = sym ? Board.state().quotes.get(sym.toUpperCase()) : null;
    const p = q && (q.last || q.ref);
    if (!p) return "";
    const r = v => Math.round(v * 100) / 100;
    const pills = [[T("Giá TT"), r(p), "above"], ["+3%", r(p * 1.03), "above"], ["-3%", r(p * 0.97), "below"]];
    if (q.ceil) pills.push([T("Trần"), r(q.ceil), "above"]);
    if (q.floor) pills.push([T("Sàn"), r(q.floor), "below"]);
    return `<div class="al-quick"><span class="muted">${e(T("Điền nhanh:"))}</span>`
      + pills.map(([l, v, tp]) => `<button type="button" data-x="qfill" data-v="${v}" data-tp="${tp}">${e(l)} (${Fmt.price(v)})</button>`).join("") + `</div>`;
  }

  function alertsHtml(sym) {
    const day = QuoteModel.vnDate(), list = Alerts.all();
    const perm = canNotify() && Notification.permission !== "granted"
      ? `<button data-x="perm">${e(T("Bật thông báo trình duyệt"))}</button>` : "";
    const fired = a => a.fired === day ? T("Đã báo hôm nay") : T("Đang chờ");
    const rows = list.map(a => `<tr><td><b>${e(a.sym)}</b></td><td>${e(alertLabel(a))}</td>`
      + `<td class="${a.fired === day ? "up" : "muted"}">${e(fired(a))}</td><td><button data-x="del" data-id="${e(a.id)}" title="${e(T("Xoá"))}">✕</button></td></tr>`).join("");
    return head("🔔 " + T("Cảnh báo giá & tín hiệu kỹ thuật"))
      + `<div class="cbar"><input type="text" id="alSym" value="${e(sym)}" placeholder="${e(T("Mã"))}" spellcheck="false" autocomplete="off">`
      + `<select id="alType"><optgroup label="${e(T("Giá"))}">${TYPES.map(([k, l]) => `<option value="${k}">${e(T(l))}</option>`).join("")}</optgroup>`
      + `<optgroup label="${e(T("Tín hiệu kỹ thuật (nến ngày)"))}">${SIG.map(([k, l]) => `<option value="${k}">${e(T(l, { v: "…" }))}</option>`).join("")}</optgroup></select>`
      + `<input type="number" id="alVal" step="any" placeholder="${e(T("Giá trị"))}"><button class="main" data-x="add">${e(T("Thêm"))}</button>${perm}`
      + `<label class="chk"><input type="checkbox" id="alSound"${soundOn ? " checked" : ""}>🔊 ${e(T("Âm thanh"))}</label>`
      + `<button type="button" data-x="testBeep" title="${e(T("Nghe thử âm báo"))}">🔊 ${e(T("Thử"))}</button></div>`
      + `<div id="alQuick">${quickPills(sym)}</div>`
      + `<p class="muted pad">${e(T("Giá tính bằng nghìn đồng. Chỉ báo khi trang này đang mở; mỗi cảnh báo báo tối đa 1 lần mỗi ngày; lưu trong trình duyệt này."))}</p>`
      + `<p class="muted pad">${e(T("Tín hiệu kỹ thuật: so giá khớp hiện tại với giá đóng cửa hôm qua trên nến ngày — báo khi giao cắt xảy ra trong phiên hôm nay (MA = kỳ bạn nhập, RSI = ngưỡng bạn nhập)."))}</p>`
      + (rows ? `<table class="dtable"><tbody>${rows}</tbody></table>` : `<p class="muted pad">${e(T("Chưa có cảnh báo nào."))}</p>`);
  }

  function openAlerts(sym = "") {
    dlg().dataset.kind = "alerts";
    dlg().innerHTML = alertsHtml(sym);
    if (!dlg().open) dlg().showModal();
    $("alVal").focus();
  }

  // Re-render the open alerts dialog, keeping the half-filled form.
  function refreshAlerts() {
    const v = { s: $("alSym")?.value || "", t: $("alType")?.value, n: $("alVal")?.value || "" };
    openAlerts(v.s);
    if (v.t) { $("alType").value = v.t; syncValue(); }
    $("alVal").value = v.n;
  }

  // Unsaved note text / target of the ticker on screen (null when the block belongs to another ticker).
  const noteDraft = sym => { const box = document.querySelector(".notes[data-sym]"); return box && box.dataset.sym === sym ? { t: $("noteText").value, g: $("noteTarget").value } : null; };
  const restoreDraft = d => { if (d && $("noteText")) { $("noteText").value = d.t; $("noteTarget").value = d.g; } };

  async function openCalendar() {
    const syms = Watch.all().slice(0, CAL_MAX), my = (openCalendar.seq = (openCalendar.seq || 0) + 1);
    dlg().dataset.kind = "calendar";
    dlg().innerHTML = head("📅 " + T("Lịch sự kiện danh mục")) + `<p class="muted pad">${e(T("Đang tải sự kiện của {n} mã…", { n: syms.length }))}</p>`;
    if (!dlg().open) dlg().showModal();
    const today = new Date(Date.now() + 7 * 3600e3 - 3 * 86400e3).toISOString().slice(0, 10), rows = [];
    let next = 0;
    const worker = async () => {
      while (next < syms.length) {
        const s = syms[next++];
        try { for (const x of await Finfo.events(s, I18n.lang)) if ((x.effectiveDate || "") >= today) rows.push({ ...x, sym: s }); }
        catch (err) { console.warn("PersonalUI.openCalendar - get events fail", s, err); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (my !== openCalendar.seq || dlg().dataset.kind !== "calendar") return;
    rows.sort((a, b) => String(a.effectiveDate).localeCompare(String(b.effectiveDate)));
    dlg().innerHTML = head("📅 " + T("Lịch sự kiện danh mục"))
      + `<p class="muted pad">${e(T("Sự kiện có ngày GDKHQ / hiệu lực từ 3 ngày trước trở đi của các mã trong ★ Danh mục (tối đa {n} mã).", { n: CAL_MAX }))}</p>`
      + (rows.length ? `<table class="dtable"><thead><tr><th>${e(T("GDKHQ"))}</th><th>${e(T("Mã"))}</th><th>${e(T("Sự kiện"))}</th><th>${e(T("Thực hiện"))}</th></tr></thead><tbody>`
        + rows.map(x => {
          const pos = typeof Portfolio !== "undefined" ? Portfolio.get(x.sym) : null;
          const div = pos ? PortfolioMath.dividendCash(pos.qty, x) : null;
          const divNote = div ? `<div class="up">${e(T("Ước tính nhận ~{v} (sau thuế 5%, trên {q} CP)", { v: Portfolio.fmtVnd(div.netVnd), q: Fmt.en(pos.qty) }))}</div>` : "";
          return `<tr data-sym="${e(x.sym)}"><td>${dmy(x.effectiveDate)}</td><td><b>${e(x.sym)}</b></td><td>${e(x.typeDesc)}${x.note ? `<div class="muted">${e(x.note)}</div>` : ""}${divNote}</td><td>${dmy(x.actualDate)}</td></tr>`;
        }).join("")
        + `</tbody></table>` : `<p class="muted pad">${e(T("Không có sự kiện sắp tới."))}</p>`);
  }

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

  // Fired alerts → status line + optional sound chime + browser notification when allowed.
  function onHits(hits, quotes) {
    if (hits.length && soundOn) playBeep();
    for (const a of hits) {
      const q = quotes.get(a.sym), msg = T("🔔 {s}: {c} — giá {p} ({pct})", { s: a.sym, c: alertLabel(a), p: Fmt.price(q.last), pct: Fmt.pct(q, q.pct) });
      Controls.say("warn", msg);
      if (canNotify() && Notification.permission === "granted") { try { new Notification(T("Cảnh báo giá"), { body: msg, tag: a.id }); } catch { /* some mobile browsers only allow service-worker notifications */ } }
    }
    if (hits.length && dlg().open && dlg().dataset.kind === "alerts") refreshAlerts();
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
    $("alertsBtn").onclick = () => openAlerts(Board.state().sel);
    $("calBtn").onclick = openCalendar;
    const nb = $("newsBtn");
    if (nb) nb.onclick = openWatchNews;
    dlg().addEventListener("click", ev => {
      const b = ev.target.closest("button[data-x]"), tr = ev.target.closest("tr[data-sym]"), wn = ev.target.closest("button.wn-sym");
      if (wn && dlg().dataset.kind === "watchNews") { dlg().close(); Board.selectAny(wn.dataset.sym); return; }
      if (!b) { if (tr && dlg().dataset.kind === "calendar") { dlg().close(); Board.selectAny(tr.dataset.sym); } return; }
      const x = b.dataset.x;
      if (x === "close") dlg().close();
      if (x === "perm") Notification.requestPermission().then(refreshAlerts);
      if (x === "testBeep") playBeep();
      if (x === "qfill") { $("alType").value = b.dataset.tp; syncValue(); $("alVal").value = b.dataset.v; $("alVal").focus(); }
      if (x === "del") { Alerts.remove(b.dataset.id); refreshAlerts(); }
      if (x === "add") {
        const sym = String($("alSym").value || "").trim().toUpperCase(), type = $("alType").value, v = $("alVal").disabled ? 0 : parseFloat($("alVal").value);
        if (!Alerts.add(sym, type, v)) { Controls.say("bad", "Nhập mã đang niêm yết (không dùng chỉ số) và giá trị hợp lệ cho cảnh báo (kỳ MA 2–250, ngưỡng RSI 1–99)."); return; }
        openAlerts(sym);
        $("alType").value = type; syncValue();
      }
    });
    dlg().addEventListener("input", ev => {
      if (ev.target.id === "alSym" && $("alQuick")) $("alQuick").innerHTML = quickPills(ev.target.value);
    });
    dlg().addEventListener("change", ev => {
      if (ev.target.id === "alType") syncValue();
      if (ev.target.id === "alSound") { soundOn = ev.target.checked; Prefs.set("alertSound", soundOn); }
    });
    const label = () => { const n = Alerts.all().length; $("alertsBtn").textContent = "🔔 " + T("Cảnh báo") + (n ? ` (${n})` : ""); };
    Alerts.onChange(label);
    I18n.onChange(label);
    label();
  }

  return { init, openAlerts, openCalendar, openWatchNews, onHits, notesHtml, noteDraft, restoreDraft };
})();
