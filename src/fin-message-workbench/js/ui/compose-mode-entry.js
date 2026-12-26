// Mode "Tạo điện": toolbar slot (type ▾ grouped by direction, ⧉ clone, ⬇ .fin, 📋, ↗ Read), Form | Preview panes (phone carousel), drafts per tab + type, share snapshot/restore.
const FinComposeMode = (() => {
  const esc = s => Dom.esc(s);
  const L = arr => (arr ? arr[I18n.lang === "en" ? 1 : 0] : "");
  const cur = { tab: "", type: "", state: { values: {}, off: [] }, stamp: 0, origin: null, specMode: false, view: "form" };
  let el = null, tools = null, pending = null, pendingHandoff = null, pendingScenario = null, handoffOk = true, errNote = false;

  const GROUPS = [["out", "Gửi đi"], ["in", "Giả lập VSD/CCP gửi về"], ["ack", "ACK/NAK"]];
  const groupOf = t => (t.ack ? "ack" : t.dir);
  const code = t => (t.ack ? "ACK/NAK" : `MT${t.mt}${t.sub ? "." + t.sub : ""}`);
  const type = () => FinCatalog.type(cur.type);
  const label = t => code(t) + " — " + L(t.name);
  const bic = () => FinComposeShare.memberBic(cur.tab);
  const note = (msg, cls) => FinApp.note(msg, cls);

  function syncViewUrl() {
    try {
      const u = new URL(location.href);
      if (FinApp.state().mode === "compose" && cur.view === "scenario") u.searchParams.set("view", "scenario");
      else u.searchParams.delete("view");
      history.replaceState(null, "", u);
    } catch { /* file:// may refuse replaceState */ }
  }

  function applyView() {
    const isSc = cur.view === "scenario";
    if (tools) tools.querySelectorAll(".cm-single").forEach(n => { n.hidden = isSc; });
    if (tools) tools.querySelectorAll(".cm-view-seg button").forEach(b => {
      const on = b.dataset.view === cur.view;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    });
    const sw = el && el.querySelector(".cm-switch"), work = $("cmWork"), sc = $("cmScenario");
    if (sw) sw.hidden = isSc;
    if (work) work.hidden = isSc;
    if (sc) sc.hidden = !isSc;
    if (isSc && typeof FinScenarioPanel !== "undefined") {
      errNote = false;
      const req = pendingScenario; pendingScenario = null;
      FinScenarioPanel.render(sc, () => ({ tab: cur.tab, formType: cur.type, formText: FinComposePreview.text(), bic }), req);
    } else if (!isSc) {
      refresh();
    }
    syncViewUrl();
  }

  function setView(v) {
    cur.view = v === "scenario" ? "scenario" : "form";
    applyView();
  }

  function skeleton() {
    tools.innerHTML = `<span class="seg cm-view-seg" title="${esc(T("Chuyển giữa soạn 1 điện và sinh cả luồng kịch bản UAT"))}">`
      + `<button type="button" data-view="form">${esc(T("Form"))}</button>`
      + `<button type="button" data-view="scenario">🎬 ${esc(T("Kịch bản UAT"))}</button></span>`
      + `<label class="cm-type cm-single">${esc(T("Loại điện"))} <select id="cmType"></select></label>
      <span id="cmFlag" class="cm-flag cm-single" hidden title="${esc(T("Loại này dựng theo spec/code, chưa có điện thật để đối chiếu"))}">⚑ ${esc(T("chưa đối chiếu mẫu thật"))}</span>
      <label class="chk cm-single" id="cmSpecWrap" hidden title="${esc(T("Chuyển điện tạo ra từ dạng hệ thống sang dạng đúng spec VSD (chỉ áp cho loại có lệch spec)"))}"><input type="checkbox" id="cmSpec">${esc(T("Chuẩn Spec"))}</label>
      <select id="cmFault" class="cm-fault cm-single" hidden title="${esc(T("Chèn nhanh lỗi có chủ đích để test kịch bản negative (UAT)"))}"></select>
      <button id="cmClone" class="cm-single" title="${esc(T("Giữ form, tăng số tham chiếu (SEME / :20:) để tạo điện kế tiếp"))}">⧉ ${esc(T("Nhân bản"))}</button>
      <button id="cmSave" class="main cm-single" title="${esc(T("Tải điện về máy (không gửi đi đâu)"))}">⬇ ${esc(T("Tải .fin"))}</button>
      <button id="cmCopy" class="cm-single">📋 ${esc(T("Chép"))}</button>
      <button id="cmRead" class="cm-single" title="${esc(T("Đưa điện vào ô dữ liệu của tab (giữ nội dung đang có) và chuyển sang chế độ Đọc"))}">↗ ${esc(T("Mở ở chế độ Đọc"))}</button>
      <button id="cmReset" class="cm-single" title="${esc(T("Trả form về giá trị mẫu của loại điện"))}">↺ ${esc(T("Mặc định"))}</button>`;
    el.innerHTML = `<div class="cm-root" data-i18n-skip>
      <div class="seg pane-switch cm-switch"><button>${esc(T("Form"))}</button><button>${esc(T("Xem trước"))}</button></div>
      <div class="cm-work pane-scroller" id="cmWork">
        <section class="pane"><div class="bar"><b>${esc(T("Form"))}</b><span id="cmDesc" class="muted"></span></div><div class="scroll cm-form" id="cmForm"></div></section>
        <section class="pane"><div class="bar"><b>${esc(T("Xem trước"))}</b></div><div class="scroll cm-preview" id="cmPreview"></div></section>
      </div>
      <div class="cm-scenario" id="cmScenario" hidden></div></div>`;
    tools.setAttribute("data-i18n-skip", "");
    FinComposePreview.render($("cmPreview"));
    bindPhoneSwitch(el.querySelector(".cm-switch"), $("cmWork"));
    bindToolbar();
  }

  // Same carousel as PhoneLayout, which only wires the switches present at load.
  function bindPhoneSwitch(sw, box) {
    const sync = () => { const i = box.clientWidth ? Math.round(box.scrollLeft / box.clientWidth) : 0; [...sw.children].forEach((b, k) => b.classList.toggle("on", k === i)); };
    box.addEventListener("scroll", sync, { passive: true });
    new ResizeObserver(sync).observe(box);
    sw.addEventListener("click", e => { const k = [...sw.children].indexOf(e.target); if (k >= 0) box.scrollLeft = k * box.clientWidth; });
  }

  function fillTypes() {
    const list = FinCatalog.types(cur.tab);
    $("cmType").innerHTML = GROUPS.map(([g, label]) => `<optgroup label="${esc(T(label))}">` + list.filter(t => groupOf(t) === g).map(t =>
      `<option value="${t.id}"${t.id === cur.type ? " selected" : ""}>${esc(code(t) + " — " + L(t.name) + (t.sampled ? "" : " ⚑"))}</option>`).join("") + "</optgroup>").join("");
  }

  // Original echoed by ACK/NAK: pasted text, or the last non-ACK message composed in this tab.
  function echoOf(t, s) {
    if (!t.ack || s.echoFrom === "none") return "";
    if (s.echo || s.echoFrom === "paste") return FinComposeForm.member(s.echo || "", bic());
    const et = FinCatalog.type(FinComposeShare.echoType(cur.tab));
    return et && et.profile === cur.tab ? FinCompose.compose(et.id, FinComposeForm.composeOpts(FinComposeShare.load(cur.tab, et.id), bic())) : "";
  }

  function syncQaControls() {
    const t = type(), specWrap = $("cmSpecWrap"), specCb = $("cmSpec"), faultSel = $("cmFault");
    if (typeof FinComposeQa === "undefined" || !t) return;
    const isSc = cur.view === "scenario";
    const canSpec = FinComposeQa.hasSpecMode(t);
    if (specWrap) specWrap.hidden = isSc || !canSpec;
    if (!canSpec) cur.specMode = false;
    if (specCb) specCb.checked = cur.specMode;
    if (faultSel) {
      const list = FinComposeQa.faults(t, FinComposeForm.fields(t, cur.state.nak));
      faultSel.hidden = isSc || !list.length;
      faultSel.innerHTML = `<option value="">🧪 ${esc(T("Chèn lỗi test…"))}</option>`
        + list.map(f => `<option value="${esc(f.id)}">${esc(T(f.label))}</option>`).join("");
    }
  }

  function refresh() {
    const t = type();
    let text = FinCompose.compose(t.id, { ...FinComposeForm.composeOpts(cur.state, bic()), echo: echoOf(t, cur.state) });
    if (cur.specMode && typeof FinComposeQa !== "undefined") text = FinComposeQa.toSpec(text, t);
    FinComposePreview.update({ text, tab: cur.tab, name: FinCompose.fileName(t.id, text, cur.stamp) });
    const bad = FinComposeFields.errorCount();
    if (cur.view !== "scenario") {
      if (bad) note(T("✖ {n} ô có lỗi — xem dòng đỏ trong form.", { n: bad }), "bad");
      else if (errNote) note("");
      errNote = bad > 0;
    }
  }

  function renderForm() {
    const t = type(), et = FinCatalog.type(FinComposeShare.echoType(cur.tab));
    $("cmFlag").hidden = cur.view === "scenario" || t.sampled;
    $("cmDesc").textContent = L(t.desc);
    syncQaControls();
    FinComposeFields.render({ box: $("cmForm"), t, list: FinComposeForm.fields(t, cur.state.nak), state: cur.state, bic, origin: cur.origin,
      lastLabel: et && et.profile === cur.tab ? code(et) : "", onChange });
  }

  const persist = Dom.debounce(() => { if (cur.type && !FinComposeShare.save(cur.tab, cur.type, cur.state)) note(T("⚠ Không lưu được nháp form (bộ nhớ trình duyệt đầy)."), "bad"); }, 300);
  function onChange(state, rerender) {
    cur.state = state;
    persist();
    if (rerender) renderForm();
    refresh();
  }

  // Switch type: its form comes back from its draft (or the given state).
  function pick(typeId, state, origin = null) {
    if (cur.type) FinComposeShare.save(cur.tab, cur.type, cur.state);
    cur.type = typeId;
    cur.state = state || FinComposeShare.load(cur.tab, typeId);
    cur.origin = origin || null;
    cur.specMode = false;
    cur.stamp = Date.now();
    FinComposePreview.resetName();
    FinComposeShare.save(cur.tab, cur.type, cur.state);
    fillTypes();
    renderForm();
    refresh();
  }

  function applyHandoff(h) {
    cur.tab = h.tab;
    const draft = h.type === cur.type ? cur.state : FinComposeShare.load(cur.tab, h.type);
    if (!FinComposeShare.blank(draft) && JSON.stringify(draft) !== JSON.stringify(h.state)
      && !confirm(T("Điền sẵn từ điện gốc sẽ thay nháp đang có của loại {type}. Thay?", { type: label(FinCatalog.type(h.type)) })))
      return pick(h.type), note(T("Đã giữ nháp, bỏ qua dữ liệu từ điện gốc.")), handoffOk = false;
    pick(h.type, h.state, h.origin);
    const work = $("cmWork");
    if (work) work.scrollLeft = 0;
    const hit = h.origin && h.origin.nakHits && h.origin.nakHits[0];
    const focusEl = hit ? $("cmForm").querySelector(`#cf${hit.index}`) : null;
    if (focusEl) { focusEl.scrollIntoView({ block: "center" }); focusEl.focus(); }
    return handoffOk = true;
  }

  // false ⇒ the user kept their draft, so the caller must not announce a pre-fill.
  function openHandoff(h) {
    if (!h || !FinCatalog.type(h.type)) return false;
    cur.view = "form";
    if (!el || FinApp.state().mode !== "compose") {
      pendingHandoff = h;
      handoffOk = true;
      FinApp.setMode("compose");
      return handoffOk;
    }
    applyView();
    return applyHandoff(h);
  }

  function openScenario(req) {
    if (!req || !req.typeId) return false;
    pendingScenario = { startId: req.typeId, text: req.text || "" };
    cur.view = "scenario";
    if (!el || FinApp.state().mode !== "compose") FinApp.setMode("compose");
    else applyView();
    return true;
  }

  function toTab(tab) {
    if (tab === cur.tab && cur.type) return renderForm(), refresh();
    if (cur.type) FinComposeShare.save(cur.tab, cur.type, cur.state);
    cur.tab = tab;
    cur.type = "";
    const last = FinCatalog.type(FinComposeShare.lastType(tab));
    pick(last && last.profile === tab ? last.id : FinCatalog.types(tab)[0].id);
  }

  function bindToolbar() {
    tools.querySelectorAll(".cm-view-seg button").forEach(b => { b.onclick = () => setView(b.dataset.view); });
    $("cmType").onchange = e => pick(e.target.value);
    if ($("cmSpec")) $("cmSpec").onchange = e => {
      cur.specMode = e.target.checked;
      refresh();
      note(cur.specMode ? T("Đang xem trước dạng đúng Spec VSD (bỏ tick để quay về dạng hệ thống).") : T("Đã quay về dạng hệ thống."));
    };
    if ($("cmFault")) $("cmFault").onchange = e => {
      const id = e.target.value;
      e.target.value = "";
      if (!id || typeof FinComposeQa === "undefined") return;
      const t = type(), list = FinComposeForm.fields(t, cur.state.nak);
      const res = FinComposeQa.applyFault(id, t, list, cur.state, FinComposePreview.text());
      if (!res) return;
      if (res.switchType) pick(res.switchType, res.state);
      else onChange(res.state, true);
      note(T(res.msg, res.params), "warn");
    };
    $("cmClone").onclick = () => {
      const before = cur.state;
      cur.origin = null;
      cur.stamp = Date.now();
      FinComposePreview.resetName();
      onChange(FinComposeForm.clone(cur.state, FinComposeForm.fields(type(), cur.state.nak)), true);
      note(before === cur.state ? T("ACK/NAK không có số tham chiếu để tăng.") : T("Đã nhân bản — số tham chiếu mới trong form."));
    };
    $("cmSave").onclick = () => { FinComposePreview.download(); note(T("Đã tải {name}", { name: FinComposePreview.fileName() })); };
    $("cmCopy").onclick = () => FinComposePreview.copy().then(ok => note(ok ? T("Đã chép điện.") : T("✖ Trình duyệt chặn chép — chọn chữ trong Xem trước để chép tay."), ok ? undefined : "bad"));
    $("cmRead").onclick = () => { if (!FinComposeShare.toRead(FinComposePreview.text(), FinComposePreview.fileName())) note(T("⚠ Ô dữ liệu chế độ Đọc đã quá lớn, không thêm được điện."), "bad"); };
    $("cmReset").onclick = () => {
      if (!FinComposeShare.blank(cur.state) && !confirm(T("Trả form về giá trị mẫu? Mọi giá trị đã nhập của loại {type} sẽ mất.", { type: label(type()) }))) return;
      cur.origin = null;
      onChange({ values: {}, off: [] }, true);
      note(T("Đã trả form về giá trị mẫu."));
    };
  }

  // ctx {el, tools, tab}: built on the first show; every show / tab change brings the tab's form back.
  function mount(ctx) {
    if (!el) {
      el = ctx.el; tools = ctx.tools;
      if (new URLSearchParams(location.search).get("view") === "scenario") cur.view = "scenario";
      skeleton();
      addEventListener("pagehide", () => { if (cur.type) FinComposeShare.save(cur.tab, cur.type, cur.state); });
      I18n.onChange(() => { skeleton(); if (cur.type) { fillTypes(); renderForm(); applyView(); } });
    }
    toTab(ctx.tab);
    if (pendingHandoff) { const h = pendingHandoff; pendingHandoff = null; applyHandoff(h); }
    if (pending) { const p = pending; pending = null; restore(p); }
    applyView();
  }
  const unmount = () => {
    if (cur.type) FinComposeShare.save(cur.tab, cur.type, cur.state);
    try { const u = new URL(location.href); u.searchParams.delete("view"); history.replaceState(null, "", u); } catch { /* file:// */ }
  };

  // Share link fields (spread into the payload by FinLink): mask ⇒ FinMask on values + echoed original; the member BIC never goes in; sample values only ⇒ tagged SAMPLE (no "unmasked data" question).
  function snapshot(o = {}) {
    const t = type();
    if (!t) return {};
    const out = FinComposeShare.payload(t, cur.state, !!o.mask, echoOf(t, cur.state));
    if (FinComposeShare.blank(cur.state) && !out.echo) out[FinLink.SAMPLE] = true;
    return out;
  }
  function restore(extra) {
    if (!el || !cur.tab) { pending = extra; return; }
    const r = FinComposeShare.fromPayload(extra, cur.tab);
    if (!r) return note(T("✖ Link tạo điện không khớp loại điện của tab này."), "bad");
    const draft = r.type === cur.type ? cur.state : FinComposeShare.load(cur.tab, r.type);
    if (!FinComposeShare.blank(draft) && JSON.stringify(draft) !== JSON.stringify(r.state)
      && !confirm(T("Link sẽ thay nháp đang có của loại {type}. Thay bằng dữ liệu trong link?", { type: label(FinCatalog.type(r.type)) })))
      return pick(r.type), note(T("Đã giữ nháp, bỏ qua dữ liệu trong link."));
    pick(r.type, r.state);
  }

  FinApp.registerMode("compose", { label: "Tạo điện", mount, unmount, snapshot, restore });
  return { snapshot, restore, openHandoff, openScenario, setView, state: () => ({ tab: cur.tab, type: cur.type, state: cur.state, origin: cur.origin, view: cur.view }) };
})();
