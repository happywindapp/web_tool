// Bond Terms Book UI: "Mã TP" bar inside BondForm and management dialog (search, undo delete, JSON import/export, Excel paste preview).
const BondBookUi = (() => {
  const STATUS_LABEL = { add: "Thêm mới", update: "Thay đổi", same: "Không đổi", error: "Lỗi" };
  let activeSym = "";
  const openedCalcs = new Set();

  const specDefaults = spec => {
    try { return typeof spec.defaults === "function" ? spec.defaults({ profile: SecApp.profile() }) : Calc.defaults(spec); }
    catch { return Calc.defaults(spec); }
  };

  function matchesDefaults(spec, vals) {
    const defs = specDefaults(spec);
    return BondBook.specTermKeys(spec).every(k => {
      const a = vals ? vals[k] : undefined, b = defs ? defs[k] : undefined;
      if ((a === "" || a == null) && (b === "" || b == null)) return true;
      return typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 1e-10 : String(a ?? "").trim() === String(b ?? "").trim();
    });
  }

  function resetSession() { activeSym = ""; openedCalcs.clear(); }
  function getActiveSym() { return activeSym; }
  function setActiveSym(sym) { activeSym = BondBook.normalizeSym(sym); }
  function markOpened(calcId) { if (calcId) openedCalcs.add(calcId); }

  // Called at the start of BondForm.renderForm: auto-fills only the first time a calc is opened with untouched defaults.
  function maybeAutoFill(spec, vals) {
    if (!spec || !spec.id) return false;
    const first = !openedCalcs.has(spec.id);
    openedCalcs.add(spec.id);
    if (!first || !activeSym) return false;
    if (typeof SecLink !== "undefined" && SecLink.wasResolved && SecLink.wasResolved()) return false;
    const rec = BondBook.get(activeSym);
    if (!rec || !matchesDefaults(spec, vals)) return false;
    const diffs = BondBook.diffTerms(spec, vals, rec.terms);
    if (!diffs.length) return false;
    if (typeof SecLink !== "undefined" && typeof SecApp !== "undefined") SecLink.keepBackup(SecApp.snapshot());
    const applied = BondBook.applyTerms(spec, vals, rec.terms);
    Object.assign(vals, applied.vals);
    return applied.changed.length > 0;
  }

  function fillDatalist(dl) {
    if (!dl) return;
    dl.textContent = "";
    const frag = document.createDocumentFragment();
    for (const it of BondBook.list()) {
      const opt = document.createElement("option");
      opt.value = it.sym;
      frag.append(opt);
    }
    dl.append(frag);
  }

  function updateDiff(bar, spec, vals, onReload, onUpdate) {
    if (!bar) return;
    const box = bar.querySelector(".bond-book-diff");
    if (!box) return;
    const rec = activeSym ? BondBook.get(activeSym) : null;
    const diffs = rec ? BondBook.diffTerms(spec, vals, rec.terms) : [];
    const missing = rec ? BondBook.missingTerms(spec, rec.terms) : [];
    if (!diffs.length && !missing.length) { box.hidden = true; box.textContent = ""; return; }
    box.hidden = false;
    box.textContent = "";
    const txt = document.createElement("span");
    txt.className = "bond-book-diff-text";
    const names = list => list.map(d => T(d.label)).join(", ");
    txt.textContent = [
      diffs.length ? T("Khác hồ sơ ({s}): {fields}", { s: rec.sym, fields: names(diffs) }) : "",
      missing.length ? T("Hồ sơ {s} chưa có: {fields}. Form đang giữ giá trị cũ, hãy kiểm tra lại.", { s: rec.sym, fields: names(missing) }) : "",
    ].filter(Boolean).join(" · ");
    const acts = document.createElement("span");
    acts.className = "bond-book-diff-acts";
    const reloadBtn = document.createElement("button");
    reloadBtn.type = "button"; reloadBtn.textContent = T("Lấy lại");
    reloadBtn.onclick = onReload;
    const updateBtn = document.createElement("button");
    updateBtn.type = "button"; updateBtn.textContent = T("Cập nhật hồ sơ");
    updateBtn.onclick = onUpdate;
    if (diffs.length) acts.append(reloadBtn);
    acts.append(updateBtn);
    box.append(txt, acts);
  }

  function showMsg(bar, text, isErr) {
    const el = bar && bar.querySelector(".bond-book-msg");
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ""; el.className = "bond-book-msg"; return; }
    el.hidden = false;
    el.className = "bond-book-msg" + (isErr ? " bad" : " ok");
    el.textContent = text;
  }

  function createBar(spec, vals, onChange, rerender) {
    const bar = document.createElement("div");
    bar.className = "bond-book-bar";
    const row = document.createElement("div");
    row.className = "bond-book-row";
    const lab = document.createElement("label");
    lab.className = "bond-book-lbl";
    lab.htmlFor = "bondBookSym";
    lab.textContent = T("Mã TP");
    const inp = document.createElement("input");
    inp.id = "bondBookSym";
    inp.type = "text";
    inp.autocomplete = "off";
    inp.setAttribute("list", "bondBookSymbols");
    inp.placeholder = T("Vd: TPCP29");
    inp.value = activeSym;
    const dl = document.createElement("datalist");
    dl.id = "bondBookSymbols";
    fillDatalist(dl);

    const loadBtn = document.createElement("button");
    loadBtn.type = "button"; loadBtn.textContent = T("Lấy điều khoản");
    const saveBtn = document.createElement("button");
    saveBtn.type = "button"; saveBtn.textContent = T("Lưu vào hồ sơ");
    const canSave = BondBook.hasTermsForSpec(spec);
    saveBtn.disabled = !canSave;
    if (!canSave) saveBtn.title = T("Phép tính này không có điều khoản trái phiếu để lưu.");
    const mgmtBtn = document.createElement("button");
    mgmtBtn.type = "button"; mgmtBtn.textContent = T("📇 Quản lý");

    const diffBox = document.createElement("div");
    diffBox.className = "bond-book-diff"; diffBox.hidden = true;
    const msgBox = document.createElement("div");
    msgBox.className = "bond-book-msg"; msgBox.setAttribute("role", "alert"); msgBox.hidden = true;

    const applySym = symRaw => {
      const sym = BondBook.normalizeSym(symRaw);
      if (!sym) { showMsg(bar, T("Nhập mã TP trước khi lấy điều khoản."), true); return; }
      const rec = BondBook.get(sym);
      if (!rec) { showMsg(bar, T("Không tìm thấy mã “{s}”.", { s: sym }), true); return; }
      if (typeof SecLink !== "undefined" && typeof SecApp !== "undefined") SecLink.keepBackup(SecApp.snapshot());
      const applied = BondBook.applyTerms(spec, vals, rec.terms);
      Object.assign(vals, applied.vals);
      activeSym = rec.sym;
      openedCalcs.add(spec.id);
      rerender();
      onChange();
      SecApp.say("good", "✔ Đã nạp điều khoản mã “{s}”.", { s: rec.sym });
    };

    const saveCurrent = (symRaw, msgKey) => {
      const sym = BondBook.normalizeSym(symRaw);
      if (!sym) { showMsg(bar, T("Nhập mã TP trước khi lưu."), true); return; }
      const res = BondBook.upsert(sym, BondBook.extractFromForm(spec, vals));
      if (!res.ok) { showMsg(bar, res.error, true); SecApp.say("bad", res.error); return; }
      activeSym = res.item.sym;
      inp.value = res.item.sym;
      openedCalcs.add(spec.id);
      fillDatalist(dl);
      refreshDiff();
      showMsg(bar, T(msgKey, { s: res.item.sym }), false);
      SecApp.say("good", msgKey, { s: res.item.sym });
    };

    const refreshDiff = () => updateDiff(
      bar, spec, vals,
      () => applySym(activeSym),
      () => saveCurrent(activeSym, "✔ Đã cập nhật hồ sơ mã “{s}”.")
    );

    loadBtn.onclick = () => applySym(inp.value);
    saveBtn.onclick = () => saveCurrent(inp.value, "✔ Đã lưu hồ sơ mã “{s}”.");
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); applySym(inp.value); } });
    mgmtBtn.onclick = () => openDialog({
      onSelect: sym => applySym(sym),
      onChanged: () => { fillDatalist(dl); refreshDiff(); },
    });

    row.append(lab, inp, dl, loadBtn, saveBtn, mgmtBtn);
    bar.append(row, diffBox, msgBox);
    bar._refreshDiff = refreshDiff;
    refreshDiff();
    return bar;
  }

  function refreshDiff(box) {
    const bar = box && box.querySelector && box.querySelector(".bond-book-bar");
    if (bar && typeof bar._refreshDiff === "function") bar._refreshDiff();
  }

  function buildPreviewNode(preview, onApply, onCancel) {
    const wrap = document.createElement("div");
    wrap.className = "bond-book-preview";
    if (preview.fatal) {
      const err = document.createElement("div");
      err.className = "errs"; err.textContent = preview.fatal;
      wrap.append(err);
      return wrap;
    }
    const count = { add: 0, update: 0, same: 0, error: 0 };
    for (const r of preview.rows) count[r.status]++;
    const sum = document.createElement("p");
    sum.className = "dlg-sub bond-book-pv-sum";
    sum.textContent = T("Thêm mới {a} · Cập nhật {u} · Không đổi {s} · Lỗi {e}", {
      a: count.add, u: count.update, s: count.same, e: count.error,
    });
    wrap.append(sum);
    if (preview.notes && preview.notes.length) {
      const n = document.createElement("div");
      n.className = "bond-warn"; n.textContent = preview.notes.join(" ");
      wrap.append(n);
    }
    const tw = document.createElement("div"); tw.className = "tbl-wrap bond-book-pv-tbl";
    const tbl = document.createElement("table"); tbl.className = "grid";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const c of [T("Dòng"), T("Mã TP"), T("Trạng thái"), T("Chi tiết thay đổi")]) {
      const th = document.createElement("th"); th.textContent = c; hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    const frag = document.createDocumentFragment();
    for (const r of preview.rows) {
      const tr = document.createElement("tr");
      const detail = r.status === "error" ? r.error
        : r.status === "update" ? r.changes.map(c => T(c.label) + ": " + c.from + " → " + c.to).join("; ")
        : r.status === "add" ? [BondBook.formatTerm("bondType", r.terms.bondType), BondBook.formatTerm("par", r.terms.par), BondBook.formatTerm("rate", r.terms.rate), r.terms.maturity || "—"].join(" · ")
        : "—";
      for (const [txt, cls] of [[String(r.line), ""], [r.sym || "—", "l"], [T(STATUS_LABEL[r.status]), r.status], [detail, "l"]]) {
        const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
      }
      frag.append(tr);
    }
    tbody.append(frag);
    tbl.append(thead, tbody);
    tw.append(tbl);
    wrap.append(tw);
    const acts = document.createElement("div"); acts.className = "bond-book-pv-acts";
    const applyBtn = document.createElement("button");
    applyBtn.type = "button"; applyBtn.className = "main"; applyBtn.textContent = T("Áp dụng thay đổi");
    applyBtn.disabled = count.add + count.update === 0;
    applyBtn.onclick = () => onApply(preview.rows);
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button"; cancelBtn.textContent = T("Huỷ");
    cancelBtn.onclick = onCancel;
    acts.append(applyBtn, cancelBtn);
    wrap.append(acts);
    return wrap;
  }

  function openDialog({ onSelect, onChanged } = {}) {
    const dlg = $("toolDlg");
    if (!dlg) return;
    let query = "", showPaste = false, preview = null, alertMsg = "", alertBad = true;

    const renderBody = () => {
      dlg.textContent = "";
      const h3 = document.createElement("h3"); h3.textContent = T("📇 Quản lý hồ sơ trái phiếu");
      const sub = document.createElement("p"); sub.className = "dlg-sub";
      sub.textContent = T("Lưu điều khoản cố định của từng mã (tối đa 500 mã) trong localStorage. Không lưu giá, lợi suất, ngày GD/thanh toán hay phí.");

      const loaded = BondBook.readAll();
      const alertBox = document.createElement("div");
      alertBox.className = "errs"; alertBox.setAttribute("role", "alert");
      const msgText = alertMsg || loaded.error || "";
      alertBox.hidden = !msgText;
      if (msgText) {
        alertBox.className = alertBad || !alertMsg ? "errs" : "bond-book-msg ok";
        alertBox.textContent = msgText;
      }

      const tools = document.createElement("div"); tools.className = "dlg-prof-row";
      const searchIn = document.createElement("input");
      searchIn.type = "search"; searchIn.placeholder = T("Tìm mã TP…"); searchIn.value = query;
      const undoBtn = document.createElement("button");
      undoBtn.type = "button"; undoBtn.textContent = T("↩ Hoàn tác xoá");
      undoBtn.disabled = !BondBook.canUndoDelete();
      undoBtn.onclick = () => {
        const res = BondBook.undoDelete();
        if (!res.ok) { alertMsg = res.error; alertBad = true; renderBody(); return; }
        alertMsg = T("✔ Đã hoàn tác xoá mã “{s}”.", { s: res.item.sym }); alertBad = false;
        if (onChanged) onChanged();
        renderBody();
      };
      const countLbl = document.createElement("span"); countLbl.className = "bond-book-count";
      countLbl.textContent = T("Đã lưu {n}/{max} mã.", { n: loaded.items.length, max: BondBook.MAX_ITEMS });
      tools.append(searchIn, undoBtn, countLbl);

      const pasteBox = document.createElement("div"); pasteBox.className = "bond-book-paste"; pasteBox.hidden = !showPaste;
      const pHint = document.createElement("p"); pHint.className = "dlg-sub";
      pHint.textContent = T("Dán bảng Excel: Mã TP, Loại TP, Mệnh giá, Coupon%, f, Phát hành, Đáo hạn, Basis (có thể có tiêu đề VI/EN để đảo hoặc thêm cột).");
      const ta = document.createElement("textarea"); ta.rows = 5; ta.className = "batch-ta"; ta.autocomplete = "off";
      ta.placeholder = "AAA29\ttpcp\t100000\t6,5\t1\t15/06/2024\t15/06/2029\t1";
      const pBtn = document.createElement("button"); pBtn.type = "button"; pBtn.textContent = T("Xem trước");
      pBtn.onclick = () => { preview = BondBook.previewPasteImport(ta.value); alertMsg = ""; renderBody(); };
      pasteBox.append(pHint, ta, pBtn);

      const listWrap = document.createElement("div"); listWrap.className = "tbl-wrap bond-book-list";
      const drawList = () => {
        listWrap.textContent = "";
        const q = query.trim().toUpperCase();
        const items = q ? loaded.items.filter(x => x.sym.includes(q)) : loaded.items;
        if (!items.length) {
          const empty = document.createElement("p"); empty.className = "dlg-sub";
          empty.textContent = T("Chưa có hồ sơ trái phiếu nào.");
          listWrap.append(empty);
          return;
        }
        const tbl = document.createElement("table"); tbl.className = "grid";
        const thead = document.createElement("thead");
        const hr = document.createElement("tr");
        for (const c of [T("Mã TP"), T("Loại TP"), T("Mệnh giá"), T("Coupon%"), "f", T("Đáo hạn"), T("Basis"), T("Cập nhật"), T("Thao tác")]) {
          const th = document.createElement("th"); th.textContent = c; hr.append(th);
        }
        thead.append(hr);
        const tbody = document.createElement("tbody");
        const frag = document.createDocumentFragment();
        for (const it of items) {
          const tr = document.createElement("tr");
          const tm = it.terms;
          const cells = [
            [it.sym, "l"],
            [tm.bondType ? tm.bondType.toUpperCase() : "—", "l"],
            [typeof tm.par === "number" ? Num.fmt(tm.par, 0) : "—", ""],
            [typeof tm.rate === "number" ? Num.pct(tm.rate, 3) : "—", ""],
            [tm.frequency || "—", ""],
            [tm.maturity || "—", "l"],
            [tm.basis != null ? String(tm.basis) : "—", ""],
            [it.updatedAt || "—", "l"],
          ];
          for (const [txt, cls] of cells) {
            const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
          }
          const actTd = document.createElement("td"); actTd.className = "bond-book-row-acts";
          const useBtn = document.createElement("button"); useBtn.type = "button"; useBtn.textContent = T("Chọn");
          useBtn.onclick = () => { dlg.close(); if (onSelect) onSelect(it.sym); };
          const delBtn = document.createElement("button"); delBtn.type = "button"; delBtn.textContent = T("Xoá");
          delBtn.onclick = () => {
            const res = BondBook.remove(it.sym);
            if (!res.ok) { alertMsg = res.error; alertBad = true; }
            else { alertMsg = ""; if (onChanged) onChanged(); }
            renderBody();
          };
          actTd.append(useBtn, delBtn);
          tr.append(actTd);
          frag.append(tr);
        }
        tbody.append(frag);
        tbl.append(thead, tbody);
        listWrap.append(tbl);
      };
      searchIn.oninput = () => { query = searchIn.value; drawList(); };
      drawList();

      const acts = document.createElement("div"); acts.className = "dlg-acts";
      const expBtn = document.createElement("button"); expBtn.type = "button"; expBtn.textContent = T("⬇ Xuất JSON");
      expBtn.onclick = () => { Dom.download(BondBook.exportJson(), "vn-securities-bonds.json", "application/json;charset=utf-8"); };
      const impBtn = document.createElement("button"); impBtn.type = "button"; impBtn.textContent = T("⬆ Nhập JSON");
      impBtn.onclick = () => {
        const fIn = document.createElement("input"); fIn.type = "file"; fIn.accept = ".json,application/json";
        fIn.onchange = async () => {
          const f = fIn.files && fIn.files[0];
          if (!f) return;
          preview = BondBook.previewJsonImport(await f.text());
          showPaste = false; alertMsg = "";
          renderBody();
        };
        fIn.click();
      };
      const pasteBtn = document.createElement("button"); pasteBtn.type = "button"; pasteBtn.textContent = T("📋 Dán Excel");
      pasteBtn.onclick = () => { showPaste = !showPaste; preview = null; renderBody(); };
      const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push main"; closeBtn.textContent = T("Đóng");
      closeBtn.onclick = () => dlg.close();
      acts.append(expBtn, impBtn, pasteBtn, closeBtn);

      dlg.append(h3, sub, alertBox, tools, pasteBox);
      if (preview) {
        dlg.append(buildPreviewNode(
          preview,
          rows => {
            const res = BondBook.applyPreview(rows);
            if (!res.ok) { alertMsg = res.error; alertBad = true; renderBody(); return; }
            preview = null; showPaste = false;
            alertMsg = T("✔ Đã áp dụng: thêm {a}, cập nhật {u} mã.", { a: res.added, u: res.updated });
            alertBad = false;
            if (onChanged) onChanged();
            renderBody();
          },
          () => { preview = null; renderBody(); }
        ));
      }
      dlg.append(listWrap, acts);
    };

    renderBody();
    dlg.showModal();
  }

  return { resetSession, getActiveSym, setActiveSym, markOpened, maybeAutoFill, createBar, refreshDiff, openDialog };
})();
