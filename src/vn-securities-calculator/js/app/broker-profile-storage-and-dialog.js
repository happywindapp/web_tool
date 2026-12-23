// Brokerage fee & margin parameters (example defaults stored locally in vn-securities-calculator.profile) + modal dialog.
const SecProfile = (() => {
  const PREFIX = "vn-securities-calculator.";
  const PROFILE_KEY = PREFIX + "profile";
  const FIELDS = [
    { k: "brokerFeeRate", label: "Phí môi giới cổ phiếu / ETF / CW", type: "pct", def: 0.0015, min: 0, max: 0.1 },
    { k: "bondBrokerFeeRate", label: "Phí môi giới trái phiếu", type: "pct", def: 0.0002, min: 0, max: 0.1 },
    { k: "marginImr", label: "Tỷ lệ ký quỹ ban đầu (IMR)", type: "pct", def: 0.5, min: 0.01, max: 1 },
    { k: "marginMmr", label: "Tỷ lệ ký quỹ duy trì (MMR)", type: "pct", def: 0.3, min: 0.01, max: 1 },
    { k: "marginForceSell", label: "Ngưỡng xử lý tài sản (Force sell)", type: "pct", def: 0.25, min: 0.01, max: 1 },
    { k: "derivBrokerFee", label: "Phí môi giới phái sinh (đ/HĐ)", type: "num", unit: "đ/HĐ", def: 1000, min: 0, max: 1e6 },
    { k: "derivImRate", label: "Tỷ lệ ký quỹ ban đầu HĐTL chỉ số", type: "pct", def: 0.17, min: 0.01, max: 1 },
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

  let saved = readSaved();
  let override = null;

  const persist = () => { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(saved)); return true; } catch { return false; } };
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
    if (clean) saved = { ...saved, ...clean };
    if (partial && typeof partial.shareIncludeCfg === "boolean") saved.shareIncludeCfg = partial.shareIncludeCfg;
    override = null;
    persist();
    return get();
  };
  const reset = () => {
    saved = { ...defaults(), shareIncludeCfg: true };
    override = null;
    try { localStorage.removeItem(PROFILE_KEY); } catch { /* storage blocked */ }
    return get();
  };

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
    const grid = document.createElement("div"); grid.className = "form";
    const inputs = new Map();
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
    const chkLab = document.createElement("label"); chkLab.className = "chk dlg-chk";
    const chk = document.createElement("input"); chk.type = "checkbox"; chk.checked = saved.shareIncludeCfg;
    chkLab.append(chk, document.createTextNode(" " + T("Kèm tham số phí Công ty chứng khoán trong link chia sẻ")));
    const err = document.createElement("div"); err.className = "errs"; err.hidden = true;
    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const resetBtn = document.createElement("button"); resetBtn.type = "button"; resetBtn.textContent = T("↺ Đặt lại mặc định ví dụ");
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push"; closeBtn.textContent = T("Đóng");
    const saveBtn = document.createElement("button"); saveBtn.type = "button"; saveBtn.className = "main"; saveBtn.textContent = T("Lưu tham số");
    resetBtn.onclick = () => {
      reset();
      dlg.close();
      if (onChange) onChange("reset");
    };
    closeBtn.onclick = () => dlg.close();
    saveBtn.onclick = () => {
      const next = { shareIncludeCfg: chk.checked };
      let bad = false;
      for (const f of FIELDS) {
        const el = inputs.get(f.k), r = Num.read(el.value);
        const val = f.type === "pct" ? r.value / 100 : r.value;
        const ok = Number.isFinite(val) && val >= f.min && val <= f.max;
        el.classList.toggle("bad", !ok);
        if (!ok) bad = true; else next[f.k] = val;
      }
      if (bad) { err.textContent = T("✖ Vui lòng nhập số hợp lệ cho mọi tham số."); err.hidden = false; return; }
      set(next);
      dlg.close();
      if (onChange) onChange("save");
    };
    acts.append(resetBtn, closeBtn, saveBtn);
    dlg.append(h3, sub, grid, chkLab, err, acts);
    dlg.showModal();
  }

  return { FIELDS, defaults, sanitize, get, exportCfg, set, reset, setOverride, clearOverride, openDialog, themeStore };
})();
