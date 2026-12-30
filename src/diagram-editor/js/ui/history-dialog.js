// Version history dialog with inline Myers line diff + full JSON backup/restore of saved diagrams across all engines.
function renderHistoryDiff(oldCode, curCode, atLabel) {
  const box = $("hDiff"), esc = Highlight.esc;
  const a = oldCode.split("\n"), b = curCode.split("\n"), ops = SeqDiff.diff(a, b);
  if (!ops) {
    box.innerHTML = `<div class="muted">${esc(T("Hai bản khác nhau quá nhiều để hiển thị diff chi tiết."))}</div>`;
    box.hidden = false; return;
  }
  let ins = 0, del = 0;
  const lines = ops.map(o => {
    if (o.op === "ins") { ins++; return `<div class="d-ins">+ ${esc(b[o.b])}</div>`; }
    if (o.op === "del") { del++; return `<div class="d-del">- ${esc(a[o.a])}</div>`; }
    return `<div class="d-eq">  ${esc(a[o.a])}</div>`;
  }).join("");
  const summary = !ins && !del ? T("Giống hệt bản đang mở.") : T("So với bản đang mở ({at}): +{ins} / −{del} dòng", { at: atLabel, ins, del });
  box.innerHTML = `<div class="hdiff-head"><span>${esc(summary)}</span><button type="button" data-act="close-diff">✕</button></div><pre class="hdiff-body">${lines}</pre>`;
  box.hidden = false;
}

function showHistory() {
  const h = VersionHistory.list(store), esc = Highlight.esc;
  const lblRestore = T("Khôi phục"), lblDiff = T("So sánh"), lblDel = T("Xoá");
  $("hDiff").hidden = true; $("hDiff").innerHTML = "";
  $("hList").innerHTML = h.length ? h.map(v => `<li data-t="${v.t}"><b>${esc(new Date(v.t).toLocaleString(I18n.lang))}</b> · ${T("{n} dòng", { n: v.code.split("\n").length })}
      <button data-act="restore">${lblRestore}</button> <button data-act="diff">${lblDiff}</button> <button data-act="del">${lblDel}</button><code>${esc(v.code.split("\n").find(l => l.trim() && !/^(---|%%)/.test(l.trim())) || "")}</code></li>`).join("")
    : `<li class="muted">${T("Chưa có phiên bản nào (hoặc trình duyệt chặn lưu trữ).")}</li>`;
  if (!$("hist").open) $("hist").showModal();
}

function exportAllSaved() {
  const data = {};
  let total = 0;
  for (const id of Object.keys(ENGINES)) {
    const items = EngineStore.of(id).get("saved", []);
    if (Array.isArray(items) && items.length) { data[id] = items; total += items.length; }
  }
  if (!total) return flash(T("Chưa có sơ đồ nào được lưu để sao lưu."), true);
  const payload = { app: "diagram-editor", version: 1, exportedAt: new Date().toISOString(), saved: data };
  download(`diagram-editor-backup-${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  flash(T("✔ Đã xuất {n} sơ đồ đã lưu ra file JSON.", { n: total }), "good");
}

// Nothing already saved here is dropped or replaced by an older copy; what no longer fits is counted.
function mergeSaved(cur, items, max) {
  const byId = new Map(cur.map(x => [x.id, x]));
  let added = 0, full = 0, older = 0;
  for (const it of items) {
    if (!it || typeof it.id !== "string" || typeof it.name !== "string" || !it.payload || typeof it.payload !== "object") continue;
    const own = byId.get(it.id);
    if (own) { if ((it.t || 0) > (own.t || 0)) byId.set(it.id, it); else if ((it.t || 0) < (own.t || 0)) older++; }
    else if (byId.size >= max) full++;
    else { byId.set(it.id, it); added++; }
  }
  return { list: [...byId.values()].sort((a, b) => (b.t || 0) - (a.t || 0)), added, full, older };
}

function importAllSaved(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const parsed = JSON.parse(String(r.result));
      if (!parsed || parsed.app !== "diagram-editor" || typeof parsed.saved !== "object") throw new Error(T("không phải file sao lưu của Diagram Editor"));
      let added = 0, full = 0, older = 0;
      for (const [id, items] of Object.entries(parsed.saved)) {
        if (!Object.hasOwn(ENGINES, id) || !Array.isArray(items)) continue;
        const st = EngineStore.of(id), cur = st.get("saved", []);
        const merged = mergeSaved(cur, items, SavedSessions.MAX);
        if (!st.set("saved", merged.list)) throw new Error(T("bộ nhớ trình duyệt đầy hoặc bị chặn"));
        added += merged.added; full += merged.full; older += merged.older;
      }
      saved?.fill();
      if (full) flash(T("⚠ Đã nhập {n} sơ đồ; {m} sơ đồ không vào được vì danh sách đã đủ {max} bản.", { n: added, m: full, max: SavedSessions.MAX }), "warn");
      else if (older) flash(T("✔ Đã nhập {n} sơ đồ mới. ⚠ Giữ nguyên {k} sơ đồ đang có vì mới hơn bản sao lưu.", { n: added, k: older }), "warn");
      else flash(T("✔ Đã nhập {n} sơ đồ mới vào danh sách đã lưu.", { n: added }), "good");
    } catch (e) { flash(T("✖ Không nhập được bản lưu: {msg}", { msg: e.message }), true); }
  };
  r.onerror = () => flash(T("✖ Không đọc được file {name}: {msg}", { name: file.name, msg: r.error?.message || T("lỗi không rõ") }), true);
  r.readAsText(file, "utf-8");
}

function bindHistoryDialog() {
  $("btnHist").onclick = showHistory;
  $("hClose").onclick = () => $("hist").close();
  $("hSave").onclick = () => { flash(VersionHistory.add(store, $("src").value, $("cfg").value, true) ? T("Đã lưu phiên bản.") : T("Không lưu: bản này trùng bản mới nhất, rỗng hoặc trình duyệt chặn lưu trữ.")); showHistory(); };
  $("hClear").onclick = () => { if (confirm(T("Xoá toàn bộ lịch sử phiên bản?"))) { VersionHistory.clear(store); showHistory(); } };
  $("hExportSaved").onclick = exportAllSaved;
  $("hImportSaved").onchange = e => { if (e.target.files[0]) importAllSaved(e.target.files[0]); e.target.value = ""; };
  $("hDiff").onclick = e => { if (e.target.dataset.act === "close-diff") $("hDiff").hidden = true; };
  $("hList").onclick = e => {
    const b = e.target.closest("button"), t = +e.target.closest("li")?.dataset.t, v = VersionHistory.list(store).find(x => x.t === t);
    if (!b || !v) return;
    if (b.dataset.act === "del") { VersionHistory.remove(store, t); return showHistory(); }
    if (b.dataset.act === "diff") { renderHistoryDiff(v.code, $("src").value, new Date(v.t).toLocaleString(I18n.lang)); return; }
    const keepLink = LinkedFile.hasHandle();
    setState({ code: v.code, config: v.config }, keepLink ? fileName : "", { keepLink });
    $("hist").close(); flash(T("Đã khôi phục bản {at} (bản đang sửa trước đó đã được lưu vào lịch sử).", { at: new Date(v.t).toLocaleString(I18n.lang) }));
  };
}
