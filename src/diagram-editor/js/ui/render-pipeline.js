const readyEngines = new Set();
let pendingFix = null, lastErrCode = "", lastErrDetail = "";

function clearErrTools() {
  pendingFix = null; lastErrCode = ""; lastErrDetail = "";
  const tools = $("errTools"), list = $("fixList"), btnFix = $("btnAutoFix"), btnList = $("btnFixList"), btnAi = $("btnCopyAi");
  if (!tools) return;
  tools.hidden = list.hidden = btnFix.hidden = btnList.hidden = btnAi.hidden = true;
  btnList.setAttribute("aria-expanded", "false");
  list.replaceChildren();
}

function jumpToLine(line) {
  const ta = $("src"), lines = ta.value.split("\n");
  if (engine.external || !line || line > lines.length) return;
  showEditorTab("code");
  const start = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
  ta.focus(); ta.setSelectionRange(start, start + lines[line - 1].length);
  ta.scrollTop = Math.max(0, (line - 5) * parseFloat(getComputedStyle(ta).lineHeight)); syncScroll();
}

function showFixOffer(fixed) {
  pendingFix = fixed;
  const n = fixed.fixes.length, btnFix = $("btnAutoFix"), btnList = $("btnFixList"), list = $("fixList");
  btnFix.textContent = T("🔧 Sửa {n} chỗ", { n });
  btnFix.hidden = false;
  btnList.textContent = T("Xem danh sách ({n})", { n });
  btnList.hidden = false;
  btnList.setAttribute("aria-expanded", "false");
  list.replaceChildren(...fixed.fixes.map(f => {
    const li = document.createElement("li");
    li.textContent = T("dòng {line}:{col} — {msg}", { line: f.line, col: f.col, msg: f.msg });
    li.onclick = () => jumpToLine(f.line);
    return li;
  }));
  list.hidden = true;
  $("btnCopyAi").hidden = true;
  $("errTools").hidden = false;
}

function showCopyAiOffer() {
  pendingFix = null;
  $("btnAutoFix").hidden = $("btnFixList").hidden = $("fixList").hidden = true;
  $("btnCopyAi").hidden = false;
  $("errTools").hidden = false;
}

function applyAutoFix() {
  if (!pendingFix || engine.id !== "mermaid") return;
  const { code, fixes } = pendingFix;
  showEditorTab("code");
  if ($("src").value !== lastErrCode) {
    clearErrTools();
    flash(T("Mã đã đổi sau lần báo lỗi — đang vẽ lại để tính lại chỗ cần sửa."), "warn");
    return render();
  }
  replaceSourceKeepUndo(code);
  clearErrTools();
  paint(); saveDraft();
  holdFlash(T("✔ Đã sửa {n} chỗ — nhấn Ctrl+Z trong ô Mã để hoàn tác.", { n: fixes.length }), "good");
  render();
}

function copyAiPrompt() {
  if (!lastErrCode) return;
  const promptText = [
    T("Sơ đồ Mermaid sau đang bị lỗi khi vẽ:"),
    "",
    lastErrDetail,
    "",
    "```mermaid",
    lastErrCode.replace(/\s+$/, ""),
    "```",
    "",
    T("Hãy sửa lỗi cú pháp và trả lại toàn bộ mã Mermaid hợp lệ."),
  ].join("\n");
  copy(promptText, T("Đã chép câu hỏi cho AI (lưu ý: có chứa mã nguồn sơ đồ)."));
}

// Returns false when the renderer files are missing; the editor locks so the draft is not overwritten.
async function ensureReady(eng, seq) {
  if (readyEngines.has(eng.id)) return true;
  report(T("Đang tải thư viện {lib}…", { lib: eng.lib }), "muted");
  try {
    await eng.ready();
    readyEngines.add(eng.id);
    if (seq === renderSeq) $("src").readOnly = $("cfg").readOnly = false;
    return true;
  } catch (e) {
    if (seq === renderSeq) {
      $("src").readOnly = $("cfg").readOnly = true;
      report(T("✖ Không nạp được thư viện {file} — hãy tải cả thư mục vendor/ cùng file HTML.", { file: e.message }), "bad");
    }
    return false;
  }
}

function mountSvg(res) {
  const node = SvgSanitizer.clean(res.svg), stage = $("stage");
  stage.replaceChildren(node); stage.classList.remove("stale");
  const vb = node.viewBox.baseVal;
  node.style.maxWidth = "none";
  if (vb && vb.width) { node.setAttribute("width", vb.width); node.setAttribute("height", vb.height); }
  $("view").style.backgroundColor = lastBg = res.bg;
  if (fitNext) { fitNext = false; PanZoom.center(); }
  if (typeof PreviewNav !== "undefined") PreviewNav.afterRender(res);
}

function fillPick(pick) {
  const sel = $("pickSel");
  sel.hidden = !pick;
  if (!pick) return;
  sel.title = pick.title || T("Chọn view cần vẽ");
  sel.replaceChildren(...pick.options.map(([v, label]) => new Option(label, v)));
  sel.value = pick.value;
  sel.dataset.key = pick.key;
}

async function renderFailed(e, code, eng, seq) {
  const line = e.line || 0, syntax = e.syntax;
  const what = e.what || (line && syntax ? T("Lỗi cú pháp ở dòng {line}", { line }) : syntax ? T("Lỗi cú pháp") : T("Lỗi khi vẽ"));
  const detail = String(e?.message || e);
  $("stage").classList.toggle("stale", !!currentSvg());
  const lines = code.split("\n").length;
  clearErrTools();
  lastErrCode = code; lastErrDetail = detail;
  report(`✖ ${what}` + (currentSvg() ? T(" — đang hiện bản vẽ hợp lệ gần nhất (mờ).") : "."), "bad", detail, Math.min(line, lines));
  if (eng?.id !== "mermaid" || typeof MermaidFix === "undefined") return;
  const fixed = MermaidFix.run(code);
  if (fixed.fixes.length > 0 && fixed.code !== code) {
    try {
      await mermaid.parse(fixed.code);
      if (seq === renderSeq) showFixOffer(fixed);
      return;
    } catch { /* only offer the button when the repaired code actually parses */ }
  }
  if (seq === renderSeq) showCopyAiOffer();
}

async function render() {
  const seq = ++renderSeq, eng = engine, code = $("src").value, cfgText = $("cfg").value;
  let cfg;
  try { cfg = readConfig(); } catch (e) { clearErrTools(); return report(T("✖ Cấu hình JSON lỗi: {msg}", { msg: e.message }), "bad"); }
  if (!code.trim()) { clearErrTools(); $("stage").replaceChildren(); return report(T("Chưa có nội dung."), "muted"); }
  if (!await ensureReady(eng, seq) || seq !== renderSeq) return;
  const t0 = performance.now();
  try {
    if (eng.id === "dbml") SchemaCompareView.refresh(code);
    const res = await eng.render(code, cfg, seq);
    if (seq !== renderSeq) return;
    if (res.external) return drawioReport();
    clearErrTools();
    mountSvg(res);
    fillPick(res.pick);
    const stepNav = $("stepNav");
    if (stepNav) {
      stepNav.hidden = !res.stepNav;
      if (res.stepNav) {
        stepNav.dataset.seq = JSON.stringify(res.stepNav.seq);
        stepNav.dataset.idx = String(res.stepNav.idx);
        $("btnStepPrev").disabled = res.stepNav.idx <= 0;
        $("btnStepNext").disabled = res.stepNav.idx >= res.stepNav.seq.length - 1;
      }
    }
    $("btnExportZip").hidden = typeof eng.renderAllViews !== "function" || (res.viewCount || 0) < 2;
    if ($("btnD2AnimSvg")) $("btnD2AnimSvg").hidden = eng.id !== "d2" || (res.boardCount || 0) < 1;
    if (typeof SchemaCheckPanel !== "undefined") SchemaCheckPanel.afterRender(eng.id === "dbml" ? DbmlEngine.lastDb() : null, cfg);
    report(T("✔ Đã vẽ sơ đồ {type} · {ms} ms", { type: res.type, ms: Math.round(performance.now() - t0) }), "good");
    const warnings = [...(res.warnings || [])];
    if (/<image\b[^>]*\bhref="https?:/i.test(res.svg)) warnings.push(T("Ảnh / icon từ Internet bị chặn — tool không gọi mạng."));
    if (warnings.length) flash(`⚠ ${warnings.slice(0, 4).join(" · ")}`, "warn");
    else if (Date.now() > heldUntil) flash("");
    VersionHistory.add(store, code, cfgText);
  } catch (e) {
    if (seq === renderSeq) await renderFailed(e, code, eng, seq);
  }
}
