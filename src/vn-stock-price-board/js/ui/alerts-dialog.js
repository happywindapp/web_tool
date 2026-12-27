// 🔔 alerts dialog: add form (one ticker or every holding), list with status, log of fired alerts; plus the sound and notification when alerts fire.
const AlertsUI = (() => {
  // [group, [[type, label ({v} = the alert value), default value]…]]; types without {v} take no value.
  const GROUPS = [
    ["Giá", [["above", "Giá ≥ {v}", ""], ["below", "Giá ≤ {v}", ""], ["pctUp", "Tăng ≥ {v}%", ""], ["pctDown", "Giảm ≥ {v}%", ""], ["ceilHit", "Giá chạm trần", 0], ["floorHit", "Giá chạm sàn", 0], ["trail", "Giảm ≥ {v}% từ đỉnh kể từ ngày đặt", 7]]],
    ["Khối lượng & quyền", [["volSpike", "KL hôm nay ≥ {v} lần TB 20 phiên", 2], ["exDate", "Còn ≤ {v} phiên tới ngày GDKHQ", 3]]],
    ["Vị thế của bạn", [["posLoss", "Vị thế lỗ ≥ {v}%", 7], ["posGain", "Vị thế lãi ≥ {v}%", 20]]],
    ["Tín hiệu kỹ thuật (nến ngày)", [["maUp", "Giá cắt lên MA {v}", 20], ["maDown", "Giá cắt xuống MA {v}", 20], ["rsiUp", "RSI 14 vượt lên {v}", 70], ["rsiDown", "RSI 14 xuống dưới {v}", 30],
      ["macdUp", "MACD cắt lên đường tín hiệu", 0], ["macdDown", "MACD cắt xuống đường tín hiệu", 0],
      ["planBuy", "Giá vào vùng mua hôm nay (tab Khuyến nghị)", 0], ["planStop", "Giá thủng dừng lỗ trung hạn (tab Khuyến nghị)", 0]]],
  ];
  const DEFS = new Map(GROUPS.flatMap(g => g[1]).map(d => [d[0], d])), SHOWN = 6;
  let soundOn = Prefs.get("alertSound", true) !== false, logOpen = false;
  const e = s => Dom.esc(s ?? ""), dlg = () => $("toolDlg"), isOpen = () => dlg().open && dlg().dataset.kind === "alerts";
  const takesValue = t => DEFS.get(t)[1].includes("{v}"), needsTicker = t => t === "above" || t === "below";
  const canNotify = () => "Notification" in globalThis;
  const price = v => String(Math.round(v * 100) / 100);
  const names = syms => syms.slice(0, SHOWN).join(", ") + (syms.length > SHOWN ? ` +${syms.length - SHOWN}` : "");

  function label(a) {
    if (a.exDate) return a.exDays ? T("Còn {n} phiên tới ngày GDKHQ {d}", { n: a.exDays, d: TradeInput.dmy(a.exDate) }) : T("Hôm nay là ngày GDKHQ");
    return T(DEFS.get(a.type)[1], { v: needsTicker(a.type) ? Fmt.priceFor(a.sym, a.value) : price(Math.abs(a.value)) });
  }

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

  function syncForm(keepValue = false) {
    const all = $("alAll").checked, type = $("alType"), box = $("alVal");
    $("alSym").disabled = all;
    for (const o of type.options) o.disabled = all && needsTicker(o.value);
    if (all && needsTicker(type.value)) type.value = "posLoss";
    box.disabled = !takesValue(type.value);
    if (!keepValue) box.value = DEFS.get(type.value)[2] || "";
    $("alQuick").innerHTML = all ? "" : quickPills($("alSym").value);
  }

  function quickPills(sym) {
    const q = sym ? Board.state().quotes.get(sym.toUpperCase()) : null;
    const p = q && (q.last || q.ref);
    if (!p) return "";
    const k = q.bond ? 1000 : 100, r = v => Math.round(v * k) / k;
    const pills = [[T("Giá TT"), r(p), "above"], ["+3%", r(p * 1.03), "above"], ["-3%", r(p * 0.97), "below"]];
    if (q.ceil) pills.push([T("Trần"), r(q.ceil), "above"]);
    if (q.floor) pills.push([T("Sàn"), r(q.floor), "below"]);
    return `<div class="al-quick"><span class="muted">${e(T("Điền nhanh:"))}</span>`
      + pills.map(([l, v, tp]) => `<button type="button" data-x="qfill" data-v="${v}" data-tp="${tp}">${e(l)} (${Fmt.priceOf(q, v)})</button>`).join("") + `</div>`;
  }

  // → [text, class] of an alert's state today.
  function status(a, day) {
    const b = AlertCtx.blocked(a), wide = AlertRule.isWide(a);
    const done = wide ? Object.keys(a.fired).filter(s => AlertRule.firedOn(a, s) === day) : [];
    if (!wide && a.fired === day) return [T("Đã báo hôm nay"), "up"];
    const text = [done.length ? T("Đã báo hôm nay: {s}", { s: names(done) }) : "",
      b?.key === "none" ? T(LedgerStore.status().locked ? "Không đọc được sổ giao dịch — tạm nghỉ" : "Chưa có vị thế — tạm nghỉ") : b?.key === "paused" ? T("Tạm dừng {s}: có sự kiện quyền chờ xác nhận trong 💼", { s: names(b.syms) }) : b?.key === "failed" ? T("Chưa tải được dữ liệu ({s}), sẽ thử lại", { s: names(b.syms) }) : b?.key === "short" ? T("Chưa đủ lịch sử giá để tính ({s})", { s: names(b.syms) }) : ""].filter(Boolean);
    return [text.join(" · ") || T("Đang chờ"), b && b.key !== "none" ? "warn" : done.length ? "up" : "muted"];
  }

  function logHtml() {
    const rows = AlertLog.all(), at = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
    if (!rows.length) return "";
    return `<details class="al-log"${logOpen ? " open" : ""}><summary>${e(T("Nhật ký ({n} lần báo gần nhất)", { n: rows.length }))}</summary>`
      + `<table class="dtable"><tbody>${rows.map(r => `<tr><td class="muted">${e(at.format(r.at).replace(",", ""))}</td><td><b>${e(r.sym)}</b></td><td>${e(label(r))}</td><td>${Fmt.priceFor(r.sym, r.price)} <span class="${r.pct > 0 ? "up" : r.pct < 0 ? "down" : "ref"}">${Fmt.signed(r.pct)}%</span></td></tr>`).join("")}</tbody></table>`
      + `<button data-x="clearLog">🗑 ${e(T("Xoá nhật ký"))}</button></details>`;
  }

  function html(sym) {
    const day = QuoteModel.vnDate(), opt = ([k, l]) => `<option value="${k}">${e(T(l, { v: "…" }))}</option>`;
    const perm = canNotify() && Notification.permission !== "granted" ? `<button data-x="perm">${e(T("Bật thông báo trình duyệt"))}</button>` : "";
    const rows = Alerts.all().map(a => {
      const [text, cls] = status(a, day);
      return `<tr><td><b>${e(AlertRule.isWide(a) ? T("Mọi mã đang nắm") : a.sym)}</b></td><td>${e(label(a))}${a.since ? ` <span class="muted">(${e(TradeInput.dmy(a.since))})</span>` : ""}</td>`
        + `<td class="${cls}">${e(text)}</td><td><button data-x="del" data-id="${e(a.id)}" title="${e(T("Xoá"))}">✕</button></td></tr>`;
    }).join("");
    const help = [T("Giá tính bằng nghìn đồng. Chỉ báo khi trang này đang mở; mỗi cảnh báo báo tối đa 1 lần mỗi ngày cho mỗi mã; lưu trong trình duyệt này."),
      T("Khối lượng: cộng dồn từ đầu phiên, so với trung bình cả phiên nên thường báo muộn trong ngày. Giảm từ đỉnh: đỉnh tính từ ngày đặt, đã điều chỉnh theo quyền. Lãi/lỗ vị thế: tạm dừng ở mã có sự kiện quyền chưa ghi vào sổ."),
      T("Tín hiệu kỹ thuật: so giá khớp hiện tại với giá đóng cửa hôm qua trên nến ngày — báo khi giao cắt xảy ra trong phiên hôm nay (MA = kỳ bạn nhập, RSI = ngưỡng bạn nhập).")];
    return `<div class="dlg-head"><b>🔔 ${e(T("Cảnh báo"))}</b><button data-x="close" title="${e(T("Đóng (Esc)"))}">✕</button></div>`
      + `<div class="cbar"><input type="text" id="alSym" value="${e(sym)}" placeholder="${e(T("Mã"))}" spellcheck="false" autocomplete="off">`
      + `<label class="chk"><input type="checkbox" id="alAll">${e(T("Mọi mã đang nắm"))}</label>`
      + `<select id="alType">${GROUPS.map(([g, list]) => `<optgroup label="${e(T(g))}">${list.map(opt).join("")}</optgroup>`).join("")}</select>`
      + `<input type="number" id="alVal" step="any" placeholder="${e(T("Giá trị"))}"><button class="main" data-x="add">${e(T("Thêm"))}</button>${perm}`
      + `<label class="chk"><input type="checkbox" id="alSound"${soundOn ? " checked" : ""}>🔊 ${e(T("Âm thanh"))}</label>`
      + `<button type="button" data-x="testBeep" title="${e(T("Nghe thử âm báo"))}">🔊 ${e(T("Thử"))}</button></div><div id="alQuick">${quickPills(sym)}</div>`
      + (Alerts.saved() ? "" : `<p class="bad pad">${e(T(Portfolio.FAIL.storage))}</p>`)
      + (rows ? `<table class="dtable al-list"><tbody>${rows}</tbody></table>` : `<p class="muted pad">${e(T("Chưa có cảnh báo nào."))}</p>`)
      + logHtml() + help.map(h => `<p class="muted pad">${e(h)}</p>`).join("");
  }

  function open(sym = "") {
    dlg().dataset.kind = "alerts";
    dlg().innerHTML = html(sym);
    if (!dlg().open) dlg().showModal();
    $("alVal").focus();
  }

  // Re-render the open dialog, keeping the half-filled form, the focus and the scroll position.
  function refresh() {
    const v = { s: $("alSym").value, all: $("alAll").checked, t: $("alType").value, n: $("alVal").value }, a = document.activeElement, focus = a?.id, caret = focus === "alSym" ? a.selectionStart : null, inside = dlg().contains(a), top = dlg().scrollTop;
    dlg().innerHTML = html(v.s);
    $("alAll").checked = v.all; $("alType").value = v.t; syncForm(true); $("alVal").value = v.n;
    if (inside) (focus?.startsWith("al") && $(focus) || dlg().querySelector("[data-x=add]")).focus({ preventScroll: true });
    if (caret != null) $("alSym").setSelectionRange(caret, caret);
    dlg().scrollTop = top;
  }

  // Fired alerts → status line + optional chime + one browser notification, however many fired in this poll.
  function onHits(hits, quotes) {
    if (!hits.length) return;
    if (soundOn) playBeep();
    const line = a => { const q = quotes.get(a.sym); return T("{s}: {c} — giá {p} ({pct})", { s: a.sym, c: label(a), p: Fmt.priceOf(q, q.last || q.ref), pct: Fmt.pct(q, q.pct) }); };
    const lines = hits.slice(0, SHOWN).map(line), more = hits.length > SHOWN ? T("… và {n} cảnh báo khác (xem nhật ký trong 🔔)", { n: hits.length - SHOWN }) : "";
    Controls.say("warn", "🔔 " + [...lines, more].filter(Boolean).join(" · "));
    if (canNotify() && Notification.permission === "granted") {
      const title = hits.length > 1 ? T("{n} cảnh báo", { n: hits.length }) : T("Cảnh báo giá");
      try { new Notification(title, { body: [...lines, more].filter(Boolean).join("\n"), tag: hits.length > 1 ? "alerts" + Date.now() : hits[0].id + hits[0].sym }); } catch { /* some mobile browsers only allow service-worker notifications */ }
    }
    if (isOpen()) refresh();
  }

  function addFromForm() {
    const sym = $("alAll").checked ? AlertRule.HELD : $("alSym").value.trim().toUpperCase(), type = $("alType").value, raw = parseFloat($("alVal").value), signed = type === "pctUp" || type === "pctDown" || AlertRule.SMART.includes(type);
    if (!AlertRule.fits(type, sym)) { Controls.say("bad", "Trái phiếu không có nến ngày và không có trần / sàn: chỉ đặt được cảnh báo theo giá, % trong ngày và lãi / lỗ vị thế."); return; }
    if (!Alerts.add(sym, type, $("alVal").disabled ? 0 : signed ? Math.abs(raw) : raw)) { Controls.say("bad", "Nhập mã đang niêm yết (không dùng chỉ số) và giá trị hợp lệ cho cảnh báo (kỳ MA 2–250, ngưỡng RSI 1–99, số phiên 1–30, KL gấp 0,5–100 lần)."); return; }
    Board.schedule();
  }

  function init() {
    $("alertsBtn").onclick = () => open(Board.state().sel);
    dlg().addEventListener("click", ev => {
      const b = ev.target.closest("button[data-x]"), x = b?.dataset.x;
      if (!b || !isOpen()) return;
      if (x === "perm") Notification.requestPermission().then(() => { if (isOpen()) refresh(); });
      if (x === "testBeep") playBeep();
      if (x === "qfill") { $("alType").value = b.dataset.tp; syncForm(); $("alVal").value = b.dataset.v; $("alVal").focus(); }
      if (x === "del") Alerts.remove(b.dataset.id);
      if (x === "clearLog") { AlertLog.clear(); refresh(); }
      if (x === "add") addFromForm();
    });
    dlg().addEventListener("input", ev => { if (ev.target.id === "alSym") $("alQuick").innerHTML = quickPills(ev.target.value); });
    dlg().addEventListener("change", ev => {
      if (ev.target.id === "alType" || ev.target.id === "alAll") syncForm();
      if (ev.target.id === "alSound") { soundOn = ev.target.checked; Prefs.set("alertSound", soundOn); }
    });
    dlg().addEventListener("toggle", ev => { if (ev.target.matches(".al-log")) logOpen = ev.target.open; }, true);
    const button = () => { const n = Alerts.all().length; $("alertsBtn").textContent = "🔔 " + T("Cảnh báo") + (n ? ` (${n})` : ""); };
    const redraw = () => { button(); if (isOpen()) refresh(); };
    Alerts.onChange(redraw);
    I18n.onChange(redraw);
    button();
  }

  return { init, open, onHits, label };
})();
