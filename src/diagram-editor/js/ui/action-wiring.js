function openEmbeddedMeta(meta, name) {
  const id = Object.hasOwn(ENGINES, meta.tab) ? meta.tab : engine.id;
  if (id !== engine.id) switchEngine(id, false);
  setState({ code: meta.code, config: typeof meta.config === "string" ? meta.config : ENGINES[id].defaultConfig }, name);
  flash(T("✔ Đã khôi phục mã nguồn nhúng từ ảnh “{name}”.", { name }), "good");
}

function readFile(f) {
  if (/\.png$/i.test(f.name) || f.type === "image/png") {
    const r = new FileReader();
    r.onload = () => {
      const meta = DiagramMeta.extractFromPng(new Uint8Array(r.result));
      if (meta) openEmbeddedMeta(meta, f.name);
      else flash(T("✖ Ảnh PNG này không chứa mã nguồn sơ đồ nhúng từ Diagram Editor."), true);
    };
    r.onerror = () => flash(T("✖ Không đọc được file {name}: {msg}", { name: f.name, msg: r.error?.message || T("lỗi không rõ") }), true);
    r.readAsArrayBuffer(f);
    return;
  }
  const r = new FileReader();
  r.onload = () => {
    const t = String(r.result);
    if (/\.svg$/i.test(f.name) || /^\s*(?:<\?xml[\s\S]*?)?<svg\b/i.test(t)) {
      const meta = DiagramMeta.extractFromSvg(t);
      if (meta) return openEmbeddedMeta(meta, f.name);
    }
    if (/\.md$/i.test(f.name) || /```[A-Za-z]/.test(t)) {
      const blocks = MdBlocks.extract(t);
      if (blocks.length > 1) return DiagramTools.pickMarkdownBlock(blocks, f.name);
      if (blocks.length === 1) {
        const b = blocks[0];
        if (b.engine !== engine.id && Object.hasOwn(ENGINES, b.engine)) switchEngine(b.engine, false);
        return setState({ code: b.code, config: $("cfg").value }, f.name);
      }
    }
    const tab = LinkedFilePure.tabForName(f.name, ENGINES, engine.id);
    if (tab && tab !== engine.id) switchEngine(tab, false);
    const m = engine.fence && t.match(new RegExp("```" + engine.fence + "\\s*\\n([\\s\\S]*?)```"));
    setState({ code: m ? m[1].replace(/\n$/, "") : t, config: $("cfg").value }, f.name);
  };
  r.onerror = () => flash(T("✖ Không đọc được file {name}: {msg}", { name: f.name, msg: r.error?.message || T("lỗi không rõ") }), true);
  r.readAsText(f, "utf-8");
}

function jumpToError() {
  jumpToLine(+$("err").dataset.line);
}

function exportOpts() {
  return {
    transparent: $("chkTrans").checked,
    meta: $("chkMeta").checked ? { tab: engine.id, code: $("src").value, config: $("cfg").value } : null,
  };
}

const metaNote = () => $("chkMeta").checked ? " " + T("Ảnh có kèm mã nguồn và chú thích — bỏ chọn “Kèm mã” trước khi gửi ra ngoài.") : "";

// One remembered choice for both export bars.
function bindMetaToggle() {
  const boxes = [$("chkMeta"), $("dioMeta")];
  for (const b of boxes) { b.checked = EngineStore.ui.get("embedSource", true); b.onchange = () => { EngineStore.ui.set("embedSource", b.checked); boxes.forEach(x => { x.checked = b.checked; }); }; }
}

function bindExports() {
  const svgOpts = () => ({ ...exportOpts(), plainText: true });
  bindMetaToggle();
  $("btnDl").onclick = () => download(baseName() + engine.ext, new Blob([$("src").value], { type: "text/plain;charset=utf-8" }));
  $("btnMd").onclick = () => copy("```" + engine.fence + "\n" + $("src").value.replace(/\s+$/, "") + "\n```\n", T("Đã chép khối Markdown."));
  $("btnSvg").onclick = () => { const s = needSvg(); if (s) { download(baseName() + ".svg", new Blob([Exporter.svgText(s, lastBg, svgOpts())], { type: "image/svg+xml" })); flash(T("Đã tải SVG.") + metaNote()); } };
  $("btnCopySvg").onclick = () => { const s = needSvg(); s && copy(Exporter.svgText(s, lastBg, svgOpts()), T("Đã chép mã SVG vào clipboard.") + metaNote()); };
  $("btnPng").onclick = async () => {
    const s = needSvg(); if (!s) return;
    try { download(`${baseName()}@${$("pngScale").value}x.png`, await Exporter.png(s, lastBg, +$("pngScale").value, exportOpts())); flash(T("Đã tải PNG.") + metaNote()); }
    catch (e) { flash(T("✖ Không xuất được PNG: {msg}", { msg: e.message }), true); }
  };
  $("btnCopyPng").onclick = () => { const s = needSvg(); s && copy(Exporter.png(s, lastBg, +$("pngScale").value, exportOpts()), T("Đã chép ảnh PNG vào clipboard.")); };
  const buildDrawio = async name => {
    if (typeof engine.exportDrawio !== "function") return null;
    if (!await ensureReady(engine, renderSeq)) return null;
    return engine.exportDrawio($("src").value, readConfig(), name);
  };
  if ($("btnDrawio")) $("btnDrawio").onclick = async () => {
    const name = baseName();
    try {
      const res = await buildDrawio(name);
      if (!res) return;
      download(name + ".drawio", new Blob([res.xml], { type: "application/xml;charset=utf-8" }));
      const warn = res.warnings?.length ? ` ⚠ ${res.warnings.slice(0, 3).join(" · ")}` : "";
      flash(T("Đã tải file .drawio.") + warn, res.warnings?.length ? "warn" : "good");
    } catch (e) { flash(T("✖ Không xuất được .drawio: {msg}", { msg: e.message }), true); }
  };
  if ($("btnOpenDrawio")) $("btnOpenDrawio").onclick = async () => {
    const name = baseName();
    try {
      const res = await buildDrawio(name);
      if (!res) return;
      switchEngine("drawio", false);
      setState({ code: res.xml, config: ENGINES.drawio.defaultConfig }, name + ".drawio");
      const warn = res.warnings?.length ? ` ⚠ ${res.warnings.slice(0, 3).join(" · ")}` : "";
      holdFlash(T("Đã chuyển sang tab draw.io — bấm “Kết nối draw.io” để mở trình soạn.") + warn, res.warnings?.length ? "warn" : "good");
    } catch (e) { flash(T("✖ Không mở được ở tab draw.io: {msg}", { msg: e.message }), true); }
  };
}

function bindSplitter() {
  $("split").onpointerdown = e => {
    const sp = $("split"), work = $("work");
    sp.setPointerCapture(e.pointerId);
    sp.onpointermove = ev => { const r = work.getBoundingClientRect(); work.style.setProperty("--split", Math.min(80, Math.max(20, (ev.clientX - r.left) / r.width * 100)) + "%"); };
    sp.onpointerup = () => { sp.onpointermove = sp.onpointerup = null; };
  };
}

function bindActions() {
  $("src").addEventListener("input", () => { paint(); edited(); });
  $("src").addEventListener("scroll", syncScroll);
  $("cfg").addEventListener("input", () => { syncControls(); edited(); });
  document.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (e.key === "Enter") { e.preventDefault(); saveDraft(); render(); }
    if (e.key.toLowerCase() === "s") { e.preventDefault(); if (typeof LinkedFile !== "undefined" && LinkedFile.canOverwrite()) LinkedFile.save(); else $("btnDl").click(); }
  });
  document.querySelectorAll("[data-engine]").forEach(b => { b.onclick = () => { if (b.dataset.engine !== engine.id) switchEngine(b.dataset.engine); }; });
  document.querySelectorAll("[data-tab]").forEach(b => { b.onclick = () => showEditorTab(b.dataset.tab); });
  $("btnRender").onclick = () => { saveDraft(); render(); };
  $("auto").onchange = () => { EngineStore.ui.set("auto", $("auto").checked); if ($("auto").checked) render(); };
  $("pickSel").onchange = e => patchConfig({ key: e.target.dataset.key, dflt: e.target.dataset.key === "board" ? "" : undefined }, e.target.value);
  const stepMove = delta => {
    const nav = $("stepNav");
    if (!nav || nav.hidden) return;
    const seq = JSON.parse(nav.dataset.seq || "[]"), idx = Number(nav.dataset.idx) + delta;
    if (idx < 0 || idx >= seq.length) return;
    patchConfig({ key: "board", dflt: "" }, seq[idx]);
  };
  if ($("btnStepPrev")) $("btnStepPrev").onclick = () => stepMove(-1);
  if ($("btnStepNext")) $("btnStepNext").onclick = () => stepMove(1);
  $("err").onclick = jumpToError;
  $("btnAutoFix").onclick = applyAutoFix;
  $("btnFixList").onclick = () => {
    const list = $("fixList"), open = list.hidden;
    list.hidden = !open;
    $("btnFixList").setAttribute("aria-expanded", String(open));
  };
  $("btnCopyAi").onclick = copyAiPrompt;
  $("file").onchange = e => { e.target.files[0] && readFile(e.target.files[0]); e.target.value = ""; };
  $("demo").onchange = e => { const k = e.target.value, d = engine.samples[k]; if (d) { setState({ code: d[1], config: $("cfg").value }, ""); if (engine.id === "dbml" && typeof SchemaCompareView !== "undefined") SchemaCompareView.maybeOpenSample(k); } e.target.value = ""; };
  $("btnShare").onclick = ShareLink.share;
  $("btnShareEnc").onclick = ShareLink.shareEncrypted;
  $("btnOpenLink").onclick = ShareLink.askAndOpen;
  $("btnFull").hidden = !document.fullscreenEnabled;
  $("btnFull").onclick = () => document.fullscreenElement ? document.exitFullscreen() : $("pvPane").requestFullscreen();
  document.addEventListener("fullscreenchange", () => setTimeout(() => PanZoom.center(), 50));
  window.addEventListener("hashchange", async () => { if (await ShareLink.open(location.hash, "từ link chia sẻ")) cleanUrl(); });
  window.addEventListener("pagehide", saveDraft);
  document.body.ondragover = e => { e.preventDefault(); document.body.classList.add("drop"); };
  document.body.ondragleave = e => { if (!e.relatedTarget) document.body.classList.remove("drop"); };
  document.body.ondrop = e => { e.preventDefault(); document.body.classList.remove("drop"); e.dataTransfer.files[0] && readFile(e.dataTransfer.files[0]); };
  bindExports(); bindSplitter(); bindHistoryDialog(); bindDrawioTab(); DiagramTools.bind(); ExportMenu.bind(); ExportDialogs.bind(); LinkedFile.bind();
}
