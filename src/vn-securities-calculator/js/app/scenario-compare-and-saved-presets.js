// Scenario A vs B pinning/comparison, personal saved scenarios (localStorage + JSON export/import), and draft auto-save.
const SecTools = (() => {
  const SAVED_KEY = "vn-securities-calculator.saved";
  const DRAFT_KEY = "vn-securities-calculator.draft";
  let pinned = null;

  const fmtResult = r => (r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : ""));

  function pin(snap, title, res) {
    if (!snap || !res) return null;
    pinned = {
      snap: structuredClone(snap),
      title: String(title || ""),
      results: (res.results || []).map(r => ({ ...r })),
      at: new Date().toLocaleTimeString(),
    };
    return pinned;
  }
  const getPin = () => pinned;
  const clearPin = () => { pinned = null; };

  function diffInputs(a, b, fields = []) {
    const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    const diffs = [];
    for (const k of keys) {
      const va = a ? a[k] : undefined, vb = b ? b[k] : undefined;
      if (JSON.stringify(va) !== JSON.stringify(vb)) {
        const field = fields.find(f => f.k === k);
        function show(x) {
          if (x === "" || x == null) return "—";
          if (typeof x !== "number") return String(x).slice(0, 42);
          return field?.type === "pct" ? Num.fmt(x * 100, 6) + "%" : Num.fmt(x, 6);
        }
        diffs.push({ k: field ? T(field.label) : k, a: show(va), b: show(vb) });
      }
    }
    return diffs;
  }

  function buildCompareRows(aRes, bRes) {
    const bMap = new Map((bRes || []).map(r => [r.label, r]));
    const seen = new Set();
    const rows = [];
    for (const ra of aRes || []) {
      seen.add(ra.label);
      const rb = bMap.get(ra.label) || null;
      let deltaText = "—", pctText = "—";
      if (rb && typeof ra.v === "number" && typeof rb.v === "number" && Number.isFinite(ra.v) && Number.isFinite(rb.v)) {
        const d = rb.v - ra.v;
        const sign = d > 0 ? "+" : "";
        deltaText = ra.pct ? sign + Num.pct(d, ra.d) : sign + Num.fmt(d, ra.d) + (ra.unit ? " " + T(ra.unit) : "");
        if (Math.abs(ra.v) > 1e-12) pctText = (d / Math.abs(ra.v) > 0 ? "+" : "") + Num.pct(d / Math.abs(ra.v), 2);
      }
      rows.push({ label: ra.label, a: fmtResult(ra), b: rb ? fmtResult(rb) : "—", delta: deltaText, pct: pctText });
    }
    for (const rb of bRes || []) {
      if (!seen.has(rb.label)) rows.push({ label: rb.label, a: "—", b: fmtResult(rb), delta: "—", pct: "—" });
    }
    return rows;
  }

  function renderCompare(box, curSnap, curTitle, curRes, onLoadPin, onClear, fields) {
    if (!pinned || !box) return;
    const card = document.createElement("div"); card.className = "cmp-card";
    const head = document.createElement("div"); head.className = "cmp-head";
    const h = document.createElement("h3");
    h.textContent = T("📌 So sánh kịch bản A (đã ghim) vs B (hiện tại)");
    const btns = document.createElement("div"); btns.className = "cmp-acts";
    const loadBtn = document.createElement("button"); loadBtn.type = "button"; loadBtn.textContent = T("↩ Nạp lại A");
    loadBtn.onclick = () => { if (onLoadPin) onLoadPin(structuredClone(pinned.snap)); };
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.textContent = T("✕ Bỏ ghim");
    closeBtn.onclick = () => { clearPin(); if (onClear) onClear(); };
    btns.append(loadBtn, closeBtn);
    head.append(h, btns);
    card.append(head);

    const sub = document.createElement("div"); sub.className = "cmp-sub";
    sub.textContent = T("A: {a} ({t}) · B: {b}", { a: T(pinned.title), t: pinned.at, b: T(curTitle || "") });
    card.append(sub);

    const inDiffs = pinned.snap.calc === curSnap.calc ? diffInputs(pinned.snap.inputs, curSnap.inputs, fields) : [];
    if (inDiffs.length) {
      const p = document.createElement("div"); p.className = "cmp-diff";
      p.textContent = T("Đầu vào thay đổi: ") + inDiffs.slice(0, 6).map(x => `${x.k}: ${x.a} → ${x.b}`).join(" · ");
      card.append(p);
    }

    const rows = buildCompareRows(pinned.results, curRes ? curRes.results : []);
    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid";
    tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
    for (const col of ["Chỉ tiêu", "Kịch bản A", "Kịch bản B", "Chênh lệch (B − A)", "% đổi"]) {
      const th = document.createElement("th"); th.textContent = T(col); tbl.tHead.rows[0].append(th);
    }
    for (const r of rows) {
      const tr = document.createElement("tr");
      for (const [txt, cls] of [[T(r.label), "l"], [r.a, ""], [r.b, ""], [r.delta, ""], [r.pct, ""]]) {
        const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
      }
      tbl.tBodies[0].append(tr);
    }
    wrap.append(tbl); card.append(wrap);
    box.prepend(card);
  }

  function listSaved() {
    try {
      const arr = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
      if (!Array.isArray(arr)) return [];
      return arr.filter(x => x && typeof x.id === "string" && typeof x.name === "string" && x.snap && x.snap.v === 1).slice(0, 40);
    } catch { return []; }
  }
  const writeSaved = list => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 40))); return true; } catch { return false; } };

  function persist(next, approve) {
    const dropped = next.slice(40).map(x => x.name);
    if (dropped.length && !approve?.(T("Tối đa 40 kịch bản. Tiếp tục sẽ loại: {names}. Bạn có đồng ý?", { names: dropped.join(", ") })))
      return T("Đã huỷ. Danh sách kịch bản không đổi.");
    return writeSaved(next) ? null : T("Không lưu được kịch bản. Bộ nhớ trình duyệt đầy hoặc bị chặn.");
  }

  function saveScenario(name, snap, title, approve) {
    const clean = String(name || "").trim().slice(0, 80);
    if (!clean || !snap || snap.v !== 1) return { item: null, error: T("Hãy nhập tên kịch bản hợp lệ.") };
    const item = {
      id: "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      name: clean,
      title: String(title || ""),
      savedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      snap: structuredClone(snap),
    };
    const next = [item, ...listSaved().filter(x => x.name !== clean)];
    const error = persist(next, approve);
    return { item: error ? null : item, error };
  }

  function deleteScenario(id) {
    const prev = listSaved();
    const next = prev.filter(x => x.id !== id);
    if (next.length !== prev.length) return writeSaved(next);
    return false;
  }

  function exportSavedJson() {
    return JSON.stringify({ v: 1, kind: "vn-securities-calculator-saved", exportedAt: new Date().toISOString(), items: listSaved() }, null, 2);
  }

  function importSavedJson(text, approve) {
    let parsed;
    try { parsed = JSON.parse(String(text || "")); } catch { return { added: 0, error: T("✖ File JSON không hợp lệ.") }; }
    const rawItems = Array.isArray(parsed) ? parsed : Array.isArray(parsed && parsed.items) ? parsed.items : null;
    if (!rawItems) return { added: 0, error: T("✖ Không tìm thấy danh sách kịch bản trong JSON.") };
    const existing = listSaved();
    const byName = new Map();
    let added = 0;
    for (const x of rawItems) {
      if (!x || typeof x.name !== "string" || !x.snap || x.snap.v !== 1 || typeof x.snap.tab !== "string") continue;
      const item = {
        id: typeof x.id === "string" ? x.id : "s_" + Date.now().toString(36) + "_" + added,
        name: x.name.trim().slice(0, 80),
        title: String(x.title || ""),
        savedAt: String(x.savedAt || ""),
        snap: x.snap,
      };
      if (!item.name) continue;
      byName.set(item.name, item);
      added++;
    }
    const next = [...byName.values(), ...existing.filter(x => !byName.has(x.name))];
    const error = persist(next, approve);
    return { added: error ? 0 : Math.min(byName.size, 40), error };
  }

  function saveDraft(snap) {
    if (!snap || snap.v !== 1) return false;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, tab: snap.tab, calc: snap.calc, inputs: snap.inputs })); return true; } catch { return false; }
  }
  function readDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      return d && d.v === 1 && typeof d.tab === "string" ? d : null;
    } catch { return null; }
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } }

  function openSavedDialog({ getSnapshot, getTitle, onLoad, say }) {
    const dlg = $("toolDlg");
    if (!dlg) return;
    const renderBody = () => {
      dlg.innerHTML = "";
      const h3 = document.createElement("h3"); h3.textContent = T("⭐ Kịch bản cá nhân đã lưu");
      const sub = document.createElement("p"); sub.className = "dlg-sub";
      sub.textContent = T("Lưu cục bộ trong trình duyệt này (localStorage) để mở lại nhanh sau khi tải lại trang.");
      const addRow = document.createElement("div"); addRow.className = "dlg-prof-row";
      const nameIn = document.createElement("input"); nameIn.type = "text"; nameIn.placeholder = T("Tên kịch bản (vd: TPRL lô 10 tỷ)");
      nameIn.value = T(getTitle() || "");
      const saveBtn = document.createElement("button"); saveBtn.type = "button"; saveBtn.className = "main"; saveBtn.textContent = T("+ Lưu hiện tại");
      const errorBox = document.createElement("div");
      errorBox.className = "errs"; errorBox.setAttribute("role", "alert"); errorBox.hidden = true;
      const report = text => { errorBox.textContent = text; errorBox.hidden = false; };
      saveBtn.onclick = () => {
        const { item: it, error } = saveScenario(nameIn.value, getSnapshot(), getTitle(), msg => confirm(msg));
        if (error) return report(error);
        if (it) { say("good", "✔ Đã lưu kịch bản “{name}”.", { name: it.name }); renderBody(); }
      };
      addRow.append(nameIn, saveBtn);

      const listBox = document.createElement("div"); listBox.className = "saved-list";
      const items = listSaved();
      if (!items.length) {
        const em = document.createElement("p"); em.className = "dlg-sub"; em.textContent = T("Chưa có kịch bản nào được lưu.");
        listBox.append(em);
      } else {
        for (const it of items) {
          const row = document.createElement("div"); row.className = "saved-row";
          const info = document.createElement("div"); info.className = "saved-meta";
          const nm = document.createElement("b"); nm.textContent = it.name;
          const dt = document.createElement("span"); dt.textContent = `${T(it.title)} · ${it.savedAt}`;
          info.append(nm, dt);
          const openB = document.createElement("button"); openB.type = "button"; openB.textContent = T("Mở");
          openB.onclick = () => { dlg.close(); if (onLoad) onLoad(it.snap, it.name); };
          const delB = document.createElement("button"); delB.type = "button"; delB.textContent = T("Xoá");
          delB.onclick = () => deleteScenario(it.id) ? renderBody() : report(T("Không lưu được kịch bản. Bộ nhớ trình duyệt đầy hoặc bị chặn."));
          row.append(info, openB, delB);
          listBox.append(row);
        }
      }

      const acts = document.createElement("div"); acts.className = "dlg-acts";
      const expBtn = document.createElement("button"); expBtn.type = "button"; expBtn.textContent = T("⬇ Xuất JSON");
      expBtn.onclick = () => {
        const blob = new Blob([exportSavedJson()], { type: "application/json;charset=utf-8" });
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "vn-securities-saved.json";
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };
      const impBtn = document.createElement("button"); impBtn.type = "button"; impBtn.textContent = T("⬆ Nhập JSON");
      impBtn.onclick = () => {
        const fIn = document.createElement("input"); fIn.type = "file"; fIn.accept = ".json,application/json";
        fIn.onchange = async () => {
          const f = fIn.files && fIn.files[0];
          if (!f) return;
          const res = importSavedJson(await f.text(), msg => confirm(msg));
          if (res.error) report(res.error);
          else { say("good", "✔ Đã nhập {n} kịch bản.", { n: res.added }); renderBody(); }
        };
        fIn.click();
      };
      const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push"; closeBtn.textContent = T("Đóng");
      closeBtn.onclick = () => dlg.close();
      acts.append(expBtn, impBtn, closeBtn);
      dlg.append(h3, sub, addRow, errorBox, listBox, acts);
    };
    renderBody();
    dlg.showModal();
  }

  return { diffInputs, pin, getPin, clearPin, buildCompareRows, renderCompare, listSaved, saveScenario, deleteScenario, exportSavedJson, importSavedJson, saveDraft, readDraft, clearDraft, openSavedDialog };
})();
