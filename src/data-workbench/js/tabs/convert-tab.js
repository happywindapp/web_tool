// Tab "Chuyển đổi": JSON / CSV / TSV / XML / YAML / TOML / .env / JSONL / Query String → formats, SQL (INSERT / CREATE TABLE / UPDATE), Markdown/HTML table, JSON Schema, and Type definitions (TS/Go/C#/Java/C++).
(() => {
  const LABEL = { json: "JSON", csv: "CSV", tsv: "TSV", xml: "XML", yaml: "YAML", toml: "TOML", env: ".env", jsonl: "JSONL", query: "Query String",
    js: "JS object", sql: "SQL INSERT", sqlddl: "SQL CREATE TABLE", sqlupd: "SQL UPDATE", markdown: "Markdown", html: "bảng HTML",
    jsonschema: "JSON Schema", ts: "TypeScript", go: "Go struct", cs: "C# class", java: "Java class", cpp: "C++ struct" };
  const label = k => T(LABEL[k] || k);
  const FROM = Convert.FROM;
  const DEMO_TO = { json: "csv", explode: "csv", csv: "json", xml: "json", yaml: "json", toml: "json", env: "json", jsonl: "csv", query: "json", sql: "json", markdown: "json" };
  const AUTO_LIMIT = 500 * 1024;
  let ed, report, out, fileName = "", lastTo = "", lastFrom = "", detected = "", allCols = [], pickCols = null, colPop = null, lastArrayPaths = [], pendingExplode = "", extraNotes = [];

  const delim = () => ({ tab: "\t" }[$("cv-delim").value] ?? $("cv-delim").value);
  const opts = () => ({
    delimiter: delim(), header: $("cv-header").checked, infer: $("cv-infer").checked, numStyle: $("cv-num").value, flatten: $("cv-flatten").checked,
    indent: TextUtil.indentUnit($("cv-indent").value), root: $("cv-root").value.trim() || "root", item: $("cv-item").value.trim() || "item",
    attrPrefix: $("cv-attr").value, table: $("cv-table").value.trim() || "my_table", sqlDialect: $("cv-sql").value,
    sqlKey: $("cv-sql-key").value.trim(), typeName: $("cv-typename").value.trim() || "Root", pickCols, fileName,
    explode: pendingExplode || $("cv-explode").value, explodeIndex: $("cv-explode-idx").checked,
  });

  function syncExplode(paths) {
    lastArrayPaths = paths || [];
    const sel = $("cv-explode"), want = pendingExplode || sel.value;
    const isTab = Convert.TABULAR.includes($("cv-to").value);
    sel.innerHTML = `<option value="">${Dom.esc(T("Không"))}</option>` + lastArrayPaths.map(p => {
      const val = JSON.stringify(p);
      return `<option value="${Dom.esc(val)}">${Dom.esc(RowExplode.label(p))}</option>`;
    }).join("");
    sel.value = lastArrayPaths.some(p => JSON.stringify(p) === want) ? want : "";
    const show = isTab && lastArrayPaths.length > 0;
    $("cv-explode-wrap").hidden = !show;
    $("cv-explode-idx-wrap").hidden = !show || !sel.value;
    pendingExplode = "";
  }

  function updateColsBtn() {
    const b = $("cv-cols-btn");
    b.textContent = pickCols && allCols.length && pickCols.length < allCols.length
      ? T("Chọn cột ({a}/{b})", { a: pickCols.length, b: allCols.length }) : T("Chọn cột");
    const ogs = { data: T("Dữ liệu & Cấu hình"), sql: T("SQL & Bảng"), types: T("Schema & Sinh kiểu") };
    document.querySelectorAll("#cv-to optgroup[data-og]").forEach(g => { g.label = ogs[g.dataset.og] || g.label; });
  }

  function refreshOptions() {
    const from = $("cv-from").value === "auto" ? detected : $("cv-from").value, to = $("cv-to").value;
    document.querySelectorAll('[data-wb-panel="convert"] [data-show]').forEach(el => {
      el.hidden = !el.dataset.show.split("|").some(rule => {
        const [side, list] = rule.split(":");
        return list.split(",").includes(side === "from" ? from : to);
      });
    });
    updateColsBtn();
  }

  function openColPicker(btn) {
    if (!allCols.length) return report.show(T("Chưa có cột bảng nào để chọn — hãy chuyển đổi sang định dạng bảng trước."), "muted");
    if (!colPop) {
      colPop = Object.assign(document.body.appendChild(document.createElement("div")), { className: "pop col-pop", hidden: true });
      document.addEventListener("mousedown", e => { if (!colPop.hidden && !colPop.contains(e.target) && e.target !== btn) colPop.hidden = true; });
    }
    const sel = new Set(pickCols && pickCols.length ? pickCols : allCols);
    colPop.innerHTML = `<b>${Dom.esc(T("Chọn cột xuất"))}</b><div class="col-list">`
      + allCols.map(c => `<label class="chk"><input type="checkbox" value="${Dom.esc(c)}"${sel.has(c) ? " checked" : ""}>${Dom.esc(c)}</label>`).join("")
      + `</div><div class="row"><button data-a="all">${Dom.esc(T("Chọn hết"))}</button><button class="main" data-a="ok">${Dom.esc(T("Áp dụng"))}</button></div>`;
    colPop.hidden = false;
    const r = btn.getBoundingClientRect();
    colPop.style.left = Math.max(4, Math.min(r.left, innerWidth - colPop.offsetWidth - 8)) + "px";
    colPop.style.top = Math.max(4, Math.min(r.bottom + 4, innerHeight - colPop.offsetHeight - 8)) + "px";
    colPop.querySelector('[data-a="all"]').onclick = () => colPop.querySelectorAll("input").forEach(i => { i.checked = true; });
    colPop.querySelector('[data-a="ok"]').onclick = () => {
      const chosen = [...colPop.querySelectorAll("input:checked")].map(i => i.value);
      pickCols = chosen.length && chosen.length < allCols.length ? chosen : null;
      colPop.hidden = true;
      updateColsBtn();
      run(true);
    };
  }

  function run(explicit = true) {
    const text = ed.value, to = $("cv-to").value;
    detected = text.trim() ? Detect.data(text, fileName) : "";
    refreshOptions();
    if (!text.trim()) return report.show(T("Chưa có nội dung."), "muted");
    if (explicit !== "force" && !out.mayReplace(explicit)) return;
    let r;
    try { r = Convert.run(text, $("cv-from").value, to, opts()); }
    catch (e) { pendingExplode = ""; return report.show(T("✖ Không đọc được dữ liệu: {msg}", { msg: e.message }), "bad", e.line ? [{ line: e.line, col: e.col, msg: e.message }] : []); }
    lastTo = to; lastFrom = r.from;
    syncExplode(r.arrayPaths);
    if (r.cols) {
      allCols = r.cols;
      if (pickCols && !pickCols.some(c => allCols.includes(c))) pickCols = null;
      updateColsBtn();
    }
    out.show(r.out, { key: `${r.from}|${to}|${!!r.fromLog}|${!!r.exploded}`, reversible: !r.fromLog && !r.exploded && FROM.includes(to), lossy: true });
    const title = `${label(r.from)} → ${label(to)}`;
    $("cv-info").textContent = `${title} · ` + T("{lines} dòng · {kb} KB", { lines: I18n.num(TextUtil.countLines(r.out)), kb: TextUtil.sizeKb(r.out) });
    const allNotes = [...extraNotes, ...r.notes];
    report.show(r.fixes.length ? T("✔ Đã chuyển {title}. Tự sửa {n} lỗi ở dữ liệu nguồn, xem danh sách bên dưới.", { title, n: r.fixes.length }) : T("✔ Đã chuyển {title}.", { title }),
      r.fixes.length || extraNotes.length ? "warn" : "good", [...r.fixes, ...allNotes.map(msg => ({ line: 0, msg }))]);
  }

  function reverse(text) {
    if (!FROM.includes(lastTo) || !lastFrom) return null;
    const src = ed.value, o = opts();
    if (lastFrom === "csv" && o.delimiter === "auto") o.delimiter = CsvTool.sniff(src);
    const back = Convert.run(text, lastTo, lastFrom, o).out;
    return /\n$/.test(src) && !/\n$/.test(back) ? back + "\n" : back;
  }

  const showName = () => { $("cv-fname").textContent = fileName || T("dán nội dung hoặc kéo thả file vào đây"); };

  function load(name, text, from = "auto", warnings = []) {
    fileName = name; pickCols = null; allCols = []; extraNotes = warnings;
    if (!pendingExplode) $("cv-explode").value = "";
    $("cv-from").value = from;
    ed.set(text);
    showName();
    run("force");
  }

  const onFile = f => {
    if (XlsxOpen.isXlsx(f) || XlsxOpen.isOldXls(f)) {
      return XlsxOpen.openFile(f, {
        onSheet: res => { $("cv-delim").value = "auto"; load(`${f.name} · ${res.name}`, res.csv, "csv", res.warnings); },
        onError: msg => report.show(`✖ ${msg}`, "bad"),
      });
    }
    Dom.readFile(f, (name, text) => text === null ? report.show(T("✖ Không đọc được file {name}", { name }), "bad") : load(name, text));
  };

  function swap() {
    if (!out.value || !FROM.includes(lastTo)) return report.show(T("Không thể đảo chiều: {what} không đọc ngược lại được.", { what: LABEL[lastTo] ? label(lastTo) : T("kết quả") }), "muted");
    const prevFrom = $("cv-from").value === "auto" ? detected : $("cv-from").value;
    $("cv-to").value = prevFrom;
    load("", out.value, lastTo);
  }

  function demo(name) {
    const d = DEMOS.convert[name];
    if (!d) return;
    $("cv-to").value = DEMO_TO[name] || "json";
    pendingExplode = name === "explode" ? JSON.stringify(["fills"]) : "";
    load(d.name, d.text);
  }

  function init() {
    ed = LineEditor($("cv-src"), { draftKey: "convert", highlight: () => $("cv-from").value === "auto" ? detected : $("cv-from").value, onChange: () => { if (ed.value.length < AUTO_LIMIT) run(false); } });
    report = ReportPanel($("cv-status"), $("cv-msgs"), ed);
    out = TwoWayOut.attach({ tab: "convert", src: ed, out: $("cv-out"), bar: $("cv-out-bar"), kind: () => lastTo, reverse, applyBtn: $("cv-apply"), onSynced: () => { detected = Detect.data(ed.value, fileName); refreshOptions(); } });
    $("cv-file").onchange = e => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; };
    $("cv-run").onclick = () => run();
    $("cv-swap").onclick = swap;
    $("cv-cols-btn").onclick = () => openColPicker($("cv-cols-btn"));
    $("cv-clear").onclick = () => { out.show("", { key: "", reversible: false, lossy: true }); $("cv-info").textContent = ""; load("", ""); };
    document.querySelectorAll('[data-wb-panel="convert"] .toolbar select:not(#cv-demo), [data-wb-panel="convert"] .toolbar input:not([type=file])')
      .forEach(el => el.addEventListener("change", () => { if (ed.value.length < AUTO_LIMIT) run(); else refreshOptions(); }));
    $("cv-copy").onclick = () => out.value && Dom.copy(out.value).then(ok => {
      $("cv-info").textContent = ok ? T("Đã sao chép kết quả.") : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C.");
    });
    $("cv-save").onclick = () => {
      if (!out.value) return;
      const bom = lastTo === "csv" || lastTo === "tsv" ? "\uFEFF" : "";
      Dom.download(bom + out.value, `${Dom.baseName(fileName)}.${Convert.EXT[lastTo] || "txt"}`);
    };
    $("cv-demo").onchange = e => { Workbench.demo("convert", e.target.value); e.target.value = ""; };
    Workbench.bindSendTo($("cv-send"), "convert", () => out.value ? { text: out.value, kind: lastTo === "jsonschema" ? "json" : lastTo } : null);
    if (ed.value.trim()) run(); else demo("json");
  }

  Workbench.register("convert", {
    label: "Chuyển đổi", init, onFile, demo, primary: run,
    receive: (text, meta) => load("", text, FROM.includes(meta.kind) ? meta.kind : "auto"),
    relang: () => { showName(); out.labels(); updateColsBtn(); syncExplode(lastArrayPaths); run(false); },
    snapshot: () => ({ text: ed.value }),
    open: p => { pendingExplode = typeof p.opts?.["cv-explode"] === "string" ? p.opts["cv-explode"] : ""; load("", p.text, $("cv-from").value); },
  });
})();
