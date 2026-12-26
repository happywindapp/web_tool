// Compose UAT scenario panel: pick start message + branch, inspect each generated step, download Send/ + Receive/ zip via shared Zip, or send all messages to Read.
const FinScenarioPanel = (() => {
  const esc = s => Dom.esc(s);
  const L = arr => (arr ? arr[I18n.lang === "en" ? 1 : 0] : "");
  const EXPECT_META = {
    ok: { cls: "sc-ok", text: "Đủ" },
    missing: { cls: "sc-warn", text: "Chưa đủ" },
    mismatch: { cls: "sc-mismatch", text: "Lệch giá trị" },
    error: { cls: "sc-bad", text: "Lỗi / NAK" },
  };
  let box = null, st = { tab: "", startId: "", scenarioId: "", sel: 0, externalText: null, items: [], sourceKind: "default" }, getCtx = null;

  function syncSelection(tab, req) {
    const starts = FinScenario.startsForProfile(tab);
    if (tab !== st.tab) {
      st.tab = tab;
      st.startId = starts[0] || "";
      st.externalText = null;
      st.sel = 0;
    }
    if (req && req.startId && starts.includes(req.startId)) {
      st.startId = req.startId;
      st.externalText = req.text || null;
      st.sel = 0;
    } else if (!starts.includes(st.startId)) {
      st.startId = starts[0] || "";
    }
    const list = FinScenario.forStart(st.startId);
    if (!list.some(x => x.id === st.scenarioId)) st.scenarioId = list[0] ? list[0].id : "";
  }

  function resolveStartText(ctx) {
    if (st.externalText) { st.sourceKind = "read"; return st.externalText; }
    if (ctx.formType === st.startId && ctx.formText) { st.sourceKind = "form"; return ctx.formText; }
    st.sourceKind = "default";
    return FinCompose.compose(st.startId, { memberBic: ctx.bic() });
  }

  function compute() {
    const ctx = getCtx();
    if (!st.scenarioId) { st.items = []; return; }
    try {
      st.items = FinScenario.build({
        scenarioId: st.scenarioId,
        startText: resolveStartText(ctx),
        memberBic: ctx.bic(),
        now: Date.now(),
      });
    } catch (e) {
      st.items = [];
      FinApp.note("✖ " + (e && e.message ? e.message : String(e)), "bad");
    }
    if (st.sel >= st.items.length) st.sel = 0;
  }

  function sourceLabel() {
    if (st.sourceKind === "read") return T("Nguồn: điện từ chế độ Đọc");
    if (st.sourceKind === "form") return T("Nguồn: form đang soạn");
    return T("Nguồn: mẫu mặc định");
  }

  function draw() {
    if (!box) return;
    const ctx = getCtx(), starts = FinScenario.startsForProfile(ctx.tab), list = FinScenario.forStart(st.startId);
    const sc = FinScenario.byId(st.scenarioId);
    if (!starts.length || !sc) { box.innerHTML = `<div class="empty">—</div>`; return; }
    const exp = EXPECT_META[sc.expect] || EXPECT_META.ok;
    const unsampled = [...new Set(st.items.filter(it => !it.sampled).map(it => `MT${it.mt}`))];
    const startOpts = starts.map(id => {
      const t = FinCatalog.type(id);
      const code = `MT${t.mt}${t.sub ? "." + t.sub : ""}`;
      return `<option value="${esc(id)}"${id === st.startId ? " selected" : ""}>${esc(code + " — " + L(t.name))}</option>`;
    }).join("");
    const scOpts = list.map(s => `<option value="${esc(s.id)}"${s.id === st.scenarioId ? " selected" : ""}>${esc(L(s.name))}</option>`).join("");
    const curItem = st.items[st.sel] || st.items[0];

    const stepHtml = st.items.map((it, idx) => {
      const dirLbl = it.folder === "Send" ? T("Gửi") : T("Nhận");
      const flag = !it.sampled ? `<span class="sc-flag" title="${esc(T("Loại này dựng theo spec/code, chưa có điện thật để đối chiếu"))}">⚑ ${esc(T("chưa đối chiếu mẫu thật"))}</span>` : "";
      return `<button type="button" class="sc-step${idx === st.sel ? " on" : ""}" data-sc-idx="${idx}" aria-pressed="${idx === st.sel}">`
        + `<span class="sc-step-top"><span class="sc-dir ${it.folder === "Send" ? "sc-send" : "sc-recv"}">${esc(dirLbl)}</span>`
        + `<code>${esc(it.mt)}</code><span class="sc-step-name">${esc(L(it.name))}</span></span>`
        + `<span class="sc-step-sub"><span class="muted">${esc(it.folder + "/" + it.fileName)}</span>${flag}</span>`
        + `</button>`;
    }).join("");

    const previewHtml = curItem
      ? `<div class="sc-phead"><b>${esc(curItem.folder + "/" + curItem.fileName)}</b>`
        + (!curItem.sampled ? ` <span class="cm-flag">⚑ ${esc(T("chưa đối chiếu mẫu thật"))}</span>` : "")
        + ` <button type="button" id="scCopyOne">📋 ${esc(T("Chép điện này"))}</button></div>`
        + `<pre class="code cp-text sc-pre">${FinComposePreview.paint(curItem.text)}</pre>`
      : "";

    box.innerHTML = `<div class="sc-root" data-i18n-skip>
      <div class="cp-warn">⚠ ${esc(T("Chỉ dùng UAT/simulator — MAC/CHK giữ chỗ, không đặt vào thư mục STP thật"))}</div>
      <div class="sc-bar">
        <label class="sc-field"><span>${esc(T("Điện mở đầu"))}</span> <select id="scStart">${startOpts}</select></label>
        <label class="sc-field"><span>${esc(T("Nhánh kịch bản"))}</span> <select id="scPick">${scOpts}</select></label>
        <button type="button" id="scZip" class="main" title="${esc(T("Tải cả luồng thành file zip gồm thư mục Send/ và Receive/"))}">⬇ ${esc(T("Tải zip"))}</button>
        <button type="button" id="scRead" title="${esc(T("Đưa toàn bộ điện của kịch bản vào ô dữ liệu chế độ Đọc (giữ nội dung đang có)"))}">↗ ${esc(T("Mở ở chế độ Đọc"))}</button>
      </div>
      <div class="sc-meta">
        <span class="sc-src">${esc(sourceLabel())}</span>
        ${st.sourceKind === "read" ? `<button type="button" id="scUseForm" title="${esc(T("Dùng điện đang soạn ở Form làm điện mở đầu"))}">${esc(T("Dùng form"))}</button>` : ""}
        <span class="muted">${esc(L(sc.desc))}</span>
        <span class="sc-exp ${exp.cls}">${esc(T("Trạng thái Đối soát dự kiến"))}: <b>${esc(T(exp.text))}</b></span>
      </div>
      ${unsampled.length ? `<div class="sc-note-flag">⚑ ${esc(T("Lưu ý: bước {types} chưa có mẫu thật để đối chiếu.", { types: unsampled.join(", ") }))}</div>` : ""}
      <div class="sc-grid">
        <section class="pane sc-list-pane">
          <div class="bar"><b>${esc(T("Các bước trong luồng ({n} điện)", { n: I18n.num(st.items.length) }))}</b></div>
          <div class="scroll sc-steps">${stepHtml}</div>
        </section>
        <section class="pane sc-prev-pane">
          <div class="bar"><b>${esc(T("Xem trước"))}</b><span class="muted">${curItem ? esc(T("Đang chọn: {file}", { file: curItem.fileName })) : ""}</span></div>
          <div class="scroll sc-prev-body">${previewHtml}</div>
        </section>
      </div>
    </div>`;
    bind();
  }

  async function downloadZip() {
    if (!st.items.length) return;
    try {
      const blob = await Zip.create(FinScenario.zipEntries(st.items));
      const name = `fin-uat-${st.scenarioId.replace(/[^a-z0-9.-]/gi, "_")}.zip`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      FinApp.note(T("Đã tải {name} ({n} điện)", { name, n: I18n.num(st.items.length) }), "good");
    } catch (e) {
      FinApp.note(T("✖ Không tạo được file zip: {msg}", { msg: String(e && e.message ? e.message : e) }), "bad");
    }
  }

  function openInRead() {
    if (!st.items.length) return;
    const joined = st.items.map(it => `// ${it.folder}/${it.fileName}\n${it.text}`).join("\n");
    if (!FinComposeShare.toRead(joined, `uat-${st.scenarioId}.fin`)) {
      FinApp.note(T("⚠ Ô dữ liệu chế độ Đọc đã quá lớn, không thêm được điện."), "bad");
      return;
    }
    FinApp.note(T("Đã nạp kịch bản {n} điện vào chế độ Đọc.", { n: I18n.num(st.items.length) }), "good");
  }

  function bind() {
    const startSel = $("scStart"), pickSel = $("scPick"), useForm = $("scUseForm"), zipBtn = $("scZip"), readBtn = $("scRead"), copyOne = $("scCopyOne");
    if (startSel) startSel.onchange = e => {
      st.startId = e.target.value; st.externalText = null; st.sel = 0;
      const list = FinScenario.forStart(st.startId);
      st.scenarioId = list[0] ? list[0].id : "";
      compute(); draw();
    };
    if (pickSel) pickSel.onchange = e => { st.scenarioId = e.target.value; st.sel = 0; compute(); draw(); };
    if (useForm) useForm.onclick = () => { st.externalText = null; compute(); draw(); };
    if (zipBtn) zipBtn.onclick = downloadZip;
    if (readBtn) readBtn.onclick = openInRead;
    if (copyOne) copyOne.onclick = () => {
      const it = st.items[st.sel];
      if (!it) return;
      Dom.copy(it.text).then(ok => FinApp.note(ok ? T("Đã chép điện.") : T("✖ Trình duyệt chặn chép — chọn chữ trong Xem trước để chép tay."), ok ? undefined : "bad"));
    };
    box.querySelectorAll("button[data-sc-idx]").forEach(btn => {
      btn.onclick = () => { st.sel = +btn.dataset.scIdx; draw(); };
    });
  }

  function render(el, ctxFn, req) {
    box = el;
    getCtx = ctxFn;
    const ctx = getCtx();
    syncSelection(ctx.tab, req);
    compute();
    draw();
  }

  const state = () => ({ ...st });

  return { render, state };
})();
