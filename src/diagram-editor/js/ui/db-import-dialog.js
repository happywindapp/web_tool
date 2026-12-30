// "From database" tab inside #sqlDlg: generates read-only SELECT, parses pasted metadata, offers opt-in FK guesses, emits DBML.
const DbImportDialog = (() => {
  let lastSchema = null, lastSuggestions = [];

  function refreshQuery() {
    const out = $("dbSqlOut");
    if (out) out.value = DbMetaQueries.build($("dbDialect").value, $("dbSchemas").value);
  }

  function renderGuessList() {
    const wrap = $("dbGuessList"), on = $("dbGuessFk").checked;
    wrap.hidden = !on || !lastSuggestions.length;
    if (!on) { wrap.replaceChildren(); return; }
    if (!lastSuggestions.length) {
      const p = document.createElement("div");
      p.className = "muted";
      p.textContent = lastSchema ? T("Không tìm thấy cột nào khớp chắc chắn để gợi ý FK.") : "";
      wrap.replaceChildren(p);
      wrap.hidden = !lastSchema;
      return;
    }
    wrap.replaceChildren(...lastSuggestions.map((s, i) => {
      const lbl = document.createElement("label");
      lbl.className = "chk db-guess-item";
      const cb = document.createElement("input");
      cb.type = "checkbox"; cb.checked = true; cb.dataset.idx = String(i);
      const from = s.fromSchema ? `${s.fromSchema}.${s.fromTable}` : s.fromTable;
      const to = s.toSchema ? `${s.toSchema}.${s.toTable}` : s.toTable;
      lbl.append(cb, document.createTextNode(` ${from}.${s.fromCol} → ${to}.${s.toCol}`));
      return lbl;
    }));
  }

  function previewPaste() {
    const raw = $("dbPasteIn").value, sum = $("dbSummary"), err = $("sqlErr");
    err.hidden = true;
    lastSchema = null; lastSuggestions = [];
    if (!raw.trim()) {
      sum.textContent = ""; sum.className = "muted";
      $("dbBuildBtn").disabled = true;
      renderGuessList();
      return;
    }
    try {
      const schema = DbMetaToSchema.parse(raw);
      lastSchema = schema;
      lastSuggestions = FkGuess.suggest(schema);
      const cols = schema.tables.reduce((a, t) => a + t.cols.length, 0);
      sum.textContent = T("Đọc được: {t} bảng, {c} cột, {f} FK.", { t: schema.tables.length, c: cols, f: schema.fks.length });
      sum.className = "good";
      $("dbBuildBtn").disabled = !schema.tables.length;
    } catch (e) {
      sum.textContent = ""; sum.className = "muted";
      err.textContent = String(e?.message || e);
      err.hidden = false;
      $("dbBuildBtn").disabled = true;
    }
    renderGuessList();
  }

  function buildAndRender() {
    const err = $("sqlErr"); err.hidden = true;
    try {
      const schema = lastSchema || DbMetaToSchema.parse($("dbPasteIn").value);
      if (!schema.tables.length) throw new Error(T("Không có bảng nào trong kết quả metadata."));
      let { text, dropped } = SqlDdlToDbml.write(schema);
      let guessedCount = 0;
      if ($("dbGuessFk").checked && lastSuggestions.length) {
        const picked = [...$("dbGuessList").querySelectorAll("input[type=checkbox]:checked")]
          .map(cb => lastSuggestions[+cb.dataset.idx]).filter(Boolean);
        if (picked.length) {
          text = FkGuess.appendToDbml(text, picked, schema.tables);
          guessedCount = picked.length;
        }
      }
      const fkCount = schema.fks.filter(f => !f.outside).length + guessedCount;
      const done = T("✔ Đã tạo DBML từ database: {t} bảng, {f} quan hệ.", { t: schema.tables.length, f: fkCount });
      $("sqlDlg").close();
      setState({ code: text, config: "{}" }, "from-database.dbml");
      dropped = [...schema.skipped, ...dropped];
      if (dropped.length) holdFlash(done + " " + T("⚠ Không chuyển được: {list}", { list: dropped.slice(0, 8).join(" · ") + (dropped.length > 8 ? " …" : "") }), "warn");
      else holdFlash(done, "good");
    } catch (e) {
      err.textContent = String(e?.message || e);
      err.hidden = false;
    }
  }

  function show() {
    refreshQuery();
    previewPaste();
  }

  function bind() {
    $("dbDialect").onchange = refreshQuery;
    $("dbSchemas").oninput = refreshQuery;
    $("dbCopySql").onclick = () => {
      refreshQuery();
      copy($("dbSqlOut").value, T("Đã chép câu SELECT metadata — tự chạy bằng tài khoản chỉ đọc rồi dán kết quả vào đây."));
    };
    $("dbShowSql").onclick = () => {
      refreshQuery();
      const box = $("dbSqlOut"), open = box.hidden;
      box.hidden = !open;
      $("dbShowSql").textContent = open ? T("Ẩn câu SELECT") : T("Xem câu SELECT");
    };
    $("dbPasteIn").oninput = previewPaste;
    $("dbGuessFk").onchange = renderGuessList;
    $("dbBuildBtn").onclick = buildAndRender;
  }

  return { bind, show, refreshQuery };
})();
