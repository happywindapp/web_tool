// Sao lưu & khôi phục dữ liệu cá nhân (hồ sơ Tôi, ghi chú, sự kiện hằng năm, báo thức, yêu thích, cấu hình) dưới dạng file JSON offline.
const BackupData = (() => {
  const esc = s => Dom.esc(s);
  const KEYS = ["me", "profiles", "notes", "dayNotes", "annualEvents", "alarms", "alarmOpts", "topics", "favorites", "simCompare", "remindDays", "remindMoon", "wxPlace", "wxHere", "cc", "moon", "wx", "trading", "trdEvents", "horoView", "readsTab"];
  let o, pending = null;

  function collect() {
    const data = {};
    for (const k of KEYS) {
      const v = o.store.get(k, undefined);
      if (v !== undefined) data[k] = v;
    }
    return { app: "vietnamese-lunar-calendar", version: 1, exportedAt: new Date().toISOString(), data };
  }

  function countSummary(d) {
    const arr = k => Array.isArray(d[k]) ? d[k].length : 0;
    const favCount = d.favorites && typeof d.favorites === "object"
      ? Object.values(d.favorites).reduce((sum, x) => sum + (Array.isArray(x) ? x.length : 0), 0) : 0;
    return [
      d.me ? T("Hồ sơ Tôi: có") : T("Hồ sơ Tôi: chưa có"),
      T("{n} hồ sơ gia đình", { n: arr("profiles") }),
      T("{n} ghi chú chung", { n: arr("notes") }),
      T("{n} ghi chú theo ngày", { n: arr("dayNotes") }),
      T("{n} sự kiện hằng năm", { n: arr("annualEvents") }),
      T("{n} báo thức", { n: arr("alarms") }),
      T("{n} mục yêu thích", { n: favCount }),
      T("{n} số SIM so sánh", { n: arr("simCompare") }),
    ];
  }

  // Validate imported JSON strictly: only known keys are kept, array fields sanitized on reload by each module.
  function parseBackup(text) {
    let raw;
    try { raw = JSON.parse(String(text || "")); } catch { return { error: "File JSON không đúng cú pháp." }; }
    if (!raw || typeof raw !== "object" || raw.app !== "vietnamese-lunar-calendar" || !raw.data || typeof raw.data !== "object" || Array.isArray(raw.data)) {
      return { error: "File không phải bản sao lưu của Lịch vạn niên." };
    }
    const clean = {};
    for (const k of KEYS) if (Object.prototype.hasOwnProperty.call(raw.data, k)) clean[k] = raw.data[k];
    return { data: clean, exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "" };
  }

  function mergeArraysById(cur, inc) {
    const a = Array.isArray(cur) ? cur : [], b = Array.isArray(inc) ? inc : [];
    const map = new Map();
    for (const x of a) if (x && typeof x.id === "string") map.set(x.id, x);
    for (const x of b) if (x && typeof x.id === "string") map.set(x.id, x);
    return [...map.values()];
  }

  function applyImport(mode) {
    if (!pending) return;
    const d = pending.data;
    if (mode === "replace") {
      for (const k of KEYS) {
        if (Object.prototype.hasOwnProperty.call(d, k)) o.store.set(k, d[k]);
        else if (o.store.remove) o.store.remove(k);
      }
    } else {
      for (const k of ["profiles", "notes", "dayNotes", "annualEvents", "alarms"]) {
        if (Array.isArray(d[k])) o.store.set(k, mergeArraysById(o.store.get(k, []), d[k]).slice(0, k === "profiles" ? 50 : 10000));
      }
      if (Array.isArray(d.simCompare)) {
        const cur = Array.isArray(o.store.get("simCompare", [])) ? o.store.get("simCompare", []) : [];
        const merged = [...new Set([...cur, ...d.simCompare].filter(x => typeof x === "string"))].slice(0, 50);
        o.store.set("simCompare", merged);
      }
      if (d.favorites && typeof d.favorites === "object") {
        const cur = o.store.get("favorites", {}) || {}, next = { ...cur };
        for (const [kind, vals] of Object.entries(d.favorites)) {
          if (Array.isArray(vals)) next[kind] = [...new Set([...(Array.isArray(cur[kind]) ? cur[kind] : []), ...vals])];
        }
        o.store.set("favorites", next);
      }
      for (const k of ["me", "alarmOpts", "topics", "remindDays", "remindMoon", "wxPlace", "wxHere", "cc", "moon", "wx", "trading", "trdEvents", "horoView", "readsTab"]) {
        if (d[k] !== undefined && d[k] !== null) o.store.set(k, d[k]);
      }
    }
    pending = null;
    $("bkPreview").innerHTML = "";
    $("bkApplyRow").hidden = true;
    o.onRestore();
    $("bkDlg").close();
    o.note(() => T("✔ Đã khôi phục dữ liệu cá nhân."), "good");
  }

  function downloadExport() {
    const snap = collect();
    const d = new Date(), pad = n => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(snap, null, 2)], { type: "application/json;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `lich-van-nien-backup-${stamp}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    o.note(() => T("✔ Đã xuất bản sao lưu JSON."), "good");
  }

  function open() {
    pending = null;
    $("bkFile").value = "";
    $("bkErr").textContent = "";
    $("bkPreview").innerHTML = "";
    $("bkApplyRow").hidden = true;
    const cur = collect().data;
    $("bkCurrent").innerHTML = countSummary(cur).map(x => `<span class="tag">${esc(x)}</span>`).join(" ");
    $("bkDlg").showModal();
  }

  // opts: { store, note, onRestore }
  function init(opts) {
    o = opts;
    $("bkClose").onclick = () => $("bkDlg").close();
    $("bkExport").onclick = downloadExport;
    $("bkMerge").onclick = () => applyImport("merge");
    $("bkReplace").onclick = () => { if (confirm(T("Thay thế toàn bộ dữ liệu cá nhân hiện tại bằng file này?"))) applyImport("replace"); };
    $("bkFile").onchange = async e => {
      const f = e.target.files && e.target.files[0];
      $("bkErr").textContent = ""; $("bkPreview").innerHTML = ""; $("bkApplyRow").hidden = true; pending = null;
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) { $("bkErr").textContent = "✖ " + T("File sao lưu quá lớn (tối đa 2 MB)."); return; }
      const parsed = parseBackup(await f.text());
      if (parsed.error) { $("bkErr").textContent = "✖ " + T(parsed.error); return; }
      pending = parsed;
      $("bkPreview").innerHTML = `<p><b>${esc(T("Nội dung trong file:"))}</b></p><div class="tags">${countSummary(parsed.data).map(x => `<span class="tag good">${esc(x)}</span>`).join(" ")}</div>`;
      $("bkApplyRow").hidden = false;
    };
  }

  return { init, open, collect, parseBackup };
})();
