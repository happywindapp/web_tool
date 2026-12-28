// Brokerage fee & margin parameters (example defaults + multi-profile presets stored locally) + modal dialog.
const SecProfile = (() => {
  const PREFIX = "vn-securities-calculator.";
  const PROFILE_KEY = PREFIX + "profile";
  const PROFILES_KEY = PREFIX + "profiles";
  const FIELDS = [
    { k: "brokerFeeRate", label: "Phí môi giới cổ phiếu / ETF / CW", type: "pct", def: 0.0015, min: 0, max: 0.1 },
    { k: "bondBrokerFeeRate", label: "Phí môi giới trái phiếu", type: "pct", def: 0.0002, min: 0, max: 0.1 },
    { k: "marginImr", label: "Tỷ lệ ký quỹ ban đầu (IMR)", type: "pct", def: 0.5, min: 0.01, max: 1 },
    { k: "marginMmr", label: "Tỷ lệ ký quỹ duy trì (MMR)", type: "pct", def: 0.3, min: 0.01, max: 1 },
    { k: "marginForceSell", label: "Ngưỡng xử lý tài sản (Force sell)", type: "pct", def: 0.25, min: 0.01, max: 1 },
    { k: "derivBrokerFee", label: "Phí môi giới phái sinh (đ/HĐ)", type: "num", unit: "đ/HĐ", def: 1000, min: 0, max: 1e6 },
    { k: "derivImRate", label: "Tỷ lệ ký quỹ ban đầu HĐTL chỉ số", type: "pct", def: 0.17, min: 0.01, max: 1 },
  ];

  const BUILTIN_PRESETS = [
    { id: "retail", name: "Khách lẻ mặc định (0,15%)", builtin: true, cfg: { brokerFeeRate: 0.0015, bondBrokerFeeRate: 0.0002, marginImr: 0.5, marginMmr: 0.3, marginForceSell: 0.25, derivBrokerFee: 1000, derivImRate: 0.17 } },
    { id: "vip", name: "VIP / Tổ chức (0,05%)", builtin: true, cfg: { brokerFeeRate: 0.0005, bondBrokerFeeRate: 0.0001, marginImr: 0.5, marginMmr: 0.3, marginForceSell: 0.25, derivBrokerFee: 500, derivImRate: 0.17 } },
    { id: "zero", name: "Tự doanh / Miễn phí môi giới (0%)", builtin: true, cfg: { brokerFeeRate: 0, bondBrokerFeeRate: 0, marginImr: 0.5, marginMmr: 0.3, marginForceSell: 0.25, derivBrokerFee: 0, derivImRate: 0.17 } },
  ];

  const defaults = () => Object.fromEntries(FIELDS.map(f => [f.k, f.def]));

  function sanitize(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const out = {};
    let hits = 0;
    for (const f of FIELDS) {
      const v = raw[f.k];
      if (typeof v === "number" && Number.isFinite(v) && v >= f.min && v <= f.max) { out[f.k] = v; hits++; }
    }
    return hits ? out : null;
  }

  function readSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
      return { ...defaults(), ...(sanitize(raw) || {}), shareIncludeCfg: raw && typeof raw.shareIncludeCfg === "boolean" ? raw.shareIncludeCfg : true };
    } catch { return { ...defaults(), shareIncludeCfg: true }; }
  }

  function readCustomProfiles() {
    try {
      const arr = JSON.parse(localStorage.getItem(PROFILES_KEY) || "[]");
      if (!Array.isArray(arr)) return [];
      return arr.filter(x => x && typeof x.id === "string" && typeof x.name === "string" && sanitize(x.cfg))
        .slice(0, 20)
        .map(x => ({ id: x.id, name: x.name.slice(0, 60), builtin: false, cfg: { ...defaults(), ...sanitize(x.cfg) } }));
    } catch { return []; }
  }

  let saved = readSaved();
  let customProfiles = readCustomProfiles();
  let override = null;
  let lastSaveOk = true;

  const persist = (data = saved) => { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(data)); return true; } catch { return false; } };
  const persistCustom = (list = customProfiles) => { try { localStorage.setItem(PROFILES_KEY, JSON.stringify(list)); return true; } catch { return false; } };
  const get = () => ({ ...defaults(), ...saved, ...(override || {}) });
  const exportCfg = () => {
    if (!saved.shareIncludeCfg) return undefined;
    const cur = get();
    return Object.fromEntries(FIELDS.map(f => [f.k, cur[f.k]]));
  };
  const setOverride = raw => { override = sanitize(raw); return override; };
  const clearOverride = () => { override = null; };
  const set = partial => {
    const clean = sanitize(partial);
    const next = { ...saved, ...(clean || {}) };
    if (partial && typeof partial.shareIncludeCfg === "boolean") next.shareIncludeCfg = partial.shareIncludeCfg;
    override = null;
    if (persist(next)) { saved = next; lastSaveOk = true; }
    else { lastSaveOk = false; }
    return get();
  };
  const reset = () => {
    saved = { ...defaults(), shareIncludeCfg: true };
    override = null;
    try { localStorage.removeItem(PROFILE_KEY); lastSaveOk = true; } catch { lastSaveOk = false; }
    return get();
  };

  const listProfiles = () => [...BUILTIN_PRESETS, ...customProfiles];
  function saveNamedProfile(name, rawCfg) {
    const cleanName = String(name || "").trim().slice(0, 60);
    const cleanCfg = sanitize(rawCfg);
    if (!cleanName || !cleanCfg) return null;
    const item = { id: "u_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6), name: cleanName, builtin: false, cfg: { ...defaults(), ...cleanCfg } };
    const next = [item, ...customProfiles.filter(x => x.name !== cleanName)].slice(0, 20);
    if (!persistCustom(next)) { lastSaveOk = false; return null; }
    customProfiles = next;
    lastSaveOk = true;
    return item;
  }
  function deleteNamedProfile(id) {
    const next = customProfiles.filter(x => x.id !== id);
    if (next.length === customProfiles.length) return false;
    if (!persistCustom(next)) { lastSaveOk = false; return false; }
    customProfiles = next;
    lastSaveOk = true;
    return true;
  }
  function applyProfile(id) {
    const found = listProfiles().find(x => x.id === id);
    if (!found) return null;
    return set(found.cfg);
  }

  // Prefixed localStorage adapter for ThemePicker ("vn-securities-calculator.theme").
  const themeStore = {
    get: (k, d) => { try { const v = localStorage.getItem(PREFIX + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); return true; } catch { return false; } },
  };

  function openDialog(onChange) {
    const dlg = $("cfgDlg");
    if (!dlg) return;
    const cur = get();
    dlg.innerHTML = "";
    const h3 = document.createElement("h3"); h3.textContent = T("Tham số Công ty chứng khoán (ví dụ)");
    const sub = document.createElement("p"); sub.className = "dlg-sub"; sub.textContent = T("Giá trị mặc định chỉ là ví dụ tham khảo, lưu riêng trong trình duyệt này (localStorage).");

    const profRow = document.createElement("div"); profRow.className = "dlg-prof-row";
    const profSel = document.createElement("select"); profSel.title = T("Chọn bộ tham số có sẵn hoặc đã lưu");
    const delProfBtn = document.createElement("button"); delProfBtn.type = "button"; delProfBtn.textContent = T("Xoá gói"); delProfBtn.hidden = true;
    const saveAsBtn = document.createElement("button"); saveAsBtn.type = "button"; saveAsBtn.textContent = T("+ Lưu thành gói mới");
    const inputs = new Map();

    const fillInputs = cfg => {
      for (const f of FIELDS) {
        const el = inputs.get(f.k);
        if (el) el.value = Num.fmt(f.type === "pct" ? cfg[f.k] * 100 : cfg[f.k], 6);
      }
    };
    const renderProfileOptions = selectId => {
      profSel.innerHTML = "";
      profSel.add(new Option(T("— Chọn nhanh gói biểu phí —"), ""));
      for (const p of listProfiles()) profSel.add(new Option(p.builtin ? T(p.name) : "★ " + p.name, p.id));
      if (selectId) profSel.value = selectId;
      const picked = listProfiles().find(x => x.id === profSel.value);
      delProfBtn.hidden = !picked || picked.builtin;
    };
    profSel.onchange = () => {
      const picked = listProfiles().find(x => x.id === profSel.value);
      delProfBtn.hidden = !picked || picked.builtin;
      if (picked) fillInputs(picked.cfg);
    };
    delProfBtn.onclick = () => {
      if (!profSel.value) return;
      if (deleteNamedProfile(profSel.value)) { err.hidden = true; renderProfileOptions(""); }
      else { err.textContent = T("Không xoá được gói tham số. Bộ nhớ trình duyệt đầy hoặc bị chặn."); err.hidden = false; }
    };
    profRow.append(profSel, delProfBtn, saveAsBtn);

    const grid = document.createElement("div"); grid.className = "form";
    for (const f of FIELDS) {
      const id = "cfg_" + f.k, lab = document.createElement("label"), fld = document.createElement("div");
      lab.htmlFor = id; lab.textContent = T(f.label); fld.className = "fld";
      const el = document.createElement("input");
      el.id = id; el.type = "text"; el.inputMode = "decimal"; el.autocomplete = "off";
      el.value = Num.fmt(f.type === "pct" ? cur[f.k] * 100 : cur[f.k], 6);
      inputs.set(f.k, el);
      const w = document.createElement("div"), u = document.createElement("span");
      w.className = "unit-wrap"; u.className = "unit"; u.textContent = f.type === "pct" ? "%" : T(f.unit || "");
      w.append(el, u); fld.append(w); grid.append(lab, fld);
    }
    const readForm = () => {
      const next = {};
      let bad = false;
      for (const f of FIELDS) {
        const el = inputs.get(f.k), r = Num.read(el.value);
        const val = f.type === "pct" ? r.value / 100 : r.value;
        const ok = Number.isFinite(val) && val >= f.min && val <= f.max;
        el.classList.toggle("bad", !ok);
        if (!ok) bad = true; else next[f.k] = val;
      }
      return bad ? null : next;
    };
    const err = document.createElement("div"); err.className = "errs"; err.hidden = true;
    saveAsBtn.onclick = () => {
      const next = readForm();
      if (!next) { err.textContent = T("✖ Vui lòng nhập số hợp lệ cho mọi tham số."); err.hidden = false; return; }
      err.hidden = true;
      const name = prompt(T("Đặt tên cho gói tham số này:"), T("Gói biểu phí mới"));
      if (!name || !name.trim()) return;
      const item = saveNamedProfile(name, next);
      if (item) renderProfileOptions(item.id);
      else { err.textContent = T("Không lưu được tham số. Bộ nhớ trình duyệt đầy hoặc bị chặn."); err.hidden = false; }
    };
    renderProfileOptions("");

    const chkLab = document.createElement("label"); chkLab.className = "chk dlg-chk";
    const chk = document.createElement("input"); chk.type = "checkbox"; chk.checked = saved.shareIncludeCfg;
    chkLab.append(chk, document.createTextNode(" " + T("Kèm tham số phí Công ty chứng khoán trong link chia sẻ")));
    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const resetBtn = document.createElement("button"); resetBtn.type = "button"; resetBtn.textContent = T("↺ Đặt lại mặc định ví dụ");
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push"; closeBtn.textContent = T("Đóng");
    const saveBtn = document.createElement("button"); saveBtn.type = "button"; saveBtn.className = "main"; saveBtn.textContent = T("Lưu tham số");
    resetBtn.onclick = () => { reset(); dlg.close(); if (onChange) onChange("reset"); };
    closeBtn.onclick = () => dlg.close();
    saveBtn.onclick = () => {
      const next = readForm();
      if (!next) { err.textContent = T("✖ Vui lòng nhập số hợp lệ cho mọi tham số."); err.hidden = false; return; }
      set({ ...next, shareIncludeCfg: chk.checked });
      if (!lastSaveOk) { err.textContent = T("Không lưu được tham số. Bộ nhớ trình duyệt đầy hoặc bị chặn."); err.hidden = false; return; }
      err.hidden = true;
      dlg.close();
      if (onChange) onChange("save");
    };
    acts.append(resetBtn, closeBtn, saveBtn);
    dlg.append(h3, sub, profRow, grid, chkLab, err, acts);
    dlg.showModal();
  }

  return { FIELDS, BUILTIN_PRESETS, defaults, sanitize, get, exportCfg, set, reset, setOverride, clearOverride, listProfiles, saveNamedProfile, deleteNamedProfile, applyProfile, openDialog, themeStore, lastSaveOk: () => lastSaveOk };
})();
