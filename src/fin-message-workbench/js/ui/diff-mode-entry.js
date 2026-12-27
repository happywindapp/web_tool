// Mode "⇄ So sánh" (registerMode("diff"), ?mode=diff): two-message A/B diff + folder-to-folder sub-view (?mode=diff&view=folders) via FinFolderDiffPanel.
const FinDiffMode = (() => {
  const esc = s => Dom.esc(s);
  const byTab = new Map();
  let el = null, tools = null, mounted = false, curTab = "bond", pending = null, view = "pair", fromFolders = false;

  const stateOf = tab => {
    if (!byTab.has(tab)) byTab.set(tab, { a: "", b: "", idxA: 0, idxB: 0, ignoreTech: false, ignoreKeys: "", onlyDiff: false, filter: "all" });
    return byTab.get(tab);
  };
  const st = () => stateOf(curTab);

  function syncViewUrl(drop) {
    try {
      const u = new URL(location.href);
      if (!drop && FinApp.state().mode === "diff" && view === "folders") u.searchParams.set("view", "folders");
      else u.searchParams.delete("view");
      history.replaceState(null, "", u);
    } catch { /* file:// may refuse replaceState */ }
  }

  function applyView() {
    const isFolders = view === "folders";
    if (tools) {
      tools.querySelectorAll(".df-single").forEach(n => { n.hidden = isFolders; });
      tools.querySelectorAll(".df-view-seg button").forEach(b => {
        const on = b.dataset.dfView === view;
        b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      });
    }
    const backBtn = $("dfBackFolders");
    if (backBtn) backBtn.hidden = isFolders || !fromFolders;
    const pairBox = $("dfPairWrap"), fldBox = $("dfFoldersWrap");
    if (pairBox) pairBox.hidden = isFolders;
    if (fldBox) fldBox.hidden = !isFolders;
    if (isFolders && fldBox && typeof FinFolderDiffPanel !== "undefined") {
      FinFolderDiffPanel.mount(fldBox, curTab, (p, fs) => {
        fromFolders = true;
        openPair(p.a.raw, p.b.raw, { ignoreTech: fs.ignoreTech, ignoreKeys: fs.ignoreKeys, keepFromFolders: true });
        FinApp.note(T("Đang xem cặp từ so sánh 2 thư mục ({by}).", { by: p.by }));
      });
    } else if (!isFolders) {
      syncToolbarState();
      renderResult();
    }
    if (isFolders) syncViewUrl();
    else syncViewUrl(true);
  }

  function setView(v) {
    view = v === "folders" ? "folders" : "pair";
    if (view === "folders") fromFolders = false;
    applyView();
  }

  function parseBox(text) {
    const msgs = text && text.trim() ? FinBlocks.parse(text).messages : [];
    return msgs.map((m, i) => {
      const id = FinIdentify.identify(m, curTab);
      const mt = id.head + (id.sub ? "." + id.sub : "");
      const name = id.type ? id.type.name[I18n.lang === "en" ? 1 : 0] : (m.kind === "ack" ? (m.ack.status || "ACK/NAK") : mt || "?");
      return { i, m, mt: mt || "?", label: `#${i + 1} ${mt || "?"} — ${name}` };
    });
  }

  function syncBoxMeta(side, list, idx) {
    const badge = $(side === "a" ? "dfMtA" : "dfMtB");
    const sel = $(side === "a" ? "dfPickA" : "dfPickB");
    const cur = list[idx] || list[0];
    if (badge) badge.textContent = cur ? cur.mt : "";
    if (sel) {
      sel.hidden = list.length <= 1;
      if (list.length > 1) {
        sel.innerHTML = list.map(x => `<option value="${x.i}"${x.i === (cur ? cur.i : 0) ? " selected" : ""}>${esc(x.label)}</option>`).join("");
      }
    }
    return cur ? cur.m : null;
  }

  function renderResult() {
    if (!el || !$("dfOut")) return;
    const s = st();
    const listA = parseBox(s.a), listB = parseBox(s.b);
    if (s.idxA >= listA.length) s.idxA = 0;
    if (s.idxB >= listB.length) s.idxB = 0;
    const mA = syncBoxMeta("a", listA, s.idxA);
    const mB = syncBoxMeta("b", listB, s.idxB);
    const res = FinDiff.compare(mA, mB, { ignoreTech: s.ignoreTech, ignoreKeys: s.ignoreKeys, onlyDiff: s.onlyDiff });
    FinDiffTable.render($("dfOut"), res, { ignoreTech: s.ignoreTech, filter: s.filter });
  }

  function readFileInto(side, file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      const text = FinInput.decodeUtf8(r.result), s = st();
      s[side] = text;
      s[side === "a" ? "idxA" : "idxB"] = 0;
      const ta = $(side === "a" ? "dfA" : "dfB");
      if (ta) ta.value = text;
      renderResult();
      FinApp.note(T("Đã nạp file {name} vào ô {side}.", { name: file.name, side: side.toUpperCase() }));
    };
    r.onerror = () => FinApp.note(T("✖ Không đọc được: {names}", { names: file.name }), "bad");
    r.readAsArrayBuffer(file);
  }

  function syncToolbarState() {
    const s = st();
    if ($("dfIgnoreTech")) $("dfIgnoreTech").checked = s.ignoreTech;
    if ($("dfOnlyDiff")) $("dfOnlyDiff").checked = s.onlyDiff;
    const readMsgs = FinApp.state().rows ? FinApp.state().rows.length : 0;
    if ($("dfPickRead")) $("dfPickRead").disabled = readMsgs < 2;
  }

  function exportDiff(kind) {
    const s = st(), isMasked = $("maskShare").checked;
    let rawA = s.a, rawB = s.b;
    if (isMasked) {
      try { const p = FinLink.maskPair(rawA, rawB); rawA = p.a; rawB = p.b; }
      catch (e) { return FinApp.note(T("✖ Không xuất được bản đã che: {msg}", { msg: e.message }), "bad"); }
    }
    const listA = parseBox(rawA), listB = parseBox(rawB);
    const mA = (listA[s.idxA] || listA[0] || {}).m || null, mB = (listB[s.idxB] || listB[0] || {}).m || null;
    const res = FinDiff.compare(mA, mB, { ignoreTech: s.ignoreTech, ignoreKeys: s.ignoreKeys, onlyDiff: s.onlyDiff });
    const rows = s.filter === "all" ? res.rows : res.rows.filter(r => r.state === s.filter);
    if (!rows.length) return FinApp.note(T("Không có dòng nào để xuất."), "bad");
    const sc = v => FinLink.scrub(v === null ? "" : String(v));
    const fKey = r => (r.section === "B4" && r.path && r.path !== "SYS" ? `${r.path}/` : `${r.section}:`) + (r.qual ? `${r.tag}::${r.qual}` : r.tag) + (r.occ > 1 ? ` #${r.occ}` : "");
    if (kind === "csv") {
      const head = [T("Đường dẫn / Field"), T("Trạng thái"), T("Điện A"), T("Điện B"), T("Ý nghĩa")];
      const body = rows.map(r => [fKey(r), r.state, sc(r.a), sc(r.b), FinDiff.label(r, I18n.lang)]);
      Dom.download(FinRows.csv(head, body), `fin-diff-${curTab}${isMasked ? "-masked" : ""}.csv`, "text/csv;charset=utf-8");
      FinApp.note(T("Đã xuất {n} dòng so sánh (.csv).", { n: I18n.num(rows.length) }) + (isMasked ? " " + T("Dữ liệu đã che.") : ""), "good");
      return;
    }
    const clean = v => sc(v).replace(/\r?\n/g, " ↵ ").replace(/\|/g, "\\|");
    const md = [
      `| ${T("Đường dẫn / Field")} | ${T("Trạng thái")} | ${T("Điện A")} | ${T("Điện B")} |`,
      `|---|---|---|---|`,
      ...rows.map(r => `| \`${fKey(r)}\` | ${r.state} | ${clean(r.a) || "—"} | ${clean(r.b) || "—"} |`),
    ].join("\n");
    Dom.copy(md).then(ok => FinApp.note(ok ? T("✔ Đã chép bảng so sánh (Markdown).") + (isMasked ? " " + T("Dữ liệu đã che.") : "") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad"));
  }

  function skeleton() {
    tools.innerHTML = `<span class="seg df-view-seg">`
      + `<button type="button" data-df-view="pair">${esc(T("2 điện"))}</button>`
      + `<button type="button" data-df-view="folders">📁 ${esc(T("2 thư mục"))}</button></span>`
      + `<button type="button" id="dfBackFolders" hidden>${esc(T("← Quay lại so 2 thư mục"))}</button>`
      + `<label class="chk df-single" title="${esc(T("Bỏ qua session/ISN block 1, giờ/MIR block 2, block 5 và :20:/SEME"))}"><input type="checkbox" id="dfIgnoreTech">${esc(T("Bỏ qua field kỹ thuật"))}</label>`
      + `<label class="chk df-single" title="${esc(T("Ẩn các field có giá trị giống nhau giữa A và B"))}"><input type="checkbox" id="dfOnlyDiff">${esc(T("Chỉ hiện dòng khác"))}</label>`
      + `<button type="button" id="dfSwap" class="df-single" title="${esc(T("Đổi nội dung ô A và ô B"))}">⇄ ${esc(T("Đổi A ↔ B"))}</button>`
      + `<button type="button" id="dfDemo" class="df-single" title="${esc(T("Nạp cặp điện mẫu của tab đang mở"))}">${esc(T("Mẫu so sánh"))}</button>`
      + `<button type="button" id="dfPickRead" class="df-single" title="${esc(T("Chọn 2 điện đã nạp ở chế độ Đọc để so sánh"))}">${esc(T("Chọn từ Đọc…"))}</button>`
      + `<button type="button" id="dfMd" class="df-single" title="${esc(T("Chép bảng so sánh dạng Markdown (tôn trọng Che dữ liệu)"))}">📋 ${esc(T("Chép MD"))}</button>`
      + `<button type="button" id="dfCsv" class="df-single" title="${esc(T("Tải bảng so sánh thành CSV (tôn trọng Che dữ liệu)"))}">⬇ CSV</button>`
      + `<button type="button" id="dfClear" class="df-single" title="${esc(T("Xoá nội dung cả hai ô A và B"))}">${esc(T("Xoá A/B"))}</button>`;

    const boxHtml = (side, label) => `<section class="df-box" data-side="${side}">`
      + `<div class="bar"><b>${esc(label)}</b><code class="df-mt" id="dfMt${side.toUpperCase()}"></code>`
      + `<select class="df-pick" id="dfPick${side.toUpperCase()}" hidden aria-label="${esc(label)}"></select>`
      + `<label class="btn df-file" title="${esc(T("Mở file .fin vào ô này"))}">📂 ${esc(T("Mở file…"))}<input type="file" id="dfFile${side.toUpperCase()}" accept=".fin,.txt,.ack,.nak,.out"></label>`
      + `</div>`
      + `<textarea id="df${side.toUpperCase()}" class="code df-ta" spellcheck="false" placeholder="${esc(T("Dán 1 điện .fin hoặc kéo-thả file vào đây…"))}"></textarea>`
      + `</section>`;

    el.innerHTML = `<div class="df-root">`
      + `<div id="dfPairWrap"><div class="df-inputs">${boxHtml("a", T("Điện A"))}${boxHtml("b", T("Điện B"))}</div><div class="df-out" id="dfOut"></div></div>`
      + `<div id="dfFoldersWrap" hidden></div>`
      + `</div>`;

    tools.querySelectorAll(".df-view-seg button").forEach(b => { b.onclick = () => setView(b.dataset.dfView); });
    $("dfBackFolders").onclick = () => setView("folders");

    const later = Dom.debounce(renderResult, 180);
    for (const side of ["a", "b"]) {
      const S = side.toUpperCase(), ta = $("df" + S), fi = $("dfFile" + S), pk = $("dfPick" + S);
      const box = el.querySelector(`.df-box[data-side="${side}"]`);
      ta.oninput = () => { st()[side] = ta.value; st()["idx" + S] = 0; later(); };
      fi.onchange = e => { const f = e.target.files[0]; e.target.value = ""; readFileInto(side, f); };
      pk.onchange = e => { st()["idx" + S] = +e.target.value || 0; renderResult(); };
      box.ondragover = e => { if (e.dataTransfer && e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.stopPropagation(); box.classList.add("df-drop"); } };
      box.ondragleave = e => { if (!box.contains(e.relatedTarget)) box.classList.remove("df-drop"); };
      box.ondrop = e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); box.classList.remove("df-drop"); readFileInto(side, e.dataTransfer.files[0]); } };
    }

    $("dfIgnoreTech").onchange = e => { st().ignoreTech = e.target.checked; renderResult(); };
    $("dfOnlyDiff").onchange = e => { st().onlyDiff = e.target.checked; renderResult(); };
    $("dfSwap").onclick = () => {
      const s = st();
      [s.a, s.b] = [s.b, s.a];
      [s.idxA, s.idxB] = [s.idxB, s.idxA];
      $("dfA").value = s.a; $("dfB").value = s.b;
      renderResult();
    };
    $("dfDemo").onclick = () => {
      const key = `${curTab}-diff`, pair = FinDemos.pair(key);
      if (!pair) return;
      openPair(pair.a, pair.b, { ignoreTech: false });
      FinApp.note(T("Đã nạp mẫu: {name}", { name: T(FinDemos.name(key)) }));
    };
    $("dfPickRead").onclick = () => openPicker(FinApp.state().sel);
    $("dfMd").onclick = () => exportDiff("md");
    $("dfCsv").onclick = () => exportDiff("csv");
    $("dfClear").onclick = () => {
      const s = st();
      s.a = ""; s.b = ""; s.idxA = 0; s.idxB = 0; s.filter = "all";
      $("dfA").value = ""; $("dfB").value = "";
      renderResult();
      FinApp.note("");
    };
    $("dfOut").onclick = e => {
      const btn = e.target.closest("button.df-chip[data-f]");
      if (!btn) return;
      st().filter = btn.dataset.f;
      renderResult();
    };
  }

  function openPair(a, b, opts = {}) {
    curTab = FinApp.state().tab || curTab;
    const s = st();
    s.a = typeof a === "string" ? a : "";
    s.b = typeof b === "string" ? b : "";
    s.idxA = 0; s.idxB = 0;
    s.filter = "all";
    s.ignoreKeys = typeof opts.ignoreKeys === "string" ? opts.ignoreKeys : "";
    if (!opts.keepFromFolders) fromFolders = false;
    view = "pair";
    if (typeof opts.ignoreTech === "boolean") s.ignoreTech = opts.ignoreTech;
    if (typeof opts.onlyDiff === "boolean") s.onlyDiff = opts.onlyDiff;
    if (FinApp.state().mode !== "diff") FinApp.setMode("diff");
    else {
      if ($("dfA")) $("dfA").value = s.a;
      if ($("dfB")) $("dfB").value = s.b;
      applyView();
    }
  }

  function openPicker(fromIndex) {
    FinDiffTable.openPicker(fromIndex, (aRaw, bRaw, aIdx, bIdx, tab) => {
      curTab = tab;
      openPair(aRaw, bRaw);
      FinApp.note(T("Đang so sánh điện #{a} và #{b}.", { a: aIdx + 1, b: bIdx + 1 }));
    });
  }

  function mount(ctx) {
    if (ctx.tab !== curTab) fromFolders = false;
    curTab = ctx.tab;
    if (!el) {
      el = ctx.el; tools = ctx.tools;
      el.setAttribute("data-i18n-skip", "");
      tools.setAttribute("data-i18n-skip", "");
      const qv = new URLSearchParams(location.search).get("view");
      if (qv === "folders") view = "folders";
      skeleton();
      I18n.onChange(() => { if (!el) return; skeleton(); if (mounted) { $("dfA").value = st().a; $("dfB").value = st().b; applyView(); } });
    }
    mounted = true;
    if (pending) { const p = pending; pending = null; applyExtra(p); }
    $("dfA").value = st().a;
    $("dfB").value = st().b;
    applyView();
  }

  const unmount = () => { mounted = false; syncViewUrl(true); };

  // Notice: also handle ?mode=diff&view=folders when mounted initially.
  function applyExtra(extra) {
    if (!extra || (typeof extra.a !== "string" && typeof extra.b !== "string")) {
      FinApp.note(T("✖ Link so sánh không chứa dữ liệu A/B hợp lệ."), "bad");
      return;
    }
    const s = st();
    s.a = typeof extra.a === "string" ? extra.a : "";
    s.b = typeof extra.b === "string" ? extra.b : "";
    s.idxA = 0; s.idxB = 0; s.filter = "all";
    s.ignoreTech = extra.ignoreTech === true;
    s.ignoreKeys = typeof extra.ignoreKeys === "string" ? extra.ignoreKeys : "";
    view = "pair";
    fromFolders = false;
    if (mounted && $("dfA")) {
      $("dfA").value = s.a;
      $("dfB").value = s.b;
      applyView();
    }
  }

  function snapshot(o = {}) {
    if (view === "folders") throw new Error(T("So sánh 2 thư mục không đưa nội dung vào link chia sẻ — hãy xuất CSV hoặc mở 1 cặp điện."));
    const s = st();
    if (!s.a.trim() && !s.b.trim()) throw new Error(T("Chưa có dữ liệu ở ô A và B."));
    const pair = o.mask ? FinLink.maskPair(s.a, s.b) : { a: s.a, b: s.b };
    const out = { a: pair.a, b: pair.b };
    if (s.ignoreTech) out.ignoreTech = true;
    if (FinDemos.isDiffSample(s.a, s.b)) out[FinLink.SAMPLE] = true;
    return out;
  }

  function restore(extra) {
    if (!el) { pending = extra; return; }
    applyExtra(extra);
  }

  FinApp.registerMode("diff", { label: "⇄ So sánh", mount, unmount, refresh: syncToolbarState, snapshot, restore });
  return { openPair, openPicker, setView, state: () => ({ tab: curTab, view, fromFolders, ...st() }) };
})();
