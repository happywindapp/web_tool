// Hộp thoại "🔍 Tìm ngày tốt" theo mục đích, khoảng thời gian, lọc cuối tuần/ngày thường và tuổi 👤 Tôi.
const AuspiciousFinderView = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const dmy = jd => { const s = LunarCal.jdToDate(jd); return `${pad(s.d)}/${pad(s.m)}/${s.y}`; };
  const cc = p => T(CanChi.CAN[p.can]) + " " + T(CanChi.CHI[p.chi]);
  let o;

  function fillSelects() {
    const pSel = $("afPurpose"), cur = pSel.value || "general";
    pSel.innerHTML = AuspiciousFinder.PURPOSES.map(p => `<option value="${p.id}">${esc(T(p.label))}</option>`).join("");
    pSel.value = cur;
    const dSel = $("afDayFilter"), curD = dSel.value || "all";
    dSel.innerHTML = `<option value="all">${esc(T("Mọi ngày trong tuần"))}</option>`
      + `<option value="weekend">${esc(T("Chỉ Thứ 7 · Chủ Nhật"))}</option>`
      + `<option value="weekday">${esc(T("Chỉ Thứ 2 – Thứ 6"))}</option>`;
    dSel.value = curD;
  }

  function applyRangePreset(days) {
    const base = o.sel();
    $("afFrom").value = dmy(base);
    $("afTo").value = dmy(base + days);
    run();
  }

  function run() {
    const a = DateText.parse($("afFrom").value), b = DateText.parse($("afTo").value);
    const out = $("afResults"), err = $("afErr");
    err.textContent = "";
    if (a.error) { err.textContent = "✖ " + T(a.error, a.params); out.innerHTML = ""; return; }
    if (b.error) { err.textContent = "✖ " + T(b.error, b.params); out.innerHTML = ""; return; }
    if (b.jd < a.jd) { err.textContent = "✖ " + T("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu."); out.innerHTML = ""; return; }
    const useMe = $("afUseMe").checked && Me.has();
    const res = AuspiciousFinder.search({
      fromJd: a.jd, toJd: b.jd, purpose: $("afPurpose").value, dayFilter: $("afDayFilter").value,
      avoidTaboo: $("afAvoidTaboo").checked, avoidClash: useMe, profile: useMe ? Me.profile() : null, limit: 30,
    });
    const capped = b.jd - a.jd > AuspiciousFinder.MAX_SPAN
      ? ` <small class="muted">${esc(T("(giới hạn tối đa {n} ngày)", { n: AuspiciousFinder.MAX_SPAN }))}</small>` : "";
    if (!res.items.length) {
      out.innerHTML = `<p class="muted">${esc(T("Không tìm thấy ngày tốt phù hợp trong khoảng này — thử mở rộng ngày hoặc bỏ bớt bộ lọc."))}</p>`;
      return;
    }
    const head = `<p class="muted">${esc(T("Tìm thấy {total} ngày phù hợp (hiện top {shown}):", { total: res.total, shown: res.items.length }))}${capped}</p>`;
    const rows = res.items.map(it => {
      const s = LunarCal.jdToDate(it.jd), l = it.lunar;
      const tierLbl = it.tier === "great" ? T("Rất tốt") : it.tier === "good" ? T("Tốt") : T("Khá");
      const tierCls = it.tier === "great" || it.tier === "good" ? "good" : "";
      const notes = it.notes.map(n => `<span class="tag ${n.good ? "good" : "bad"}">${esc(n.text)}</span>`).join(" ");
      const hrs = it.hours.slice(0, 4).map(h => `${h.star ? "★" : ""}${T(CanChi.CHI[h.chi])} (${h.range}h)`).join(", ");
      return `<li class="af-item"><div class="af-top"><button type="button" class="lnk af-go" data-af-jd="${it.jd}"><b>${esc(T(WD[LunarCal.weekday(it.jd)]))} ${esc(dmy(it.jd))}</b></button>`
        + ` <span class="muted">${esc(T("Âm {d}/{m}", { d: l.d, m: l.m + (l.leap ? T("n") : "") }))} · ${esc(cc(it.pair))}</span>`
        + ` <span class="tag ${tierCls}">${esc(tierLbl)} (${esc(I18n.num(it.score))})</span></div>`
        + `<div class="af-tags">${notes}</div>`
        + `<small class="muted">${esc(T("Giờ tốt:"))} ${esc(hrs || T("Không"))}</small></li>`;
    }).join("");
    out.innerHTML = head + `<ul class="af-list">${rows}</ul>`;
  }

  function open() {
    fillSelects();
    const hasMe = Me.has();
    $("afUseMe").disabled = !hasMe;
    $("afUseMe").checked = hasMe;
    $("afMeHint").hidden = hasMe;
    if (!$("afFrom").value.trim()) {
      $("afFrom").value = dmy(o.sel());
      $("afTo").value = dmy(o.sel() + 60);
    }
    $("afDlg").showModal();
    run();
  }

  // opts: { sel: () => jd, onJump: jd => void }
  function init(opts) {
    o = opts;
    $("afClose").onclick = () => $("afDlg").close();
    $("afSearch").onclick = run;
    for (const id of ["afPurpose", "afDayFilter", "afAvoidTaboo", "afUseMe"]) $(id).onchange = run;
    for (const id of ["afFrom", "afTo"]) $(id).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); run(); } };
    $("afDlg").addEventListener("click", e => {
      const p = e.target.closest("[data-af-span]");
      if (p) return applyRangePreset(+p.dataset.afSpan);
      const g = e.target.closest("[data-af-jd]");
      if (g) { $("afDlg").close(); o.onJump(+g.dataset.afJd); }
    });
  }

  function relabel() { if ($("afDlg").open) { fillSelects(); run(); } }

  return { init, open, relabel };
})();
