// UI dải nhắc sớm (#upStrip) trên lưới tháng + hộp thoại "🔍 Tìm nhanh" (phím / hoặc Ctrl+K) xuyên ghi chú, sự kiện, lễ & lịch sử.
const CalSearchView = (() => {
  const esc = s => Dom.esc(s);
  const KINDS = [
    ["all", "Tất cả"],
    ["dayNotes", "Ghi chú ngày"],
    ["notes", "Ghi chú chung"],
    ["annual", "Ngày giỗ · Kỷ niệm"],
    ["holidays", "Ngày lễ"],
    ["history", "Lịch sử"],
  ];
  let o, kind = "all", remindDays = 7, remindMoon = false, debounce = 0;

  function loadOpts() {
    const rd = Number(o.store.get("remindDays", 7));
    remindDays = [0, 3, 7, 14].includes(rd) ? rd : 7;
    remindMoon = !!o.store.get("remindMoon", false);
  }

  function renderStrip() {
    const strip = $("upStrip");
    if (!strip) return;
    const list = CalSearch.upcoming({
      today: o.today,
      annualEvents: AnnualEventsView.all(),
      dayNotes: DayNotes.all(),
      days: remindDays,
      includeMoon: remindMoon,
    });
    if (!list.length) { strip.hidden = true; strip.innerHTML = ""; return; }
    const shown = list.slice(0, 4);
    const chips = shown.map(x => {
      const when = x.daysLeft === 0 ? T("Hôm nay") : x.daysLeft === 1 ? T("Ngày mai") : T("Còn {n} ngày", { n: x.daysLeft });
      return `<button type="button" class="up-chip" data-jd="${x.jd}" data-pane-go="1" title="${esc(x.title + " · " + x.sub)}">`
        + `${x.icon} <b>${esc(when)}</b> · ${esc(x.title)}</button>`;
    });
    if (list.length > 4) chips.push(`<button type="button" class="up-chip more" data-up-open>${esc(T("+{n} khác", { n: list.length - 4 }))}</button>`);
    strip.innerHTML = `<span class="up-label">${esc(T("🔔 Sắp tới:"))}</span>${chips.join("")}`
      + `<button type="button" class="up-cfg" data-up-cfg title="${esc(T("Cài đặt nhắc sớm"))}">⚙</button>`;
    strip.hidden = false;
  }

  function renderKinds() {
    const el = $("csKinds");
    if (!el) return;
    el.innerHTML = KINDS.map(([id, lbl]) => `<button type="button" data-cs-kind="${id}" class="${id === kind ? "on" : ""}">${esc(T(lbl))}</button>`).join("");
  }

  function renderResults() {
    if (!$("csDlg").open) return;
    const q = $("csInput").value;
    const res = CalSearch.search({
      query: q, kind, today: o.today, year: LunarCal.jdToDate(o.sel()).y,
      notes: NoteBoard.all(), dayNotes: DayNotes.all(), annualEvents: AnnualEventsView.all(),
    });
    const out = $("csResults");
    if (!res.items.length) {
      out.innerHTML = `<p class="muted">${esc(q.trim() ? T("Không tìm thấy kết quả phù hợp.") : T("Chưa có ghi chú hay sự kiện cá nhân nào — gõ từ khóa để tìm lễ và lịch sử."))}</p>`;
      return;
    }
    const meta = res.total > res.items.length
      ? T("Hiện {shown}/{total} kết quả:", { shown: res.items.length, total: res.total })
      : T("{total} kết quả:", { total: res.total });
    const rows = res.items.map(it => {
      const attr = it.jd !== null ? `data-cs-jd="${it.jd}"` : `data-cs-note="${esc(it.noteId || "")}"`;
      return `<li class="cs-item"><button type="button" ${attr}><span>${it.icon} <b>${esc(it.title)}</b></span><small class="muted">${esc(it.sub)}</small></button></li>`;
    }).join("");
    out.innerHTML = `<p class="muted cs-meta">${esc(meta)}</p><ul class="cs-list">${rows}</ul>`;
  }

  function syncSettingsUi() {
    const rd = $("csRemindDays"), rm = $("csRemindMoon");
    if (rd) rd.value = String(remindDays);
    if (rm) rm.checked = remindMoon;
  }

  function open(focusCfg = false) {
    renderKinds();
    syncSettingsUi();
    $("csCfgBox").hidden = !focusCfg;
    $("csDlg").showModal();
    renderResults();
    if (!focusCfg) $("csInput").focus();
  }

  function init(opts) {
    o = opts;
    loadOpts();
    $("csClose").onclick = () => $("csDlg").close();
    $("csToggleCfg").onclick = () => { $("csCfgBox").hidden = !$("csCfgBox").hidden; syncSettingsUi(); };
    $("csRemindDays").onchange = () => { remindDays = +$("csRemindDays").value; o.store.set("remindDays", remindDays); renderStrip(); };
    $("csRemindMoon").onchange = () => { remindMoon = $("csRemindMoon").checked; o.store.set("remindMoon", remindMoon); renderStrip(); };
    $("csInput").oninput = () => { clearTimeout(debounce); debounce = setTimeout(renderResults, 120); };
    $("csKinds").onclick = e => {
      const b = e.target.closest("[data-cs-kind]");
      if (!b) return;
      kind = b.dataset.csKind;
      renderKinds();
      renderResults();
    };
    $("csResults").onclick = e => {
      const b = e.target.closest("[data-cs-jd], [data-cs-note]");
      if (!b) return;
      $("csDlg").close();
      if (b.hasAttribute("data-cs-jd")) o.onJump(+b.dataset.csJd);
      else o.onFocusNoteBoard();
    };
    $("upStrip").onclick = e => {
      if (e.target.closest("[data-up-cfg]")) return open(true);
      if (e.target.closest("[data-up-open]")) return open(false);
      const chip = e.target.closest("[data-jd]");
      if (chip) o.onJump(+chip.dataset.jd);
    };
    document.addEventListener("keydown", e => {
      if (document.querySelector("dialog[open]")) return;
      const t = e.target, editing = t && (t.matches("input, textarea, select") || t.isContentEditable);
      if ((e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !editing)
        || ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey) && !e.altKey && !editing)) {
        e.preventDefault();
        open(false);
      }
    });
    renderStrip();
  }

  function reload() { loadOpts(); syncSettingsUi(); renderStrip(); renderResults(); }
  function relabel() { renderStrip(); if ($("csDlg").open) { renderKinds(); renderResults(); } }

  return { init, open, renderStrip, reload, relabel };
})();
