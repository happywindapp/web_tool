// Read-only schema lint panel + data dictionary exporter (Markdown & Excel .xlsx via shared XlsxWrite) for the DBML tab.
const SchemaCheckPanel = (() => {
  const btn = () => $("btnSchemaCheck"), panel = () => $("lintPanel");
  const PREF_KEY = "lintDisabled";
  let lastDb = null, lastCfg = {}, lastIssues = [], lastSchema = null;

  function getDisabled() {
    const raw = EngineStore.ui.get(PREF_KEY, []);
    return new Set(Array.isArray(raw) ? raw : []);
  }

  function setDisabled(set) {
    EngineStore.ui.set(PREF_KEY, [...set]);
  }

  function findSourceLine(table, col) {
    const lines = $("src").value.split("\n");
    const shortTable = String(table || "").split(".").pop().toLowerCase();
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let tLine = 0;
    if (shortTable) {
      const tRe = new RegExp(`^\\s*Table\\s+(?:"?\\w+"?\\.)?"?${esc(shortTable)}"?\\b`, "i");
      const eRe = new RegExp(`^\\s*Enum\\s+(?:"?\\w+"?\\.)?"?${esc(shortTable)}"?\\b`, "i");
      for (let i = 0; i < lines.length; i++) {
        if (tRe.test(lines[i]) || eRe.test(lines[i])) { tLine = i + 1; break; }
      }
    }
    if (tLine && col) {
      const cRe = new RegExp(`^\\s*"?${esc(col)}"?\\s+`, "i");
      for (let i = tLine; i < lines.length; i++) {
        if (/^\s*\}/.test(lines[i])) break;
        if (cRe.test(lines[i])) return i + 1;
      }
    }
    return tLine;
  }

  function currentFilterInfo() {
    if (!lastDb || !lastCfg?.group || lastCfg.group === "all") return { filterKeys: null, scopeLabel: T("Toàn bộ schema") };
    const vis = DbmlToDot.visibleTables(lastDb, lastCfg.group);
    if (!vis || vis.size === lastDb.tables.length) return { filterKeys: null, scopeLabel: T("Toàn bộ schema") };
    const m = /^([^:]+):(?:(\d+):)?(.*)$/.exec(lastCfg.group);
    const label = m && m[1] === "near"
      ? T("Phần đang lọc (quanh {table}, {n} bước)", { table: m[3], n: m[2] })
      : T("Phần đang lọc ({group})", { group: lastCfg.group });
    return { filterKeys: vis, scopeLabel: label };
  }

  function updateButton() {
    const b = btn();
    if (!b) return;
    const show = engine.id === "dbml" && !!lastSchema;
    b.hidden = !show;
    if (!show) return;
    const errors = lastIssues.filter(i => i.level === "error").length;
    const warns = lastIssues.filter(i => i.level === "warn").length;
    const total = errors + warns;
    b.textContent = T("Kiểm tra ({n})", { n: total });
    b.classList.toggle("lint-has-err", errors > 0);
    b.classList.toggle("lint-has-warn", !errors && warns > 0);
    b.title = T("{e} lỗi · {w} cảnh báo · {i} gợi ý", {
      e: errors,
      w: warns,
      i: lastIssues.filter(i => i.level === "info").length,
    });
  }

  function renderIssueItems(items) {
    const esc = Highlight.esc;
    return items.map(it => {
      const tag = it.level === "error" ? T("Lỗi") : it.level === "warn" ? T("Cảnh báo") : T("Gợi ý");
      const cls = it.level === "error" ? "bad" : it.level === "warn" ? "warn" : "muted";
      return `<li><button type="button" data-table="${esc(it.table)}" data-col="${esc(it.col)}"><b class="${cls}">${esc(tag)}</b> ${esc(it.msg)}</button></li>`;
    }).join("");
  }

  function renderPanel() {
    const p = panel();
    if (!p || p.hidden || !lastSchema) return;
    const esc = Highlight.esc, disabled = getDisabled();
    const errors = lastIssues.filter(i => i.level === "error");
    const warns = lastIssues.filter(i => i.level === "warn");
    const infos = lastIssues.filter(i => i.level === "info");
    const main = [...errors, ...warns];
    const filterInfo = currentFilterInfo();
    const hasFilter = !!filterInfo.filterKeys;

    const rulesHtml = SchemaLint.RULES.map(r =>
      `<label class="chk"><input type="checkbox" data-rule="${esc(r.id)}"${disabled.has(r.id) ? "" : " checked"}> ${esc(T(r.label))}</label>`
    ).join("");

    const headHtml = [
      `<div class="lint-head">`,
      `<b>${esc(T("Kiểm tra schema"))}</b>`,
      `<span class="muted">${esc(T("{e} lỗi · {w} cảnh báo · {i} gợi ý", { e: errors.length, w: warns.length, i: infos.length }))}</span>`,
      `<span class="grow"></span>`,
      hasFilter ? `<label class="chk"><input type="checkbox" id="lintScopeFiltered"> ${esc(T("Chỉ phần đang lọc"))}</label>` : "",
      `<button type="button" id="lintExportMd">${esc(T("Từ điển Markdown"))}</button>`,
      `<button type="button" id="lintExportXlsx" class="main">${esc(T("Từ điển Excel"))}</button>`,
      `<button type="button" id="lintClose">${esc(T("Đóng"))}</button>`,
      `</div>`,
    ].join("");

    const mainHtml = main.length
      ? `<ul class="lint-list">${renderIssueItems(main)}</ul>`
      : `<div class="muted lint-empty">${esc(T("Không có lỗi hoặc cảnh báo nào."))}</div>`;

    const infoHtml = infos.length
      ? `<details class="lint-details"><summary>${esc(T("Gợi ý ({n})", { n: infos.length }))}</summary><ul class="lint-list">${renderIssueItems(infos)}</ul></details>`
      : "";

    const rulesBox = `<details class="lint-details"><summary>${esc(T("Luật kiểm tra ({on}/{all})", { on: SchemaLint.RULES.length - disabled.size, all: SchemaLint.RULES.length }))}</summary><div class="lint-rules">${rulesHtml}</div></details>`;

    p.innerHTML = headHtml + mainHtml + infoHtml + rulesBox;

    p.onclick = e => {
      const jump = e.target.closest("button[data-table]");
      if (jump) {
        const line = findSourceLine(jump.dataset.table, jump.dataset.col);
        if (line) jumpToLine(line);
        return;
      }
      if (e.target.id === "lintClose") close();
      if (e.target.id === "lintExportMd") exportMarkdown();
      if (e.target.id === "lintExportXlsx") exportExcel();
    };
    p.querySelectorAll("input[data-rule]").forEach(cb => {
      cb.onchange = () => {
        const next = getDisabled();
        if (cb.checked) next.delete(cb.dataset.rule);
        else next.add(cb.dataset.rule);
        setDisabled(next);
        rerun();
      };
    });
  }

  function exportOpts() {
    const only = !!$("lintScopeFiltered")?.checked;
    const info = currentFilterInfo();
    return only && info.filterKeys
      ? { filterKeys: info.filterKeys, scopeLabel: info.scopeLabel }
      : { filterKeys: null, scopeLabel: T("Toàn bộ schema") };
  }

  function exportMarkdown() {
    if (!lastSchema) return;
    const md = DataDict.toMarkdown(lastSchema, exportOpts());
    download(`${baseName()}-dictionary.md`, new Blob([md], { type: "text/markdown;charset=utf-8" }));
    flash(T("✔ Đã xuất từ điển dữ liệu Markdown."), "good");
  }

  async function exportExcel() {
    if (!lastSchema) return;
    try {
      const { parts, report } = DataDict.toXlsxParts(lastSchema, exportOpts());
      const blob = await Zip.create(parts);
      download(`${baseName()}-dictionary.xlsx`, blob);
      flash(T("✔ Đã xuất từ điển dữ liệu Excel ({n} sheet).", { n: report.sheets.length }), "good");
    } catch (e) {
      flash(T("✖ Không xuất được file Excel: {msg}", { msg: String(e?.message || e) }), true);
    }
  }

  function rerun() {
    if (!lastSchema) return;
    lastIssues = SchemaLint.lint(lastSchema, { disabled: getDisabled() });
    updateButton();
    renderPanel();
  }

  function afterRender(db, cfg) {
    if (engine.id !== "dbml" || !db) { clear(); return; }
    lastDb = db;
    lastCfg = cfg || {};
    lastSchema = DbmlAstToSchema.fromDbml(db);
    rerun();
  }

  function clear() {
    lastDb = null; lastCfg = {}; lastSchema = null; lastIssues = [];
    const b = btn(), p = panel();
    if (b) b.hidden = true;
    if (p) { p.hidden = true; p.replaceChildren(); }
  }

  function toggle() {
    const p = panel(), b = btn();
    if (!p || !b || !lastSchema) return;
    const open = p.hidden;
    p.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
    if (open) renderPanel();
  }

  function close() {
    const p = panel(), b = btn();
    if (p) p.hidden = true;
    if (b) b.setAttribute("aria-expanded", "false");
  }

  function bind() {
    btn().onclick = toggle;
    I18n.onChange(() => { if (lastSchema) { updateButton(); renderPanel(); } });
  }

  return { bind, afterRender, clear, toggle, close, exportMarkdown, exportExcel, getIssues: () => lastIssues, hasSchema: () => !!lastSchema };
})();
