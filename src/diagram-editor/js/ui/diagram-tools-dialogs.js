// Extra tool dialogs: SQL ⇄ DBML (+ Mermaid ER), Structurizr Export-All-Views ZIP, and multi-block Markdown picker.
const DiagramTools = (() => {
  // SQL ⇄ DBML dialog
  let sqlTab = "to-sql";
  const sqlDlg = $("sqlDlg");

  async function refreshSqlOut() {
    const out = $("sqlOut"), err = $("sqlErr");
    err.hidden = true;
    if (sqlTab === "from-sql" || sqlTab === "from-db") return;
    try {
      await DbmlEngine.ready();
      const db = DbmlEngine.parse($("src").value);
      out.value = sqlTab === "to-sql" ? DbmlSql.toSql(db, $("sqlDialect").value) : DbmlSql.toMermaidEr(db);
    } catch (e) {
      out.value = "";
      err.textContent = String(e?.message || e);
      err.hidden = false;
    }
  }

  function showSqlTab(tab) {
    sqlTab = tab;
    sqlDlg.querySelectorAll("[data-sqltab]").forEach(b => b.classList.toggle("on", b.dataset.sqltab === tab));
    $("sqlToPane").hidden = tab === "from-sql" || tab === "from-db";
    $("sqlFromPane").hidden = tab !== "from-sql";
    $("sqlDbPane").hidden = tab !== "from-db";
    $("sqlDialectWrap").hidden = tab !== "to-sql";
    $("sqlDl").hidden = tab !== "to-sql";
    $("sqlOpenMmd").hidden = tab !== "to-mmd";
    $("sqlErr").hidden = true;
    if (tab === "from-db") DbImportDialog.show();
    else refreshSqlOut();
  }

  function openSqlDialog() {
    if (!sqlDlg.open) sqlDlg.showModal();
    showSqlTab(sqlTab);
  }

  function bindSqlDialog() {
    $("btnSqlTool").onclick = openSqlDialog;
    $("sqlClose").onclick = () => sqlDlg.close();
    sqlDlg.querySelectorAll("[data-sqltab]").forEach(b => { b.onclick = () => showSqlTab(b.dataset.sqltab); });
    $("sqlDialect").onchange = refreshSqlOut;
    $("sqlCopy").onclick = () => $("sqlOut").value && copy($("sqlOut").value, T("Đã chép kết quả vào clipboard."));
    $("sqlDl").onclick = () => $("sqlOut").value && download(`${baseName()}-${$("sqlDialect").value}.sql`, new Blob([$("sqlOut").value], { type: "text/sql;charset=utf-8" }));
    $("sqlOpenMmd").onclick = () => {
      const code = $("sqlOut").value;
      if (!code) return;
      sqlDlg.close();
      switchEngine("mermaid", false);
      setState({ code, config: ENGINES.mermaid.defaultConfig }, `${baseName()}-er.mmd`);
    };
    $("sqlConvert").onclick = () => {
      const err = $("sqlErr"); err.hidden = true;
      try {
        const r = DbmlSql.importSql($("sqlIn").value), done = T("✔ Đã chuyển sang DBML: {t} bảng, {f} quan hệ.", { t: r.tables, f: r.refs });
        sqlDlg.close();
        setState({ code: r.dbml, config: $("cfg").value }, "imported.dbml");
        if (r.skipped.length) holdFlash(done + " " + T("⚠ Không chuyển được: {list}", { list: r.skipped.slice(0, 8).join(" · ") + (r.skipped.length > 8 ? " …" : "") }), "warn");
        else holdFlash(done, "good");
      } catch (e) { err.textContent = String(e?.message || e); err.hidden = false; }
    };
  }

  // Export every view/board of the active engine (Structurizr, D2) as a single .zip of SVGs.
  async function exportAllViews() {
    if (typeof engine.renderAllViews !== "function") return;
    try {
      const cfg = readConfig(), views = await engine.renderAllViews($("src").value, cfg);
      if (!views.length) return flash(T("Không có view nào để xuất."), true);
      const enc = new TextEncoder(), transparent = $("chkTrans").checked;
      const entries = views.map((v, i) => {
        const slug = v.id.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-|-$/g, "") || `view-${i + 1}`;
        const node = SvgSanitizer.clean(v.svg);
        const text = Exporter.svgText(node, v.bg || "#ffffff", { transparent });
        return { name: `${String(i + 1).padStart(2, "0")}-${slug}.svg`, data: enc.encode(text) };
      });
      const blob = await Zip.create(entries);
      download(`${baseName()}-views.zip`, blob);
      flash(T("✔ Đã xuất {n} view vào file ZIP.", { n: views.length }), "good");
    } catch (e) { flash(T("✖ Không xuất được gói ZIP: {msg}", { msg: e.message }), true); }
  }

  async function exportD2AnimatedSvg() {
    if (engine.id !== "d2") return;
    try {
      if (!await ensureReady(engine, renderSeq)) return;
      const res = await D2Engine.renderAnimated($("src").value, readConfig(), 1500);
      download(`${baseName()}-animated.svg`, new Blob([res.svg], { type: "image/svg+xml" }));
      flash(T("Đã tải SVG động."), "good");
    } catch (e) { flash(T("✖ Không xuất được SVG động: {msg}", { msg: e.message }), true); }
  }

  // Markdown multi-block picker
  function pickMarkdownBlock(blocks, name, onPick) {
    const dlg = $("mdDlg"), list = $("mdList"), esc = Highlight.esc;
    $("mdTitle").textContent = T("Chọn sơ đồ trong “{name}” ({n} khối)", { name, n: blocks.length });
    list.innerHTML = blocks.map((b, i) => `<li><button type="button" data-idx="${i}"><b>${esc(ENGINES[b.engine]?.label || b.lang)}</b> · ${T("dòng {line}", { line: b.line })} <code>${esc(b.preview || b.code.slice(0, 60))}</code></button></li>`).join("");
    list.onclick = e => {
      const btn = e.target.closest("button[data-idx]");
      if (!btn) return;
      const idx = +btn.dataset.idx;
      const b = blocks[idx];
      dlg.close();
      if (typeof onPick === "function") return onPick(idx, b);
      if (b.engine !== engine.id && Object.hasOwn(ENGINES, b.engine)) switchEngine(b.engine, false);
      setState({ code: b.code, config: $("cfg").value }, `${name}#L${b.line}`);
    };
    $("mdClose").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
  }

  function bind() {
    bindSqlDialog();
    DbImportDialog.bind();
    SchemaCompareView.bind();
    SchemaCheckPanel.bind();
    $("btnExportZip").onclick = exportAllViews;
    if ($("btnD2AnimSvg")) $("btnD2AnimSvg").onclick = exportD2AnimatedSvg;
  }

  return { bind, pickMarkdownBlock };
})();
