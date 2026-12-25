// draw.io tab: #src keeps the XML, so history, saved diagrams and share links work as in every other tab.
function drawioReport() {
  if (DrawioEmbed.live) report(T("✔ Đã nạp sơ đồ vào draw.io."), "good");
  else report(T("Sơ đồ đang nằm trong trình duyệt này — bấm “Kết nối draw.io” để mở trình soạn."), "muted");
}

function drawioConnect() {
  $("dioGate").hidden = true; $("dioFail").hidden = true; $("dioFrame").hidden = false;
  report(T("Đang kết nối embed.diagrams.net…"), "muted");
  DrawioEmbed.connect($("src").value, $("dioFrame"), I18n.lang);
}

function dataUrlToBlob(url) {
  const [head, body] = url.split(","), mime = /^data:([^;,]+)/.exec(head)?.[1] || "application/octet-stream";
  const bytes = head.includes(";base64") ? Uint8Array.from(atob(body), c => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(body));
  return new Blob([bytes], { type: mime });
}

function bindDrawioTab() {
  let pendingExportMode = "download";
  DrawioEmbed.init({
    onReady: () => drawioReport(),
    onFail: () => { $("dioFrame").hidden = true; $("dioGate").hidden = false; $("dioFail").hidden = false; report(T("✖ Không kết nối được embed.diagrams.net — kiểm tra mạng / proxy. Sơ đồ vẫn còn trong trình duyệt."), "bad"); },
    onChange: (xml, explicit) => {
      if (engine.id !== "drawio") { // a late autosave can arrive just after leaving the tab
        const s = EngineStore.of("drawio");
        DraftStore.save("drawio", s, xml, s.get("draft", null)?.config || DrawioEngine.defaultConfig);
        return;
      }
      if (explicit) VersionHistory.add(store, $("src").value, $("cfg").value, true);
      $("src").value = xml; saveDraft();
      if (explicit) flash(T("Đã lưu vào trình duyệt này."));
    },
    onExport: (data, format) => {
      const blob = dataUrlToBlob(data);
      if (pendingExportMode === "copy" && format === "png") copy(blob, T("Đã chép ảnh PNG vào clipboard."));
      else download(`${baseName()}${format === "png" ? `@${$("dioScale").value}x.png` : ".svg"}`, blob);
      pendingExportMode = "download";
    },
  });
  $("dioConnect").onclick = drawioConnect;
  $("dioDl").onclick = () => $("btnDl").click();
  $("dioFull").hidden = !document.fullscreenEnabled;
  $("dioFull").onclick = () => document.fullscreenElement ? document.exitFullscreen() : $("drawioPane").requestFullscreen();
  const reqExport = (format, mode) => {
    if (!DrawioEmbed.live) return flash(T("Hãy kết nối draw.io trước khi xuất ảnh."), true);
    pendingExportMode = mode;
    DrawioEmbed.exportAs(format, { scale: +$("dioScale").value || 2, transparent: $("dioTrans").checked });
  };
  $("dioSvg").onclick = () => reqExport($("dioMeta").checked ? "xmlsvg" : "svg", "download");
  $("dioPng").onclick = () => reqExport("png", "download");
  $("dioCopyPng").onclick = () => reqExport("png", "copy");
}
