// Hộp thoại "💑 So tuổi 2 người" trong tab Tử vi: nhập 2 hồ sơ (dương hoặc âm lịch) → chấm điểm hợp tuổi & diễn giải.
const CompatView = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const cc = p => T(CanChi.CAN[p.can]) + " " + T(CanChi.CHI[p.chi]);
  let o;

  function fillSex() {
    for (const id of ["cpSex1", "cpSex2"]) {
      const cur = $(id).value || (id === "cpSex1" ? "m" : "f");
      $(id).innerHTML = `<option value="m">${esc(T("Nam giới"))}</option><option value="f">${esc(T("Nữ giới"))}</option>`;
      $(id).value = cur;
    }
  }

  function readPerson(idx) {
    const birthRaw = $("cpBirth" + idx).value, lunar = $("cpLunar" + idx).checked;
    const b = DateText.parse(birthRaw, { lunar });
    if (b.error) return { error: b.error, params: b.params, field: "cpBirth" + idx };
    if (b.jd > o.today) return { error: "Ngày sinh không được sau hôm nay.", field: "cpBirth" + idx };
    const s = LunarCal.jdToDate(b.jd);
    return { name: $("cpName" + idx).value.trim().slice(0, 60), male: $("cpSex" + idx).value !== "f", d: s.d, m: s.m, y: s.y };
  }

  function run() {
    ["cpBirth1", "cpBirth2"].forEach(id => $(id).classList.remove("bad"));
    const p1 = readPerson(1), p2 = readPerson(2);
    const out = $("cpResult"), err = $("cpErr");
    err.textContent = "";
    if (p1.error) { $(p1.field).classList.add("bad"); err.textContent = "✖ " + T("Người 1:") + " " + T(p1.error, p1.params); out.innerHTML = ""; return; }
    if (p2.error) { $(p2.field).classList.add("bad"); err.textContent = "✖ " + T("Người 2:") + " " + T(p2.error, p2.params); out.innerHTML = ""; return; }
    const r = CompatCalc.compare(p1, p2);
    const { a, b, criteria: c } = r;
    const vCls = r.score >= 6.5 ? "good" : r.score < 5 ? "bad" : "";
    const tag = (t, good) => `<span class="tag ${good === true ? "good" : good === false ? "bad" : ""}">${esc(t)}</span>`;
    const personCard = (x, defLbl) => {
      const sex = x.male ? T("Nam giới") : T("Nữ giới");
      return `<div class="cp-card"><b>${esc(x.name || T(defLbl))}</b>`
        + `<span>${esc(sex)} · ${pad(x.birth.d)}/${pad(x.birth.m)}/${x.birth.y}</span>`
        + `<small class="muted">${esc(T("Tuổi {cc} · mệnh {na} · cung {kua}", { cc: cc(x.chart.pillars.year), na: T(x.chart.napAm), kua: T(x.chart.kua.name) }))}</small></div>`;
    };
    const zA = HoroDetail.ZODIAC[c.modern.zA], zB = HoroDetail.ZODIAC[c.modern.zB];
    const row = (label, crit, detail) => {
      const key = crit.key ? T(crit.key) : crit.good ? T("Hợp") : T("Trung bình");
      return `<tr><td><b>${esc(T(label))}</b></td><td>${tag(key, crit.good)}</td>`
        + `<td>${esc(detail)}</td><td><b>${esc(I18n.num(crit.pts))}</b>/${esc(I18n.num(crit.max))}</td></tr>`;
    };

    const c1 = personCard(a, "Người 1"), c2 = personCard(b, "Người 2");
    out.innerHTML = `<div class="cp-pair">${c1}<div class="cp-score"><b>${esc(I18n.num(r.score))}</b><span>/10</span>${tag(T(r.verdict), r.score >= 6.5 ? true : r.score < 5 ? false : null)}</div>${c2}</div>`
      + `<table class="hours"><thead><tr><th>${esc(T("Tiêu chí"))}</th><th>${esc(T("Đánh giá"))}</th><th>${esc(T("Chi tiết"))}</th><th>${esc(T("Điểm"))}</th></tr></thead><tbody>`
      + row("Ngũ hành nạp âm", c.el, T("{a} ({ea}) ↔ {b} ({eb})", { a: T(a.chart.napAm), ea: T(a.chart.elName), b: T(b.chart.napAm), eb: T(b.chart.elName) }))
      + row("Địa chi (Con giáp)", c.chi, T("{a} ↔ {b}", { a: T(CanChi.CHI[a.chart.pillars.year.chi]), b: T(CanChi.CHI[b.chart.pillars.year.chi]) }))
      + row("Thiên can năm", c.can, T("{a} ↔ {b}", { a: T(CanChi.CAN[a.chart.pillars.year.can]), b: T(CanChi.CAN[b.chart.pillars.year.can]) }))
      + row("Cung phi Bát trạch", c.kua, T("Cung {a} ({ga}) ↔ Cung {b} ({gb})", { a: T(a.chart.kua.name), ga: T(a.chart.kua.group), b: T(b.chart.kua.name), gb: T(b.chart.kua.group) }))
      + row("Thần số học & Hoàng đạo", c.modern, T("Số {la} ↔ {lb} · {za} ↔ {zb}", { la: c.modern.lpA, lb: c.modern.lpB, za: zA.sym + " " + T(zA.name), zb: zB.sym + " " + T(zB.name) }))
      + `</tbody></table>`
      + `<p class="muted disclaimer">${esc(T("Đánh giá hợp tuổi dựa trên ngũ hành nạp âm, can chi, bát trạch và thần số học — chỉ mang tính tham khảo, giải trí."))}</p>`;
  }

  function open() {
    fillSex();
    const s = o.snapshot();
    if (s.birth && !$("cpBirth1").value.trim()) {
      $("cpName1").value = s.name || "";
      $("cpSex1").value = s.male ? "m" : "f";
      $("cpBirth1").value = s.birth;
      $(s.lunar ? "cpLunar1" : "cpSolar1").checked = true;
    } else if (!$("cpBirth1").value.trim() && Me.has()) {
      const m = Me.profile().me;
      $("cpSex1").value = m.male ? "m" : "f";
      $("cpBirth1").value = `${pad(m.d)}/${pad(m.m)}/${m.y}`;
      $("cpSolar1").checked = true;
    }
    $("cpErr").textContent = "";
    $("cpDlg").showModal();
    if ($("cpBirth1").value.trim() && $("cpBirth2").value.trim()) run();
    else $("cpBirth2").focus();
  }

  // opts: { today, snapshot }
  function init(opts) {
    o = opts;
    fillSex();
    $("cpClose").onclick = () => $("cpDlg").close();
    $("cpGo").onclick = run;
    for (const id of ["cpName1", "cpBirth1", "cpName2", "cpBirth2"]) $(id).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); run(); } };
    const maybeRun = () => { if ($("cpBirth1").value.trim() && $("cpBirth2").value.trim()) run(); };
    for (const idx of [1, 2]) {
      $("cpPick" + idx).onchange = e => {
        const p = FamilyProfilesView.byId(e.target.value);
        e.target.value = "";
        if (!p) return;
        $("cpName" + idx).value = p.name;
        $("cpSex" + idx).value = p.male ? "m" : "f";
        $("cpBirth" + idx).value = `${pad(p.d)}/${pad(p.m)}/${p.y}`;
        $("cpSolar" + idx).checked = true;
        maybeRun();
      };
    }
    BirthPickers.attach({ text: "cpBirth1", pick: "cpBirth1Pick", lunar: "cpLunar1" }, o.today, maybeRun);
    BirthPickers.attach({ text: "cpBirth2", pick: "cpBirth2Pick", lunar: "cpLunar2" }, o.today, maybeRun);
  }

  function relabel() { if ($("cpDlg").open) { fillSex(); if ($("cpBirth1").value.trim() && $("cpBirth2").value.trim()) run(); } }

  return { init, open, relabel };
})();
