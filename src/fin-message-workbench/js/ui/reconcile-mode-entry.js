// Mode "🔁 Đối soát" (registerMode("reconcile"), ?mode=reconcile): reconciles already-loaded Read messages into transaction/request flows; clicking a message jumps to Read and selects it; CSV & Mermaid flow diagram respect "Che dữ liệu" + ⚙ member BIC.
const FinReconcileMode = (() => {
  const esc = s => Dom.esc(s);
  const PAGE = 200;
  let el = null, tools = null, mounted = false, statusFilter = "all", q = "", selectedKey = "", limit = PAGE, lastTab = "";

  const matchesQuery = g => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    const hay = [g.key, ...(g.refs || []), g.label[0], g.label[1], ...g.steps.map(s => `${s.mt} ${s.nakCode} ${s.ref}`)].join(" ").toLowerCase();
    return hay.includes(needle);
  };

  function jumpToMessage(index) { FinApp.setMode("read"); FinApp.select(index); PhoneLayout.show(2); }

  function exportCsv() {
    const st = FinApp.state(), msgs = st.result ? st.result.messages : [];
    if (!msgs.length) return FinApp.note(T("Không có điện nào để xuất."), "bad");
    const isMasked = $("maskShare").checked;
    let srcMsgs = msgs, srcChks = st.chks, srcChains = st.chains;
    if (isMasked) {
      const a = FinRows.analyse(FinLink.maskText(st.text), st.tab, { fix: FinInput.dropDividers, member: "", fmt: I18n.num, lang: I18n.lang, t: T });
      if (a.msgs.length !== msgs.length) return FinApp.note(T("✖ Bản đã che có số điện khác bản gốc — không xuất."), "bad");
      srcMsgs = a.msgs; srcChks = a.chks; srcChains = a.chains;
    }
    const all = FinFlow.build(srcMsgs, { profile: st.tab, chks: srcChks, chains: srcChains });
    const list = all.filter(g => (statusFilter === "all" || g.status === statusFilter) && matchesQuery(g));
    if (!list.length) return FinApp.note(T("Không có nhóm nào khớp bộ lọc để xuất."), "bad");
    const head = ["#", T("Khoá nhóm"), T("Trạng thái"), T("Số điện"), T("Gửi → ACK/NAK"), T("Đầu → cuối nhóm"), T("Các điện trong luồng"), T("Chưa thấy trong dữ liệu đã nạp"), T("Lệch giá trị"), T("Lỗi / NAK")];
    const body = list.map((g, idx) => {
      const mismatches = g.issues.filter(x => x.kind === "value-mismatch");
      const errs = g.issues.filter(x => x.kind !== "value-mismatch");
      return [
        idx + 1, FinLink.scrub(g.key), FinReconcileCard.statusText(g.status), g.steps.length,
        FinFlow.formatDuration(g.ackLatencySec),
        FinFlow.formatDuration(g.spanSec),
        FinLink.scrub(g.steps.map(FinReconcileCard.stepLabel).join(" -> ")),
        FinLink.scrub(g.missing.map(m => FinReconcileCard.missingText(m, srcMsgs, srcChks)).join("; ")),
        FinLink.scrub(mismatches.map(x => FinReconcileCard.issueText(x, isMasked)).join("; ")),
        FinLink.scrub(errs.map(x => FinReconcileCard.issueText(x, isMasked)).join("; ")),
      ];
    });
    const name = `fin-reconcile-${st.tab}${isMasked ? "-masked" : ""}.csv`;
    Dom.download(FinRows.csv(head, body), name, "text/csv;charset=utf-8");
    FinApp.note(T("Đã xuất {n} nhóm đối soát.", { n: I18n.num(list.length) }) + (isMasked ? " " + T("Dữ liệu đã che.") : ""), "good");
  }

  function kpiCard(filterKey, label, value, sub, cls) {
    const on = statusFilter === filterKey ? " rc-on" : "";
    return `<div class="st-kpi st-click ${cls || ""}${on}" data-f="${filterKey}" tabindex="0" role="button" aria-pressed="${statusFilter === filterKey}">`
      + `<div class="st-kv">${esc(value)}</div><div class="st-kl">${esc(label)}</div>`
      + (sub ? `<div class="st-ks muted">${esc(sub)}</div>` : "") + `</div>`;
  }

  function render() {
    if (!el || !tools) return;
    const st = FinApp.state(), msgs = st.result ? st.result.messages : [], num = I18n.num;
    const groups = FinFlow.build(msgs, { profile: st.tab, chks: st.chks, chains: st.chains });
    const sum = FinFlow.summary(groups);

    const shown = groups.filter(g => (statusFilter === "all" || g.status === statusFilter) && matchesQuery(g));
    const selIdx = selectedKey ? shown.findIndex(g => g.key === selectedKey) : -1;
    if (selectedKey && selIdx < 0) selectedKey = "";
    const targetGroups = selIdx >= 0 ? [shown[selIdx]] : shown;
    const isMasked = $("maskShare").checked;
    const selectedLabel = selIdx >= 0 ? (isMasked ? T("Nhóm #{n}", { n: selIdx + 1 }) : FinLink.scrub(selectedKey)) : "";

    tools.innerHTML = `<span class="muted">${esc(T("Dữ liệu từ chế độ Đọc ({n} điện · {g} nhóm)", { n: num(msgs.length), g: num(sum.total) }))}</span>`
      + ` <input type="text" id="rcSearch" class="search-q rc-q" value="${esc(q)}" placeholder="${esc(T("Lọc nhóm (khoá, MT, mã NAK…)"))}" autocomplete="off" spellcheck="false">`
      + DiagramHandoff.controlsHtml({ hasGroups: targetGroups.length > 0, selectedLabel })
      + ` <button type="button" id="rcCsv" title="${esc(T("Tải báo cáo đối soát thành CSV (tôn trọng Che dữ liệu và BIC ⚙)"))}"${sum.total ? "" : " disabled"}>⬇ CSV</button>`
      + ` <button type="button" id="rcBack">← ${esc(T("Về chế độ Đọc"))}</button>`;
    const back = $("rcBack"), csvBtn = $("rcCsv"), sr = $("rcSearch");
    if (back) back.onclick = () => FinApp.setMode("read");
    if (csvBtn) csvBtn.onclick = exportCsv;
    if (sr) sr.oninput = () => { q = sr.value; limit = PAGE; const p = sr.selectionStart; render(); const nx = $("rcSearch"); if (nx) { nx.focus(); nx.setSelectionRange(p, p); } };
    DiagramHandoff.bind(tools, {
      groups: targetGroups, msgs, tab: st.tab, masked: isMasked,
      onClearSel: () => { selectedKey = ""; render(); }, onNote: FinApp.note,
    });

    const ccpAttachments = st.tab === "ccp" && typeof FinAttach !== "undefined" ? FinAttach.list("ccp") : [];
    const ccpHtml = st.tab === "ccp" && typeof FinCcpMarginPanel !== "undefined"
      ? FinCcpMarginPanel.render(msgs, ccpAttachments, { masked: isMasked })
      : "";

    if (!msgs.length && !ccpHtml) {
      el.innerHTML = `<div class="empty">${esc(T("Chưa có điện nào ở chế độ Đọc — chuyển về Đọc để dán dữ liệu, mở file hoặc chọn Samples."))}</div>`;
      return;
    }

    const slice = shown.slice(0, limit);
    const kpis = [
      kpiCard("all", T("Tổng nhóm"), num(sum.total), FinTabs.label(st.tab), ""),
      kpiCard("ok", T("Đủ"), num(sum.ok), "", "st-ok"),
      kpiCard("missing", T("Chưa đủ"), num(sum.missing), T("chưa thấy trong dữ liệu đã nạp"), sum.missing ? "st-warn" : ""),
      kpiCard("mismatch", T("Lệch giá trị"), num(sum.mismatch), "", sum.mismatch ? "st-mismatch" : ""),
      kpiCard("error", T("Lỗi / NAK"), num(sum.error), "", sum.error ? "st-bad" : ""),
    ];

    const listHtml = slice.length
      ? slice.map(g => FinReconcileCard.render(g, msgs, st.chks, selectedKey)).join("")
      : `<div class="empty">${esc(T("Không có nhóm nào khớp bộ lọc."))}</div>`;
    const moreHtml = shown.length > slice.length
      ? `<div class="more"><button type="button" id="rcMore">${esc(T("Hiện thêm ({left} nhóm còn lại)", { left: num(shown.length - slice.length) }))}</button></div>`
      : "";

    const prevScroll = el.scrollTop;
    el.innerHTML = `<div class="st-root rc-root">`
      + `<div class="st-kpis">${kpis.join("")}</div>`
      + ccpHtml
      + `<p class="st-hint muted">${esc(T("Điện còn thiếu có thể nằm ở file hoặc thư mục khác chưa nạp — chỉ ghi nhận “chưa thấy trong dữ liệu đã nạp”, không phải lỗi. Bấm vào một điện để mở ở chế độ Đọc."))} ${esc(T("Bấm vào thẻ nhóm để chọn riêng cho sơ đồ luồng."))}</p>`
      + `<div class="rc-list">${listHtml}</div>${moreHtml}`
      + `</div>`;
    el.scrollTop = prevScroll;
  }

  function handleActivate(target, ev) {
    const jmp = target.closest("button.ccp-num-btn[data-jump]");
    if (jmp) { jumpToMessage(Number(jmp.dataset.jump)); return; }
    if (target.closest("#ccpClearCsv") && typeof FinAttach !== "undefined") {
      FinAttach.clear("ccp");
      FinApp.note(T("Đã xoá toàn bộ CSV trong RAM."));
      render();
      return;
    }
    const rmCsv = target.closest("button.ccp-rm[data-rm-csv]");
    if (rmCsv && typeof FinAttach !== "undefined") {
      if (ev) ev.preventDefault();
      FinAttach.remove("ccp", rmCsv.dataset.rmCsv);
      render();
      return;
    }
    const df = target.closest("button.rc-diff-btn[data-diff]");
    if (df && typeof FinDiffMode !== "undefined") {
      const [ia, ib] = df.dataset.diff.split(",").map(Number);
      const msgs = FinApp.state().result ? FinApp.state().result.messages : [];
      if (msgs[ia] && msgs[ib]) {
        FinDiffMode.openPair(msgs[ia].raw, msgs[ib].raw, { ignoreTech: true });
        FinApp.note(T("Đang so sánh điện #{a} và #{b}.", { a: ia + 1, b: ib + 1 }));
      }
      return;
    }
    const step = target.closest("button.rc-step[data-i]");
    if (step) { jumpToMessage(Number(step.dataset.i)); return; }
    const kpi = target.closest(".st-kpi[data-f]");
    if (kpi) { statusFilter = kpi.dataset.f; limit = PAGE; render(); return; }
    if (target.closest("#rcMore")) { limit += PAGE; render(); return; }
    const pick = target.closest("button.rc-pick[data-pick]");
    const card = !pick && !target.closest("button, a") ? target.closest(".rc-card[data-k]") : null;
    const k = pick ? pick.dataset.pick : card ? card.dataset.k : "";
    if (k) { selectedKey = selectedKey === k ? "" : k; render(); }
  }

  function mount(ctx) {
    if (!el) {
      el = ctx.el; tools = ctx.tools;
      el.setAttribute("data-i18n-skip", "");
      tools.setAttribute("data-i18n-skip", "");
      el.addEventListener("click", e => handleActivate(e.target, e));
      el.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          const hit = e.target.closest(".st-kpi[data-f]");
          if (hit) { e.preventDefault(); handleActivate(hit); }
        }
      });
      I18n.onChange(() => { if (mounted) render(); });
      const maskEl = $("maskShare");
      if (maskEl) maskEl.addEventListener("change", () => { if (mounted) render(); });
    }
    mounted = true;
    if (ctx && ctx.tab && ctx.tab !== lastTab) { lastTab = ctx.tab; statusFilter = "all"; q = ""; selectedKey = ""; }
    limit = PAGE;
    render();
  }

  const unmount = () => { mounted = false; };

  function refresh() {
    const old = $("rcSearch"), at = old && document.activeElement === old ? old.selectionStart : -1;
    render();
    const nx = $("rcSearch");
    if (at >= 0 && nx) { nx.focus(); nx.setSelectionRange(at, at); }
  }

  FinApp.registerMode("reconcile", { label: "🔁 Đối soát", mount, unmount, refresh });
  return { render };
})();
