// Folder-to-folder regression diff panel inside Diff mode (?mode=diff&view=folders): reads A/B via FinFolderReader (+ webkitdirectory + .zip) into RAM, runs FinSetDiff, exports CSV respecting masking.
const FinFolderDiffPanel = (() => {
  const esc = s => Dom.esc(s);
  const BY_LABEL = {
    path: ["Cùng đường dẫn", ""],
    "type+ref": ["Loại + tham chiếu", ""],
    "type+link": ["Loại + liên kết", ""],
    "type+order": ["Ghép theo thứ tự", "fd-by-warn"],
  };
  const perTab = new Map();
  let rootEl = null, curTab = "bond", onOpenPair = null, busy = false;

  const stateOf = tab => {
    if (!perTab.has(tab)) perTab.set(tab, { nameA: "", nameB: "", filesA: [], filesB: [], ignoreTech: true, ignoreKeys: "", filter: "all", result: null, lastScroll: 0 });
    return perTab.get(tab);
  };
  const st = () => stateOf(curTab);

  const hasFsa = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
  const hasWebkit = () => typeof document !== "undefined" && "webkitdirectory" in document.createElement("input");

  function recompute() {
    const s = st();
    if (!s.filesA.length && !s.filesB.length) { s.result = null; return null; }
    s.result = FinSetDiff.compare(s.filesA, s.filesB, { ignoreTech: s.ignoreTech, ignoreKeys: s.ignoreKeys });
    return s.result;
  }

  async function readFromZip(file) {
    const buf = await file.arrayBuffer();
    const z = await FinZip.extract(buf, { includeCsv: false });
    return z.files.map(e => ({ rel: `${file.name}/${e.name}`, text: FinInput.decodeUtf8(e.bytes) }));
  }

  async function readFromHandle(dirHandle) {
    const guard = FinFolderReader.makeGuard();
    const list = [];
    await FinFolderReader.walkHandle(dirHandle, "", list, guard, "", { includeZip: true });
    guard.stopped = false;
    list.sort((a, b) => a.rel.localeCompare(b.rel));
    const zipItems = list.filter(x => /\.zip$/i.test(x.rel));
    const finItems = list.filter(x => !/\.zip$/i.test(x.rel));
    const res = finItems.length ? await FinFolderReader.readBatched(finItems, dirHandle.name || "folder", guard, null, { onProgress: msg => FinApp.note(msg) }) : { files: [] };
    const out = res.files.map(f => ({ rel: f.name, text: f.text }));
    if (typeof FinZip !== "undefined") {
      for (const zItem of zipItems) {
        try {
          const z = await FinZip.extract(await (await zItem.getFile()).arrayBuffer(), { includeCsv: false });
          for (const e of z.files) out.push({ rel: `${zItem.rel}/${e.name}`, text: FinInput.decodeUtf8(e.bytes) });
        } catch { /* skip unreadable zip */ }
      }
    }
    return out;
  }

  async function readFromWebkit(fileList) {
    const all = [...fileList].filter(f => FinFolderReader.matchFile(f.name, "", { includeZip: true }));
    if (!all.length) return { name: "", files: [] };
    const firstRel = all[0].webkitRelativePath || "";
    const name = firstRel.includes("/") ? firstRel.split("/")[0] : T("thư mục");
    const relOf = f => { const p = f.webkitRelativePath || f.name, k = p.indexOf("/"); return k >= 0 ? p.slice(k + 1) : p; };
    const out = [];
    for (const f of all.sort((a, b) => relOf(a).localeCompare(relOf(b)))) {
      if (/\.zip$/i.test(f.name) && typeof FinZip !== "undefined") {
        try {
          const z = await FinZip.extract(await f.arrayBuffer(), { includeCsv: false });
          for (const e of z.files) out.push({ rel: `${relOf(f)}/${e.name}`, text: FinInput.decodeUtf8(e.bytes) });
        } catch { /* skip bad zip */ }
      } else {
        out.push({ rel: relOf(f), text: FinInput.decodeUtf8(await f.arrayBuffer()) });
      }
    }
    return { name, files: out };
  }

  function applySide(side, name, files) {
    const s = st();
    const key = side === "a" ? "A" : "B";
    s["name" + key] = name;
    s["files" + key] = files;
    s.lastScroll = 0;
    const res = recompute();
    render();
    const count = res ? res.summary["total" + key] : 0;
    if (!count) FinApp.note(T("Không thấy điện .fin nào trong “{name}”.", { name }), "warn");
    else FinApp.note(T("Đã nạp {n} điện từ “{name}” vào bên {side}.", { n: I18n.num(count), name, side: key }), "good");
  }

  async function openHandle(side, dirHandle) {
    if (busy || !dirHandle) return null;
    busy = true;
    try {
      const files = await readFromHandle(dirHandle);
      applySide(side, dirHandle.name || "folder", files);
      return st().result;
    } finally { busy = false; }
  }

  async function pickFolder(side) {
    if (busy) return;
    if (!hasFsa()) { const inp = $("fdDir" + side.toUpperCase()); if (hasWebkit() && inp) inp.click(); return; }
    try { await openHandle(side, await window.showDirectoryPicker({ mode: "read" })); }
    catch (e) {
      if (e && e.name === "AbortError") return;
      if (e && e.name === "SecurityError" && hasWebkit()) { const inp = $("fdDir" + side.toUpperCase()); if (inp) inp.click(); return; }
      FinApp.note(T("✖ Không mở được thư mục: {msg}", { msg: e ? e.message : "" }), "bad");
    }
  }

  function exportCsv() {
    const s = st(), res = s.result;
    if (!res || (!res.pairs.length && !res.onlyA.length && !res.onlyB.length)) {
      return FinApp.note(T("Không có kết quả để xuất."), "bad");
    }
    const isMasked = $("maskShare").checked;
    const sc = v => isMasked ? FinLink.scrub(v) : String(v ?? "");
    const head = [T("Trạng thái"), T("Cách ghép"), "MT", T("File A"), T("File B"), T("Field khác")];
    const body = [];
    for (const p of res.pairs) {
      if (s.filter !== "all" && ((s.filter === "same" && !p.same) || (s.filter === "diff" && p.same) || s.filter === "onlyA" || s.filter === "onlyB")) continue;
      let keys = p.keys, same = p.same;
      if (isMasked) {
        try {
          const mp = FinLink.maskPair(p.a.raw, p.b.raw);
          const d = FinDiff.compare(mp.a, mp.b, { ignoreTech: s.ignoreTech, ignoreKeys: s.ignoreKeys, onlyDiff: true });
          same = d.summary.changed === 0;
          keys = [...new Set(d.rows.map(r => (r.section === "B4" ? (r.qual ? `${r.tag}::${r.qual}` : r.tag) : `${r.section}.${r.tag}`)))];
        } catch {
          body.push(["skipped", T(BY_LABEL[p.by][0]), p.a.mt || p.b.mt, sc(p.a.rel), sc(p.b.rel), T("Bản đã che có số điện khác bản gốc — bỏ qua cặp này.")]);
          continue;
        }
      }
      body.push([same ? T("Giống") : T("Khác"), T(BY_LABEL[p.by][0]), p.a.mt || p.b.mt, sc(p.a.rel), sc(p.b.rel), keys.join(", ")]);
    }
    if (s.filter === "all" || s.filter === "onlyA") {
      for (const x of res.onlyA) body.push([T("Chỉ A"), "", x.mt, sc(x.rel), "", ""]);
    }
    if (s.filter === "all" || s.filter === "onlyB") {
      for (const x of res.onlyB) body.push([T("Chỉ B"), "", x.mt, "", sc(x.rel), ""]);
    }
    if (!body.length) return FinApp.note(T("Không có dòng nào để xuất."), "bad");
    Dom.download(FinRows.csv(head, body), `fin-folder-diff-${curTab}${isMasked ? "-masked" : ""}.csv`, "text/csv;charset=utf-8");
    FinApp.note(T("Đã xuất {n} dòng so sánh thư mục (.csv).", { n: I18n.num(body.length) }) + (isMasked ? " " + T("Dữ liệu đã che.") : ""), "good");
  }

  function kpi(key, label, value, cls) {
    const s = st(), on = s.filter === key ? " rc-on" : "";
    return `<div class="st-kpi st-click ${cls || ""}${on}" data-fd-f="${key}" tabindex="0" role="button" aria-pressed="${s.filter === key}">`
      + `<div class="st-kv">${I18n.num(value)}</div><div class="st-kl">${esc(label)}</div></div>`;
  }

  function sideCard(side, label) {
    const s = st(), key = side === "a" ? "A" : "B";
    const name = s["name" + key], fCount = s["files" + key].length, mCount = s.result ? s.result.summary["total" + key] : 0;
    const info = name ? `${esc(name)} — ${esc(T("{n} điện ({f} file)", { n: I18n.num(mCount), f: I18n.num(fCount) }))}` : esc(T("Chưa chọn"));
    return `<div class="fd-side-card">`
      + `<b>${esc(label)}</b><span class="fd-side-info muted">${info}</span>`
      + `<span class="fd-side-btns">`
      + `<button type="button" data-fd-pick="${side}">📁 ${esc(side === "a" ? T("Chọn thư mục A…") : T("Chọn thư mục B…"))}</button>`
      + `<label class="btn df-file" title="${esc(T("Mở file .zip chứa điện .fin"))}">🗜 ${esc(T("Chọn .zip"))}<input type="file" id="fdZip${key}" accept=".zip"></label>`
      + `<input type="file" id="fdDir${key}" webkitdirectory multiple hidden>`
      + `</span></div>`;
  }

  function renderRows(res) {
    const s = st(), rows = [];
    if (s.filter === "all" || s.filter === "same" || s.filter === "diff") {
      res.pairs.forEach((p, idx) => {
        if (s.filter === "same" && !p.same) return;
        if (s.filter === "diff" && p.same) return;
        const [byTxt, byCls] = BY_LABEL[p.by] || [p.by, ""];
        const stCls = p.same ? "df-st-same" : "df-st-diff";
        const stTxt = p.same ? "= " + T("Giống") : "≠ " + T("Khác");
        rows.push(`<tr class="fd-row ${stCls}" data-fd-pair="${idx}">`
          + `<td><span class="df-badge ${stCls}">${esc(stTxt)}</span></td>`
          + `<td><span class="fd-by ${byCls}">${esc(T(byTxt))}</span></td>`
          + `<td><code>${esc(p.a.mt || p.b.mt)}</code></td>`
          + `<td class="fd-path">${esc(p.a.rel)}</td>`
          + `<td class="fd-path">${esc(p.b.rel)}</td>`
          + `<td class="fd-keys">${p.keys.length ? p.keys.map(k => `<code>${esc(k)}</code>`).join(" ") : "—"}</td>`
          + `<td><button type="button" class="fd-open" data-fd-pair="${idx}">${esc(T("Mở xem"))}</button></td>`
          + `</tr>`);
      });
    }
    if (s.filter === "all" || s.filter === "onlyA") {
      res.onlyA.forEach(x => rows.push(`<tr class="fd-row df-st-a"><td><span class="df-badge df-st-a">− ${esc(T("Chỉ A"))}</span></td><td>—</td><td><code>${esc(x.mt)}</code></td><td class="fd-path">${esc(x.rel)}</td><td class="muted">—</td><td>—</td><td></td></tr>`));
    }
    if (s.filter === "all" || s.filter === "onlyB") {
      res.onlyB.forEach(x => rows.push(`<tr class="fd-row df-st-b"><td><span class="df-badge df-st-b">+ ${esc(T("Chỉ B"))}</span></td><td>—</td><td><code>${esc(x.mt)}</code></td><td class="muted">—</td><td class="fd-path">${esc(x.rel)}</td><td>—</td><td></td></tr>`));
    }
    return rows.length ? rows.join("") : `<tr><td colspan="7" class="more">${esc(T("Không có dòng nào khớp bộ lọc."))}</td></tr>`;
  }

  function render() {
    if (!rootEl) return;
    const s = st(), res = s.result;
    let body = "";
    if (!res) {
      body = `<div class="empty">${esc(T("Chọn thư mục hoặc file .zip ở cả A và B để kiểm hồi quy giữa 2 bộ điện (chỉ đọc trong RAM, không đụng chế độ Đọc)."))}</div>`;
    } else {
      const sum = res.summary;
      const pct = sum.pairs ? Math.round((sum.same / sum.pairs) * 100) : 0;
      const summaryLine = sum.pairs && sum.same === sum.pairs && !sum.onlyA && !sum.onlyB
        ? `<span class="df-note df-note-ok">✔ ${esc(T("Mọi cặp đều giống nhau (100%)."))}</span>`
        : sum.pairs
          ? `<span class="muted">${esc(T("Khớp {pct}% ({same}/{total} cặp giống nhau).", { pct, same: I18n.num(sum.same), total: I18n.num(sum.pairs) }))}</span>`
          : "";
      body = `<div class="st-kpis fd-kpis">`
        + kpi("same", T("Giống"), sum.same, "st-ok")
        + kpi("diff", T("Khác"), sum.diff, sum.diff ? "st-warn" : "")
        + kpi("onlyA", T("Chỉ có trong A"), sum.onlyA, sum.onlyA ? "st-bad" : "")
        + kpi("onlyB", T("Chỉ có trong B"), sum.onlyB, "")
        + `</div>`
        + (summaryLine ? `<div class="fd-summary-line">${summaryLine}</div>` : "")
        + `<div class="df-tbl-wrap fd-tbl-wrap"><table class="df-tbl fd-tbl"><thead><tr>`
        + `<th>${esc(T("Trạng thái"))}</th><th>${esc(T("Cách ghép"))}</th><th>MT</th>`
        + `<th>${esc(T("File A"))}</th><th>${esc(T("File B"))}</th><th>${esc(T("Field khác"))}</th><th></th>`
        + `</tr></thead><tbody>${renderRows(res)}</tbody></table></div>`;
    }

    rootEl.innerHTML = `<div class="fd-root">`
      + `<div class="fd-sides">${sideCard("a", T("Thư mục A"))}${sideCard("b", T("Thư mục B"))}</div>`
      + `<div class="fd-bar">`
      + `<label class="chk"><input type="checkbox" id="fdIgnoreTech"${s.ignoreTech ? " checked" : ""}>${esc(T("Bỏ qua field kỹ thuật"))}</label>`
      + `<label class="fd-ig-wrap">${esc(T("Bỏ qua thêm field"))} <input type="text" id="fdIgnoreKeys" class="search-q fd-ig" value="${esc(s.ignoreKeys)}" placeholder="${esc(T("Ví dụ: 98A::PREP, 20C::RELA, B5"))}" autocomplete="off" spellcheck="false"></label>`
      + `<button type="button" id="fdSwap" title="${esc(T("Đổi thư mục A và B"))}">⇄ ${esc(T("Đổi A ↔ B"))}</button>`
      + `<button type="button" id="fdCsv"${res ? "" : " disabled"}>⬇ CSV</button>`
      + `<button type="button" id="fdClear" title="${esc(T("Xoá kết quả A/B"))}">${esc(T("Xoá A/B"))}</button>`
      + `</div>`
      + body + `</div>`;

    bindEvents();
    const wrap = rootEl.closest(".mode-pane");
    if (wrap) wrap.scrollTop = s.lastScroll || 0;
  }

  function bindEvents() {
    rootEl.querySelectorAll("button[data-fd-pick]").forEach(b => { b.onclick = () => pickFolder(b.dataset.fdPick); });
    for (const side of ["a", "b"]) {
      const K = side.toUpperCase();
      const zipInp = $("fdZip" + K), dirInp = $("fdDir" + K);
      if (zipInp) zipInp.onchange = async e => {
        const f = e.target.files[0]; e.target.value = "";
        if (!f) return;
        try { applySide(side, f.name, await readFromZip(f)); }
        catch { FinApp.note(T("✖ Không đọc được: {names}", { names: f.name }), "bad"); }
      };
      if (dirInp) dirInp.onchange = async e => {
        const fs = [...e.target.files]; e.target.value = "";
        if (!fs.length) return;
        const r = await readFromWebkit(fs);
        applySide(side, r.name, r.files);
      };
    }
    const it = $("fdIgnoreTech"), ik = $("fdIgnoreKeys"), sw = $("fdSwap"), cs = $("fdCsv"), cl = $("fdClear");
    if (it) it.onchange = () => { st().ignoreTech = it.checked; recompute(); render(); };
    if (ik) ik.oninput = () => { const p = ik.selectionStart; st().ignoreKeys = ik.value; recompute(); render(); const nx = $("fdIgnoreKeys"); if (nx) { nx.focus(); nx.setSelectionRange(p, p); } };
    if (sw) sw.onclick = () => {
      const s = st();
      [s.nameA, s.nameB] = [s.nameB, s.nameA];
      [s.filesA, s.filesB] = [s.filesB, s.filesA];
      recompute(); render();
    };
    if (cs) cs.onclick = exportCsv;
    if (cl) cl.onclick = () => { const s = st(); s.nameA = s.nameB = ""; s.filesA = s.filesB = []; s.result = null; s.filter = "all"; s.lastScroll = 0; render(); };

    rootEl.onclick = e => {
      const k = e.target.closest("[data-fd-f]");
      if (k) { st().filter = k.dataset.fdF; render(); return; }
      const pairEl = e.target.closest("[data-fd-pair]");
      if (pairEl && st().result && onOpenPair) {
        const wrap = rootEl.closest(".mode-pane");
        if (wrap) st().lastScroll = wrap.scrollTop;
        const p = st().result.pairs[Number(pairEl.dataset.fdPair)];
        if (p) onOpenPair(p, st());
      }
    };
  }

  function mount(el, tab, openPairCb) {
    rootEl = el; curTab = tab; onOpenPair = openPairCb;
    render();
  }

  function loadSides(tab, filesA, filesB, nameA = "A", nameB = "B") {
    curTab = tab;
    const s = stateOf(tab);
    s.nameA = nameA; s.nameB = nameB;
    s.filesA = filesA || []; s.filesB = filesB || [];
    s.filter = "all";
    recompute();
    if (rootEl) render();
    return s.result;
  }

  return { mount, render, openHandle, loadSides, exportCsv, state: () => ({ ...st() }) };
})();
