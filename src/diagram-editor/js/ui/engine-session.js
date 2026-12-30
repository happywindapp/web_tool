// Per-engine state: every tab keeps its own draft, history and saved list; #src and #cfg always hold the active engine's content.
function saveDraft() {
  if ($("src").readOnly) return;
  const r = DraftStore.save(engine.id, store, $("src").value, $("cfg").value);
  if (r === "kept") holdFlash(T("Tab khác vừa sửa nháp này — bản của tab đó đã được cất vào Lịch sử."), "warn");
  if (r === "fail") holdFlash(T("✖ Không lưu được nháp (trình duyệt chặn hoặc đầy bộ nhớ) — hãy tải file về để giữ bài."), "bad");
}

function loadDraft() {
  const d = DraftStore.load(engine.id, store, { code: engine.samples[engine.firstSample][1], config: engine.defaultConfig });
  $("src").value = d.code; $("cfg").value = d.config;
}

function syncControls() {
  let c = {};
  try { c = readConfig(); } catch { /* the Config tab shows the JSON error */ }
  for (const ctl of engine.controls) {
    const el = $(`opt-${ctl.key}`), v = Object.hasOwn(c, ctl.key) ? c[ctl.key] : ctl.dflt;
    el.value = ctl.options.some(o => String(o[0]) === String(v)) ? String(v) : String(ctl.dflt);
  }
}

function fillControls() {
  const box = $("engineOpts");
  box.replaceChildren(...engine.controls.map(ctl => {
    const sel = document.createElement("select");
    sel.id = `opt-${ctl.key}`; sel.title = T(ctl.title);
    sel.append(...ctl.options.map(([v, label]) => new Option(T(label), String(v))));
    sel.onchange = () => patchConfig(ctl, ctl.options.find(o => String(o[0]) === sel.value)[0]);
    return sel;
  }));
  syncControls();
}

const fillDemo = () => {
  $("demo").innerHTML = `<option value="">${T("Samples")}</option>`;
  const groups = new Map();
  for (const [key, [label, , group]] of Object.entries(engine.samples)) {
    if (group && !groups.has(group)) {
      groups.set(group, $("demo").appendChild(document.createElement("optgroup")));
      groups.get(group).label = T(group);
    }
    (groups.get(group) || $("demo")).append(new Option(T(label), key));
  }
};

function applyEngineUi() {
  const ext = !!engine.external;
  document.querySelectorAll("[data-engine]").forEach(b => b.classList.toggle("on", b.dataset.engine === engine.id));
  $("work").hidden = ext; $("drawioPane").hidden = !ext;
  $("autoWrap").hidden = $("btnRender").hidden = ext;
  $("btnCfgTab").hidden = !engine.configTab;
  if (!engine.configTab) showEditorTab("code");
  $("btnMd").hidden = !engine.fence;
  $("btnDl").textContent = $("dioDl").textContent = T("Tải {ext}", { ext: engine.ext });
  $("file").accept = engine.accept + ",.svg,.png";
  $("src").placeholder = T(engine.placeholder);
  $("pickSel").hidden = true;
  if ($("stepNav")) $("stepNav").hidden = true;
  $("btnSqlTool").hidden = engine.id !== "dbml";
  $("btnCompare").hidden = engine.id !== "dbml";
  $("btnSchemaCheck").hidden = engine.id !== "dbml" || (typeof SchemaCheckPanel !== "undefined" && !SchemaCheckPanel.hasSchema());
  $("btnExportZip").hidden = true;
  if ($("btnD2AnimSvg")) $("btnD2AnimSvg").hidden = true;
  const canDrawio = typeof engine.exportDrawio === "function";
  if ($("btnDrawio")) $("btnDrawio").hidden = !canDrawio;
  if ($("btnOpenDrawio")) $("btnOpenDrawio").hidden = !canDrawio;
  fillDemo(); fillControls();
  if (typeof CodeEditor !== "undefined") CodeEditor.refreshSnippets();
}

function showEditorTab(tab) {
  document.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("on", x.dataset.tab === tab));
  $("edCode").hidden = tab !== "code"; $("cfg").hidden = tab !== "cfg";
}

function cleanUrl() {
  try {
    const u = new URL(location.href);
    if (engine.id === "mermaid") u.searchParams.delete("tab"); else u.searchParams.set("tab", engine.id);
    u.searchParams.delete("demo"); u.searchParams.delete("data"); u.hash = "";
    history.replaceState(null, "", u);
  } catch { /* some browsers refuse replaceState on file:// */ }
}

// Loads the engine's own draft; run=false when a link / sample replaces it right after.
function switchEngine(id, run = true) {
  clearTimeout(timer);
  saveDraft();
  renderSeq++;
  engine = ENGINES[id]; store = EngineStore.of(id);
  EngineStore.ui.set("tab", id);
  $("src").readOnly = $("cfg").readOnly = false;
  loadDraft();
  fileName = ""; $("fname").textContent = "";
  $("stage").replaceChildren(); $("stage").classList.remove("stale");
  $("view").style.backgroundColor = lastBg = "#ffffff";
  report("", "muted"); if (Date.now() > heldUntil) flash("");
  clearErrTools();
  if (typeof SchemaCompareView !== "undefined") SchemaCompareView.exit(false);
  if (typeof SchemaCheckPanel !== "undefined") SchemaCheckPanel.clear();
  if (typeof CodeEditor !== "undefined") CodeEditor.hidePasteHint();
  if (typeof PreviewNav !== "undefined") PreviewNav.resetOnEngineSwitch();
  if (typeof ExportMenu !== "undefined") ExportMenu.close(false);
  applyEngineUi(); paint();
  if (typeof LinkedFile !== "undefined") { LinkedFile.restoreMeta(id); LinkedFile.syncUi(); }
  saved?.forget();
  fitNext = true;
  cleanUrl();
  if (run) render();
}

function edited() { clearTimeout(timer); timer = setTimeout(() => { saveDraft(); if ($("auto").checked) render(); }, 500); }

function setState({ code, config }, name = "", opts = {}) {
  VersionHistory.add(store, $("src").value, $("cfg").value, true);
  if (!opts.keepLink && typeof LinkedFile !== "undefined") LinkedFile.unlink(engine.id, false);
  $("src").value = code; $("cfg").value = config || engine.defaultConfig;
  fileName = name; $("fname").textContent = T(name);
  if (opts.keepLink && typeof LinkedFile !== "undefined") LinkedFile.syncUi();
  syncControls(); paint(); saveDraft(); fitNext = true; render();
  PhoneLayout.show(1);
}

// Replaces the whole source as one undo step. insertText goes to whatever has the focus, which is not #src while its tab is hidden or a dialog is open.
function replaceSourceKeepUndo(text) {
  const ta = $("src");
  ta.focus({ preventScroll: true });
  if (document.activeElement === ta) {
    ta.setSelectionRange(0, ta.value.length);
    document.execCommand("insertText", false, text);
  }
  if (ta.value !== text) ta.value = text;
}

function patchConfig(ctl, val) {
  let c;
  try { c = readConfig(); }
  catch (e) { syncControls(); return report(T("✖ Sửa lỗi JSON ở tab Cấu hình trước khi đổi giao diện: {msg}", { msg: e.message }), "bad"); }
  if (val === ctl.dflt && !ctl.keep) delete c[ctl.key]; else c[ctl.key] = val;
  $("cfg").value = JSON.stringify(c, null, 2); saveDraft(); render();
}
