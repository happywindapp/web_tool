// Schema compare UI for the DBML tab: pick an old schema (saved, history, file, or paste),
// diff against #src via shared SchemaDiff, and render color+symbol overlay without modifying #src/draft/share links.
const SchemaCompareView = (() => {
  const dlg = () => $("diffDlg"), bar = () => $("diffBar"), panel = () => $("diffPanel"), alterBox = () => $("diffAlterBox");
  let srcTab = "paste", activeDiff = null, oldModel = null, newModel = null, flipped = false, isCross = false, comparedCode = "", stale = "", staleTimer = 0, lastSummary = null;

  function showErr(msg) {
    const el = $("diffErr");
    el.textContent = msg;
    el.hidden = !msg;
  }

  function showSrcTab(tab) {
    srcTab = tab;
    dlg().querySelectorAll("[data-diffsrc]").forEach(b => b.classList.toggle("on", b.dataset.diffsrc === tab));
    $("diffPasteWrap").hidden = tab !== "paste";
    $("diffFileWrap").hidden = tab !== "file";
    $("diffListWrap").hidden = tab !== "saved" && tab !== "history";
    showErr("");
    if (tab === "saved") fillSavedList();
    if (tab === "history") fillHistoryList();
  }

  const when = t => t ? new Date(t).toLocaleString(I18n.lang) : "";

  function fillSavedList() {
    const list = $("diffPickList"), items = store.get("saved", []);
    if (!items.length) {
      list.innerHTML = `<li class="muted">${Highlight.esc(T("Chưa có bản lưu nào ở tab DBML."))}</li>`;
      return;
    }
    list.innerHTML = items.map((it, i) => `<li><button type="button" data-saved-idx="${i}"><b>${Highlight.esc(it.name || T("Bản lưu"))}</b> · ${Highlight.esc(when(it.t))}</button></li>`).join("");
    list.onclick = e => {
      const btn = e.target.closest("button[data-saved-idx]");
      if (!btn) return;
      const it = items[+btn.dataset.savedIdx];
      if (it?.payload?.text) { $("diffPaste").value = it.payload.text; showSrcTab("paste"); }
    };
  }

  function fillHistoryList() {
    const list = $("diffPickList"), items = VersionHistory.list(store);
    if (!items.length) {
      list.innerHTML = `<li class="muted">${Highlight.esc(T("Chưa có lịch sử phiên bản nào."))}</li>`;
      return;
    }
    list.innerHTML = items.map((it, i) => `<li><button type="button" data-hist-idx="${i}"><b>${Highlight.esc(when(it.t))}</b> <code>${Highlight.esc(String(it.code || "").slice(0, 60))}</code></button></li>`).join("");
    list.onclick = e => {
      const btn = e.target.closest("button[data-hist-idx]");
      if (!btn) return;
      const it = items[+btn.dataset.histIdx];
      if (it?.code) { $("diffPaste").value = it.code; showSrcTab("paste"); }
    };
  }

  function looksLikeSql(text) {
    return /\b(?:CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(text);
  }

  async function parseSide(text, fmt, cross) {
    const isSql = fmt === "sql-pg" || fmt === "sql-mssql" || fmt === "sql-mysql" || (fmt === "auto" && looksLikeSql(text));
    if (isSql) {
      const d = fmt === "sql-mssql" ? "tsql" : fmt === "sql-mysql" ? "mysql" : fmt === "sql-pg" ? "pg" : "auto";
      const model = DbmlAstToSchema.sqlToModel(text, d, cross);
      return { model, dialect: model.dialect, isSql: true };
    }
    await DbmlEngine.ready();
    const db = DbmlEngine.parse(text);
    return { model: DbmlAstToSchema.toModel(db, "pg", cross), dialect: "pg", isSql: false };
  }

  function focusTableByName(name) {
    const svg = currentSvg();
    if (!svg) return;
    const low = name.toLowerCase();
    const node = [...svg.querySelectorAll("g.node")].find(g => {
      const head = (g.querySelector("text")?.textContent || "").trim().toLowerCase();
      return head === low || head === "+ " + low || head === "− " + low || head === "~ " + low || head.startsWith("+ " + low + " ") || head.startsWith("− " + low + " ") || head.startsWith("~ " + low + " ");
    });
    if (!node) return;
    svg.querySelectorAll(".nav-hit").forEach(e => e.classList.remove("nav-hit"));
    node.classList.add("nav-hit");
    const sr = $("stage").getBoundingClientRect(), er = node.getBoundingClientRect(), sc = PanZoom.scale || 1;
    PanZoom.focusBox((er.left - sr.left) / sc, (er.top - sr.top) / sc, er.width / sc, er.height / sc);
  }

  function renderPanel() {
    const p = panel();
    if (!activeDiff) { p.hidden = true; p.replaceChildren(); return; }
    const esc = Highlight.esc;
    const rows = (activeDiff.tables || []).map(t => {
      const sym = t.state === "add" ? "+" : t.state === "drop" ? "−" : "~";
      const cls = t.state === "add" ? "good" : t.state === "drop" ? "bad" : "warn";
      const detail = t.state === "change"
        ? ` (${t.cols.length ? T("{n} cột", { n: t.cols.length }) : ""}${t.cols.length && t.keys.length ? ", " : ""}${t.keys.length ? T("{n} khoá/idx", { n: t.keys.length }) : ""})`
        : "";
      return `<li><button type="button" data-tbl="${esc(t.name)}"><b class="${cls}">${sym} ${esc(t.name)}</b>${esc(detail)}</button></li>`;
    });
    if (activeDiff.renames?.length) {
      for (const r of activeDiff.renames) {
        const where = r.table ? `${r.table}.` : "";
        rows.push(`<li class="muted">${esc(T("Gợi ý đổi tên ({kind}): {from} → {to}", { kind: r.kind, from: where + r.from, to: where + r.to }))}</li>`);
      }
    }
    const lost = [...new Set([...(oldModel?.skipped || []), ...(newModel?.skipped || [])])];
    if (lost.length) rows.push(`<li class="muted">⚠ ${esc(T("Chưa so phần này của bản cũ: {list}", { list: lost.join(" · ") }))}</li>`);
    p.innerHTML = rows.length ? `<ol>${rows.join("")}</ol>` : `<div class="muted">${esc(T("Hai schema giống hệt nhau — không có khác biệt."))}</div>`;
    p.onclick = e => {
      const btn = e.target.closest("button[data-tbl]");
      if (btn) focusTableByName(btn.dataset.tbl);
    };
  }

  function refreshAlter() {
    if (!activeDiff || alterBox().hidden) return;
    if (stale) { $("diffAlterOut").value = ""; $("diffAlterMeta").textContent = stale; return; }
    const d = $("diffAlterDialect").value;
    const fromName = flipped ? T("bản mới") : T("bản cũ");
    const toName = flipped ? T("bản cũ") : T("bản mới");
    const { text, made } = AlterScriptWrap.format(activeDiff, d, { fromName, toName });
    $("diffAlterOut").value = text;
    $("diffAlterMeta").textContent = T("{ran} câu chạy · {held} mục trong comment", { ran: made.ran, held: made.held.length }) +
      (made.risky ? " · " + T("{n} cảnh báo kiểu", { n: made.risky }) : "");
  }

  function renderBar() {
    const b = bar();
    if (!activeDiff) { b.hidden = true; return; }
    const st = activeDiff.stats;
    const lost = oldModel?.skipped?.length || 0;
    $("diffSummary").textContent = stale || (flipped ? T("(Đảo chiều) ") : "") + T("+{a} bảng · −{d} bảng · ~{c} bảng", { a: st.add, d: st.drop, c: st.change }) + (lost ? " · " + T("⚠ {n} mục chưa so được", { n: lost }) : "");
    $("diffCountBtn").textContent = T("Danh sách ({n})", { n: activeDiff.tables.length });
    b.hidden = false;
  }

  // Picture, list and script all come from this one diff.
  function applyModels(mOld, mNew) {
    oldModel = mOld; newModel = mNew; stale = "";
    const [a, b] = flipped ? [newModel, oldModel] : [oldModel, newModel];
    activeDiff = SchemaDiff.compare(a, b);
    lastSummary = activeDiff.stats;
    DbmlEngine.setDiff(activeDiff, $("diffOnlyChk").checked);
    renderBar();
    renderPanel();
    refreshAlter();
  }

  async function applyCompareModels(mOld, mNew) {
    applyModels(mOld, mNew);
    fitNext = true;
    await render();
  }

  // Compares again when the source is not the compared one any more; a source that does not parse leaves no script to copy.
  function refresh(code = $("src").value) {
    clearTimeout(staleTimer);
    if (!activeDiff || (code === comparedCode && !stale)) return;
    try {
      const mNew = DbmlAstToSchema.toModel(DbmlEngine.parse(code), "pg", isCross, oldModel.dialect);
      comparedCode = code;
      applyModels(oldModel, mNew);
    } catch { markStale(T("Mã đang lỗi — sửa xong sẽ tự so lại.")); }
  }
  function markStale(msg) { stale = msg; renderBar(); refreshAlter(); }
  function sourceTyped() {
    if (!activeDiff || ($("src").value === comparedCode && !stale)) return;
    markStale(T("Mã vừa đổi — đang so lại…"));
    clearTimeout(staleTimer);
    staleTimer = setTimeout(refresh, 600);
  }

  async function runCompare(oldText, fmt = "auto", crossOpt = false) {
    if (!String(oldText || "").trim()) { showErr(T("Chưa có nội dung bản cũ để so sánh.")); return false; }
    try {
      const crossed = crossOpt || (fmt === "sql-mssql" || (fmt === "auto" && looksLikeSql(oldText) && DbmlAstToSchema.detectDialect(oldText) === "tsql"));
      const oldRes = await parseSide(oldText, fmt, crossed), code = $("src").value;
      let mNew;
      try { await DbmlEngine.ready(); mNew = DbmlAstToSchema.toModel(DbmlEngine.parse(code), "pg", crossed, oldRes.model.dialect); }
      catch (e) { showErr(T("✖ Mã đang mở bị lỗi, sửa xong mới so sánh được: {msg}", { msg: String(e?.message || e) })); return false; }
      flipped = false; isCross = crossed; comparedCode = code;
      panel().hidden = true;
      $("diffCountBtn").setAttribute("aria-expanded", "false");
      alterBox().hidden = true;
      $("diffAlterBtn").setAttribute("aria-expanded", "false");
      if (oldRes.dialect === "tsql") $("diffAlterDialect").value = "tsql";
      else if (oldRes.dialect === "mysql") $("diffAlterDialect").value = "mysql";
      else $("diffAlterDialect").value = "pg";
      await applyCompareModels(oldRes.model, mNew);
      return true;
    } catch (e) {
      const line = e.line ? T(" (dòng {line})", { line: e.line }) : "";
      showErr(T("✖ Lỗi đọc bản cũ{line}: {msg}", { line, msg: String(e?.message || e) }));
      return false;
    }
  }

  function exit(rerender = true) {
    clearTimeout(staleTimer);
    activeDiff = null; oldModel = null; newModel = null; flipped = isCross = false; comparedCode = stale = ""; lastSummary = null;
    DbmlEngine.setDiff(null, false);
    if (bar()) bar().hidden = true;
    if (panel()) { panel().hidden = true; panel().replaceChildren(); }
    if (alterBox()) { alterBox().hidden = true; $("diffAlterOut").value = ""; }
    if (rerender && engine.id === "dbml") { fitNext = true; render(); }
  }

  function open() {
    if (engine.id !== "dbml") return;
    showErr("");
    if (!dlg().open) dlg().showModal();
    showSrcTab(srcTab);
  }

  function maybeOpenSample(key) {
    if (key === "schema-diff" && typeof DBML_DIFF_SAMPLE_OLD === "string") {
      setTimeout(() => runCompare(DBML_DIFF_SAMPLE_OLD, "dbml", false), 50);
    } else if (activeDiff) {
      exit(false);
    }
  }

  function bind() {
    $("btnCompare").onclick = open;
    $("src").addEventListener("input", sourceTyped);
    $("diffClose").onclick = () => dlg().close();
    dlg().querySelectorAll("[data-diffsrc]").forEach(b => { b.onclick = () => showSrcTab(b.dataset.diffsrc); });
    $("diffFile").onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { $("diffPaste").value = String(r.result); showSrcTab("paste"); };
      r.readAsText(f, "utf-8");
      e.target.value = "";
    };
    $("diffRun").onclick = async () => {
      const ok = await runCompare($("diffPaste").value, $("diffFmt").value, $("diffCross").checked);
      if (ok) dlg().close();
    };
    $("diffOnlyChk").onchange = () => {
      if (!activeDiff) return;
      DbmlEngine.setDiff(activeDiff, $("diffOnlyChk").checked);
      fitNext = true;
      render();
    };
    $("diffCountBtn").onclick = () => {
      const p = panel(), open = p.hidden;
      p.hidden = !open;
      $("diffCountBtn").setAttribute("aria-expanded", String(open));
    };
    $("diffAlterBtn").onclick = () => {
      const box = alterBox(), open = box.hidden;
      box.hidden = !open;
      $("diffAlterBtn").setAttribute("aria-expanded", String(open));
      if (open) refreshAlter();
    };
    $("diffAlterDialect").onchange = refreshAlter;
    $("diffFlipBtn").onclick = () => {
      if (!oldModel || !newModel) return;
      flipped = !flipped;
      refresh();
      if (!stale) applyCompareModels(oldModel, newModel);
    };
    $("diffAlterCopy").onclick = () => $("diffAlterOut").value && copy($("diffAlterOut").value, T("Đã chép script ALTER nháp — đọc lại trước khi chạy."));
    $("diffAlterDl").onclick = () => $("diffAlterOut").value && download(`${baseName()}-alter-${$("diffAlterDialect").value}.sql`, new Blob([$("diffAlterOut").value], { type: "text/sql;charset=utf-8" }));
    $("diffExitBtn").onclick = () => exit(true);
    I18n.onChange(() => { if (activeDiff) { renderBar(); renderPanel(); refreshAlter(); } });
  }

  return { bind, open, exit, runCompare, refresh, maybeOpenSample, isActive: () => !!activeDiff, getSummary: () => lastSummary };
})();
