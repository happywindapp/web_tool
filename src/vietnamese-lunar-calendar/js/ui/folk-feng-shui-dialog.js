// UI hộp thoại "🏠 Phong thủy dân gian" 3 tab: Làm nhà & Mượn tuổi · Xông đất đầu năm · Sinh con hợp bố mẹ.
const FolkToolsView = (() => {
  const esc = s => Dom.esc(s);
  const cc = p => T(CanChi.CAN[p.can]) + " " + T(CanChi.CHI[p.chi]);
  let o, mode = "house";

  function setMode(m) {
    mode = m;
    $("fkTabs").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.fkTab === m));
    $("fkHousePane").hidden = m !== "house";
    $("fkXongPane").hidden = m !== "xong";
    $("fkBabyPane").hidden = m !== "baby";
  }

  function fillProfilePickers() {
    if (typeof FamilyProfilesView === "undefined") return;
    const extra = Me.has() ? [["__me__", "👤 Tôi"]] : [];
    for (const id of ["fkHousePick", "fkXongPick", "fkDadPick", "fkMomPick"]) {
      const el = $(id);
      if (!el) continue;
      FamilyProfilesView.fillQuickSelect(el, "👤 Hồ sơ…", extra);
      el.hidden = el.options.length <= 1;
    }
  }

  function lunarYearFromPick(val) {
    if (!val) return null;
    if (val === "__me__") return Me.has() ? Me.profile().lunar.y : null;
    const p = FamilyProfilesView.byId(val);
    if (!p) return null;
    return BirthChart.compute({ male: p.male, d: p.d, m: p.m, y: p.y }).lunar.y;
  }

  const validYr = (id, min = LunarCal.MIN_YEAR, max = LunarCal.MAX_YEAR) => {
    const v = parseInt($(id).value, 10);
    return Number.isInteger(v) && v >= min && v <= max ? v : null;
  };

  function runHouse() {
    const by = validYr("fkHouseBy"), ty = validYr("fkHouseTy");
    const out = $("fkHouseOut");
    if (!by || !ty || ty < by) { out.innerHTML = `<p class="td-err">✖ ${esc(T("Nhập năm sinh âm lịch và năm xây hợp lệ."))}</p>`; return; }
    const r = FolkTools.buildHouse(by, ty, $("fkHouseSex").value !== "f");
    const f = r.fortune;
    const bads = [f.tamTai && T("Tam Tai"), f.kimLau && T(f.kimLau), !f.hoangOc.good && T(f.hoangOc.name)].filter(Boolean);
    const verdict = r.ok
      ? `<span class="tag good">${esc(T("Tốt — có thể tự đứng tuổi làm nhà"))}</span>`
      : `<span class="tag bad">${esc(T("Phạm hạn:"))} ${esc(bads.join(", "))}</span>`;
    const nextHtml = r.nextGoodYears.length
      ? r.nextGoodYears.map(x => `<span class="tag good">${x.year} (${esc(cc(x.pair))} · ${x.age}t)</span>`).join(" ")
      : `<span class="muted">${esc(T("Không có trong 15 năm tới."))}</span>`;
    let borrowHtml = "";
    if (!r.ok) {
      const rows = r.borrowAges.map(b => `<tr><td><b>${b.birthYear}</b></td><td>${esc(cc(b.pair))} (${b.age})</td><td>${esc(T(b.napAm))}</td>`
        + `<td>${esc(b.reasons.map(x => T(x)).join(", ") || T("Không phạm hạn"))}</td></tr>`).join("");
      borrowHtml = `<div class="td-card"><h4>${esc(T("Gợi ý tuổi mượn làm nhà năm {y}", { y: ty }))}</h4>`
        + `<div class="wx-table"><table class="hours"><thead><tr><th>${esc(T("Năm sinh"))}</th><th>${esc(T("Tuổi (âm)"))}</th><th>${esc(T("Mệnh"))}</th><th>${esc(T("Lý do"))}</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
    }
    out.innerHTML = `<div class="td-card"><p><b>${esc(T("Gia chủ {cc} ({y} âm) · mệnh {na} · năm {ty} ({a} tuổi âm)", { cc: cc(r.chart.pillars.year), y: by, na: T(r.chart.napAm), ty, a: f.age }))}</b> ${verdict}</p>`
      + `<div class="td-row"><span class="muted">${esc(T("Năm đẹp tiếp theo:"))}</span> ${nextHtml} <button type="button" data-fk-find>${esc(T("🔍 Tìm ngày động thổ"))}</button></div></div>`
      + borrowHtml;
  }

  function runXong() {
    const by = validYr("fkXongBy"), ty = validYr("fkXongTy");
    const out = $("fkXongOut");
    if (!by || !ty || ty < by) { out.innerHTML = `<p class="td-err">✖ ${esc(T("Nhập năm sinh âm lịch và năm Tết hợp lệ."))}</p>`; return; }
    const r = FolkTools.xongDat(by, ty);
    const tbl = (list, cls) => list.map(x => `<tr><td><b>${x.birthYear}</b></td><td>${esc(cc(x.pair))}</td><td>${esc(T(x.napAm))}</td>`
      + `<td><span class="tag ${cls}">${esc(I18n.num(x.score))}</span></td><td>${esc(x.reasons.map(k => T(k)).join(", "))}</td></tr>`).join("");
    out.innerHTML = `<p class="muted">${esc(T("Gia chủ {cc} · Tết năm {ty} ({tyc})", { cc: cc(r.ownerChart.pillars.year), ty, tyc: cc(r.yearPair) }))}</p>`
      + `<div class="td-card"><h4>${esc(T("Top tuổi đẹp nên mời xông đất"))}</h4><div class="wx-table"><table class="hours"><tbody>${tbl(r.best, "good")}</tbody></table></div></div>`
      + `<div class="td-card"><h4>${esc(T("Tuổi nên tránh xông đất"))}</h4><div class="wx-table"><table class="hours"><tbody>${tbl(r.avoid, "bad")}</tbody></table></div></div>`;
  }

  function runBaby() {
    const fy = validYr("fkDadBy"), my = validYr("fkMomBy"), start = validYr("fkBabyFrom");
    const out = $("fkBabyOut");
    if (!fy || !my || !start) { out.innerHTML = `<p class="td-err">✖ ${esc(T("Nhập đầy đủ năm sinh âm lịch bố, mẹ và năm bắt đầu."))}</p>`; return; }
    const r = FolkTools.babyYears(fy, my, start, 10);
    const vCls = v => v === "Rất đẹp" || v === "Tốt" ? "good" : v === "Cần cân nhắc" ? "bad" : "";
    const rows = r.years.map(x => `<tr><td><b>${x.year}</b><br><small>${esc(cc(x.pair))}</small></td><td>${esc(T(x.napAm))}</td>`
      + `<td>${esc(I18n.num(x.father.pts))}<br><small class="muted">${esc(T(x.father.chi.key))}</small></td>`
      + `<td>${esc(I18n.num(x.mother.pts))}<br><small class="muted">${esc(T(x.mother.chi.key))}</small></td>`
      + `<td><b>${esc(I18n.num(x.total))}</b> <span class="tag ${vCls(x.verdict)}">${esc(T(x.verdict))}</span></td></tr>`).join("");
    out.innerHTML = `<p class="muted">${esc(T("Bố {f} ({fn}) · Mẹ {m} ({mn})", { f: cc(r.father.pillars.year), fn: T(r.father.napAm), m: cc(r.mother.pillars.year), mn: T(r.mother.napAm) }))}</p>`
      + `<div class="wx-table"><table class="hours"><thead><tr><th>${esc(T("Năm"))}</th><th>${esc(T("Mệnh"))}</th><th>${esc(T("Hợp Bố"))}</th><th>${esc(T("Hợp Mẹ"))}</th><th>${esc(T("Tổng đánh giá"))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function open(initialMode = "house") {
    fillProfilePickers();
    const curY = LunarCal.jdToDate(o.today).y;
    const defBy = Me.has() ? Me.profile().lunar.y : 1990;
    if (!$("fkHouseBy").value) $("fkHouseBy").value = String(defBy);
    if (!$("fkHouseTy").value) $("fkHouseTy").value = String(curY);
    if (!$("fkXongBy").value) $("fkXongBy").value = String(defBy);
    if (!$("fkXongTy").value) $("fkXongTy").value = String(curY + 1);
    if (!$("fkDadBy").value) $("fkDadBy").value = String(defBy);
    if (!$("fkMomBy").value) $("fkMomBy").value = String(defBy + 2);
    if (!$("fkBabyFrom").value) $("fkBabyFrom").value = String(curY);
    setMode(initialMode);
    $("fkDlg").showModal();
    runHouse(); runXong(); runBaby();
  }

  function init(opts) {
    o = opts;
    $("fkClose").onclick = () => $("fkDlg").close();
    $("fkTabs").onclick = e => { const b = e.target.closest("[data-fk-tab]"); if (b) setMode(b.dataset.fkTab); };
    $("fkHouseGo").onclick = runHouse;
    $("fkXongGo").onclick = runXong;
    $("fkBabyGo").onclick = runBaby;
    const bindPick = (pickId, yrId, sexId, runFn) => {
      $(pickId).onchange = e => {
        const val = e.target.value; e.target.value = "";
        const ly = lunarYearFromPick(val);
        if (!ly) return;
        $(yrId).value = String(ly);
        if (sexId) {
          const male = val === "__me__" ? Me.profile().me.male : FamilyProfilesView.byId(val)?.male;
          if (typeof male === "boolean") $(sexId).value = male ? "m" : "f";
        }
        runFn();
      };
    };
    bindPick("fkHousePick", "fkHouseBy", "fkHouseSex", runHouse);
    bindPick("fkXongPick", "fkXongBy", null, runXong);
    bindPick("fkDadPick", "fkDadBy", null, runBaby);
    bindPick("fkMomPick", "fkMomBy", null, runBaby);
    $("fkHouseOut").addEventListener("click", e => {
      if (e.target.closest("[data-fk-find]")) { $("fkDlg").close(); $("afPurpose").value = "build"; AuspiciousFinderView.open(); }
    });
  }

  function relabel() { if ($("fkDlg").open) { fillProfilePickers(); runHouse(); runXong(); runBaby(); } }

  return { init, open, relabel };
})();
