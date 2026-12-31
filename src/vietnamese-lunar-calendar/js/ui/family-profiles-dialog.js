// UI hộp thoại "👨‍👩‍👧‍👦 Sổ hồ sơ gia đình" & dropdown chọn nhanh hồ sơ ở tab Tử vi, SIM, So tuổi, Tìm ngày tốt, Phong thủy.
const FamilyProfilesView = (() => {
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const cc = p => T(CanChi.CAN[p.can]) + " " + T(CanChi.CHI[p.chi]);
  const dmy = p => `${pad(p.d)}/${pad(p.m)}/${p.y}`;
  let o, list = [], editId = null;

  function load() {
    const raw = o.store.get("profiles", []);
    const meRaw = o.store.get("me", null);
    list = FamilyProfiles.migrateFromMe(meRaw, raw);
  }
  function save() { o.store.set("profiles", list); syncPickers(); renderDialog(); if (o.onChange) o.onChange(); }

  function fillRelSelect() {
    const el = $("fpRel"), cur = el.value || "spouse";
    el.innerHTML = FamilyProfiles.RELATIONS.map(r => `<option value="${r.id}">${esc(T(r.label))}</option>`).join("");
    el.value = cur;
    const sex = $("fpSex"), curS = sex.value || "m";
    sex.innerHTML = `<option value="m">${esc(T("Nam giới"))}</option><option value="f">${esc(T("Nữ giới"))}</option>`;
    sex.value = curS;
  }

  function readForm() {
    const name = $("fpName").value.trim().slice(0, FamilyProfiles.MAX_NAME);
    if (!name) return { error: "Nhập tên hồ sơ." };
    const b = DateText.parse($("fpBirth").value, { lunar: $("fpLunar").checked });
    if (b.error) return { error: b.error, params: b.params };
    if (b.jd > o.today) return { error: "Ngày sinh không được sau hôm nay." };
    const t = HoroApp.parseTime($("fpTime").value);
    if (t && t.error) return t;
    const s = LunarCal.jdToDate(b.jd);
    return {
      item: FamilyProfiles.sanitizeOne({
        id: editId || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
        name, rel: $("fpRel").value, male: $("fpSex").value !== "f",
        d: s.d, m: s.m, y: s.y, hour: t ? t.hour : undefined, minute: t ? t.minute : undefined,
      }),
    };
  }

  function preview() {
    const el = $("fpPreview");
    if (!$("fpBirth").value.trim()) { el.textContent = ""; return; }
    const b = DateText.parse($("fpBirth").value, { lunar: $("fpLunar").checked });
    if (b.error || b.jd > o.today) { el.textContent = "✖ " + (b.error ? T(b.error, b.params) : T("Ngày sinh không được sau hôm nay.")); el.className = "me-preview bad"; return; }
    const s = LunarCal.jdToDate(b.jd);
    const c = BirthChart.compute({ name: "", male: $("fpSex").value !== "f", d: s.d, m: s.m, y: s.y });
    el.textContent = T("= Âm {d}/{m}/{y} · tuổi {cc} · mệnh {na}", { d: pad(c.lunar.d), m: pad(c.lunar.m) + (c.lunar.leap ? T("n") : ""), y: c.lunar.y, cc: cc(c.pillars.year), na: T(c.napAm) });
    el.className = "me-preview good";
  }

  function resetForm() {
    editId = null;
    $("fpName").value = ""; $("fpBirth").value = ""; $("fpTime").value = "";
    $("fpSolar").checked = true; $("fpSex").value = "m"; $("fpRel").value = "spouse";
    $("fpErr").textContent = ""; $("fpPreview").textContent = "";
    $("fpSave").textContent = T("+ Thêm hồ sơ");
    $("fpCancel").hidden = true;
  }

  function submit() {
    const r = readForm();
    if (r.error || !r.item) { $("fpErr").textContent = "✖ " + T(r.error || "Dữ liệu hồ sơ không hợp lệ.", r.params); return; }
    if (!editId && list.length >= FamilyProfiles.MAX) { $("fpErr").textContent = "✖ " + T("Đã đạt tối đa {n} hồ sơ.", { n: FamilyProfiles.MAX }); return; }
    if (editId) list = list.map(x => x.id === editId ? r.item : x);
    else list.push(r.item);
    resetForm();
    save();
  }

  function renderDialog() {
    if (!$("fpDlg").open) return;
    $("fpList").innerHTML = list.length ? list.map(p => {
      const c = BirthChart.compute({ name: p.name, male: p.male, d: p.d, m: p.m, y: p.y });
      const time = p.hour !== undefined ? ` ${pad(p.hour)}:${pad(p.minute || 0)}` : "";
      const sex = T(p.male ? "Nam giới" : "Nữ giới");
      return `<li data-fp-id="${esc(p.id)}"><div class="ae-info"><b>${esc(p.name)}</b> <span class="tag">${esc(T(FamilyProfiles.relLabel(p.rel)))}</span>`
        + ` <small class="muted">${esc(sex)} · ${esc(dmy(p) + time)} · ${esc(cc(c.pillars.year))} · ${esc(T(c.napAm))}</small></div>`
        + `<span class="fp-act"><button type="button" data-fp-me title="${esc(T("Đặt làm 👤 Tôi"))}">👤</button>`
        + `<button type="button" data-fp-horo title="${esc(T("Xem tử vi"))}">🔮</button>`
        + `<button type="button" data-fp-sim title="${esc(T("Xem SIM"))}">📱</button>`
        + `<button type="button" data-fp-edit title="${esc(T("Sửa"))}">✎</button>`
        + `<button type="button" data-fp-del title="${esc(T("Xóa"))}">🗑</button></span></li>`;
    }).join("") : `<li class="muted">${esc(T("Chưa có hồ sơ nào — thêm vợ/chồng, con cái, bố mẹ hoặc đối tác để chọn nhanh."))}</li>`;
  }

  function fillQuickSelect(el, placeholder, extraFirst = []) {
    if (!el) return;
    const prev = el.value;
    const opts = [
      `<option value="">${esc(T(placeholder))}</option>`,
      ...extraFirst.map(([val, lbl]) => `<option value="${esc(val)}">${esc(T(lbl))}</option>`),
      ...list.map(p => {
        const c = BirthChart.compute({ male: p.male, d: p.d, m: p.m, y: p.y });
        return `<option value="${esc(p.id)}">${esc(p.name + " (" + cc(c.pillars.year) + ")")}</option>`;
      }),
    ];
    el.innerHTML = opts.join("");
    if ([...el.options].some(op => op.value === prev)) el.value = prev;
  }

  function syncPickers() {
    for (const id of ["hProfilePick", "sProfilePick"]) {
      const el = $(id);
      if (!el) continue;
      el.hidden = !list.length;
      if (list.length) fillQuickSelect(el, "👤 Hồ sơ…");
    }
    for (const id of ["cpPick1", "cpPick2"]) {
      const el = $(id);
      if (!el) continue;
      el.hidden = !list.length;
      if (list.length) fillQuickSelect(el, "👤 Chọn hồ sơ…");
    }
  }

  function findById(id) { return list.find(x => x.id === id) || null; }

  function open() {
    fillRelSelect();
    resetForm();
    $("fpDlg").showModal();
    renderDialog();
  }

  function init(opts) {
    o = opts;
    load();
    fillRelSelect();
    syncPickers();
    $("fpClose").onclick = () => $("fpDlg").close();
    $("fpSave").onclick = submit;
    $("fpCancel").onclick = resetForm;
    for (const id of ["fpBirth", "fpSex", "fpSolar", "fpLunar"]) $(id).addEventListener("input", preview);
    for (const id of ["fpSolar", "fpLunar"]) $(id).addEventListener("change", preview);
    BirthPickers.attach({ text: "fpBirth", pick: "fpBirthPick", lunar: "fpLunar" }, o.today, preview);
    $("fpList").addEventListener("click", e => {
      const li = e.target.closest("li[data-fp-id]"), p = li && findById(li.dataset.fpId);
      if (!p) return;
      if (e.target.closest("[data-fp-me]")) {
        o.setMe({ d: p.d, m: p.m, y: p.y, hour: p.hour, minute: p.minute, male: p.male });
        o.note(() => T("✔ Đã đặt {name} làm hồ sơ 👤 Tôi.", { name: p.name }), "good");
      } else if (e.target.closest("[data-fp-horo]")) {
        $("fpDlg").close(); HoroApp.useBirth(FamilyProfiles.toBirthPayload(p));
      } else if (e.target.closest("[data-fp-sim]")) {
        $("fpDlg").close(); SimApp.useBirth(FamilyProfiles.toBirthPayload(p));
      } else if (e.target.closest("[data-fp-edit]")) {
        editId = p.id;
        $("fpName").value = p.name; $("fpRel").value = p.rel; $("fpSex").value = p.male ? "m" : "f";
        $("fpSolar").checked = true; $("fpBirth").value = dmy(p);
        $("fpTime").value = p.hour !== undefined ? `${pad(p.hour)}:${pad(p.minute || 0)}` : "";
        $("fpSave").textContent = T("Lưu thay đổi"); $("fpCancel").hidden = false;
        preview(); $("fpName").focus();
      } else if (e.target.closest("[data-fp-del]")) {
        if (confirm(T("Xóa hồ sơ này?"))) { list = list.filter(x => x.id !== p.id); if (editId === p.id) resetForm(); save(); }
      }
    });
    $("hProfilePick").onchange = e => { const p = findById(e.target.value); e.target.value = ""; if (p) HoroApp.useBirth(FamilyProfiles.toBirthPayload(p)); };
    $("sProfilePick").onchange = e => { const p = findById(e.target.value); e.target.value = ""; if (p) SimApp.useBirth(FamilyProfiles.toBirthPayload(p)); };
    $("meManageProfiles").onclick = () => { $("meDlg").close(); open(); };
  }

  function reload() { load(); syncPickers(); renderDialog(); }
  function relabel() { fillRelSelect(); syncPickers(); renderDialog(); }

  return { init, open, all: () => list, byId: findById, fillQuickSelect, reload, relabel };
})();
