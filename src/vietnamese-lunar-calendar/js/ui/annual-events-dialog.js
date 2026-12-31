// Quản lý sự kiện lặp hằng năm (ngày giỗ âm lịch, sinh nhật, kỷ niệm), hiển thị trên lịch + Chi tiết ngày và xuất file .ics.
const AnnualEventsView = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const dmy = jd => { const s = LunarCal.jdToDate(jd); return `${pad(s.d)}/${pad(s.m)}/${s.y}`; };
  let o, list = [], editId = null;

  function load() { list = AnnualEvents.sanitize(o.store.get("annualEvents", [])); }
  function save() { o.store.set("annualEvents", list); o.onChange(); renderDialog(); }

  function fillKindSelect() {
    const sel = $("aeKind"), cur = sel.value || "memorial";
    sel.innerHTML = AnnualEvents.KINDS.map(k => `<option value="${k.id}">${k.icon} ${esc(T(k.label))}</option>`).join("");
    sel.value = cur;
  }

  function resetForm() {
    editId = null;
    $("aeTitle").value = ""; $("aeNote").value = "";
    const cur = LunarCal.fromJd(o.sel());
    $("aeDay").value = String(cur.d); $("aeMonth").value = String(cur.m);
    $("aeLunar").checked = true;
    $("aeSaveBtn").textContent = T("+ Thêm sự kiện");
    $("aeCancelEdit").hidden = true;
    $("aeErr").textContent = "";
  }

  function submit() {
    const title = $("aeTitle").value.trim().slice(0, 80);
    const d = parseInt($("aeDay").value, 10), m = parseInt($("aeMonth").value, 10);
    const calendar = $("aeLunar").checked ? "lunar" : "solar";
    const maxD = calendar === "lunar" ? 30 : 31;
    if (!title) { $("aeErr").textContent = "✖ " + T("Nhập tên sự kiện."); $("aeTitle").focus(); return; }
    if (!Number.isInteger(d) || !Number.isInteger(m) || m < 1 || m > 12 || d < 1 || d > maxD) {
      $("aeErr").textContent = "✖ " + T("Ngày/tháng không hợp lệ."); return;
    }
    const item = { id: editId || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), title, kind: $("aeKind").value, calendar, d, m, note: $("aeNote").value.trim().slice(0, 200) };
    if (editId) list = list.map(x => x.id === editId ? item : x);
    else list.push(item);
    resetForm();
    save();
  }

  function renderDialog() {
    if (!$("aeDlg").open) return;
    const up = AnnualEvents.upcoming(list, o.today, 60);
    $("aeUpcoming").innerHTML = up.length ? up.map(u => {
      const k = AnnualEvents.kindInfo(u.ev.kind);
      const when = u.daysLeft === 0 ? T("Hôm nay") : T("Còn {n} ngày", { n: u.daysLeft });
      return `<li><button type="button" class="lnk" data-ae-jd="${u.jd}">${k.icon} <b>${esc(u.ev.title)}</b></button> `
        + `<span class="muted">${esc(dmy(u.jd))} · ${esc(when)}</span></li>`;
    }).join("") : `<li class="muted">${esc(T("Không có sự kiện nào trong 60 ngày tới."))}</li>`;

    $("aeList").innerHTML = list.length ? list.map(ev => {
      const k = AnnualEvents.kindInfo(ev.kind);
      const tag = ev.calendar === "lunar" ? T("{d}/{m} âm lịch", { d: ev.d, m: ev.m }) : T("{d}/{m} dương lịch", { d: ev.d, m: ev.m });
      return `<li data-id="${esc(ev.id)}"><div class="ae-info"><b>${k.icon} ${esc(ev.title)}</b> <span class="tag">${esc(tag)}</span>`
        + (ev.note ? `<small class="muted"> · ${esc(ev.note)}</small>` : "") + `</div>`
        + `<span class="nb-act"><button type="button" data-ae-edit title="${esc(T("Sửa"))}">✎</button>`
        + `<button type="button" data-ae-del title="${esc(T("Xóa"))}">🗑</button></span></li>`;
    }).join("") : `<li class="muted">${esc(T("Chưa có sự kiện lặp hằng năm nào."))}</li>`;
  }

  function exportIcs() {
    const years = parseInt($("aeIcsYears").value, 10) || 3;
    const alarmDays = parseInt($("aeIcsAlarm").value, 10) || 0;
    const includeHolidays = $("aeIcsHol").checked;
    const includeMoon = $("aeIcsMoon").checked;
    const includeTerms = $("aeIcsTerms").checked;
    const includeNotes = $("aeIcsNotes").checked;
    const includeTrading = $("aeIcsTrading").checked;
    const dayNotes = includeNotes && typeof DayNotes !== "undefined" ? DayNotes.all() : [];
    if (!list.length && !includeHolidays && !includeMoon && !includeTerms && !includeTrading && !dayNotes.length) {
      $("aeErr").textContent = "✖ " + T("Chưa có dữ liệu nào được chọn để xuất (thêm sự kiện hoặc tick kèm lễ/Rằm/tiết khí/ghi chú/lịch sàn).");
      return;
    }
    const y0 = LunarCal.jdToDate(o.today).y;
    const content = IcsExport.build(list, y0, years, { alarmDays, includeHolidays, includeMoon, includeTerms, includeTrading, dayNotes });
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `lich-van-nien-${y0}-${y0 + years - 1}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $("aeErr").textContent = "";
    o.note(() => T("✔ Đã xuất file lịch .ics ({n} năm).", { n: years }), "good");
  }

  function open() {
    fillKindSelect();
    resetForm();
    $("aeDlg").showModal();
    renderDialog();
  }

  // Month grid icons for one solar year (cached per render call via MonthGrid).
  function yearMap(solarYear) { return AnnualEvents.mapForYear(list, solarYear); }

  // Section in DayDetail when the selected day has recurring events.
  function section(jd) {
    const hits = AnnualEvents.onJd(list, jd);
    if (!hits.length) return "";
    const rows = hits.map(h => {
      const k = AnnualEvents.kindInfo(h.ev.kind);
      const tag = h.ev.calendar === "lunar" ? T("{d}/{m} âm lịch", { d: h.ev.d, m: h.ev.m }) : T("{d}/{m} dương lịch", { d: h.ev.d, m: h.ev.m });
      const adj = h.adjusted ? ` <small class="muted">(${esc(T("điều chỉnh tháng thiếu"))})</small>` : "";
      return `<li><b>${k.icon} ${esc(h.ev.title)}</b> <span class="tag">${esc(tag)}</span>${adj}`
        + (h.ev.note ? `<div class="muted">${esc(h.ev.note)}</div>` : "") + `</li>`;
    }).join("");
    return `<section class="ae-sec"><div class="wx-head"><h3>${esc(T("🕯️ Sự kiện hằng năm"))}</h3>`
      + `<button type="button" class="wx-more" data-ae-manage>${esc(T("⚙ Quản lý"))}</button></div><ul class="ae-day-list">${rows}</ul></section>`;
  }

  function init(opts) {
    o = opts;
    load();
    $("aeClose").onclick = () => $("aeDlg").close();
    $("aeSaveBtn").onclick = submit;
    $("aeCancelEdit").onclick = resetForm;
    $("aeExportIcs").onclick = exportIcs;
    $("aeTitle").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); submit(); } };
    $("aeDlg").addEventListener("click", e => {
      const go = e.target.closest("[data-ae-jd]");
      if (go) { $("aeDlg").close(); o.onJump(+go.dataset.aeJd); return; }
      const li = e.target.closest("#aeList li[data-id]"), ev = li && list.find(x => x.id === li.dataset.id);
      if (!ev) return;
      if (e.target.closest("[data-ae-edit]")) {
        editId = ev.id;
        $("aeKind").value = ev.kind; $("aeTitle").value = ev.title; $("aeNote").value = ev.note || "";
        $("aeDay").value = String(ev.d); $("aeMonth").value = String(ev.m);
        $(ev.calendar === "lunar" ? "aeLunar" : "aeSolar").checked = true;
        $("aeSaveBtn").textContent = T("Lưu thay đổi");
        $("aeCancelEdit").hidden = false;
        $("aeTitle").focus();
      } else if (e.target.closest("[data-ae-del]")) {
        if (confirm(T("Xóa sự kiện này?"))) { list = list.filter(x => x.id !== ev.id); if (editId === ev.id) resetForm(); save(); }
      }
    });
    $("detail").addEventListener("click", e => { if (e.target.closest("[data-ae-manage]")) open(); });
  }

  function reload() { load(); renderDialog(); }
  function relabel() { if ($("aeDlg").open) { fillKindSelect(); renderDialog(); } }

  return { init, open, section, yearMap, onJd: jd => AnnualEvents.onJd(list, jd), reload, relabel, all: () => list };
})();
