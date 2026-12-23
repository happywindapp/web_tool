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

  const diffPairOf = g => {
    const nonAck = g.steps.filter(s => s.role !== "ack" && s.role !== "nak");
    if (nonAck.length < 2) return null;
    return [nonAck[0].index, nonAck[1].index];
  };

  const langIdx = () => (I18n.lang === "en" ? 1 : 0);
  const typeLabel = id => {
    const t = id ? FinCatalog.type(id) : null;
    if (!t) return id || "?";
    const mt = (t.dir === "out" ? "I" : "O") + t.mt + (t.sub ? "." + t.sub : "");
    return `${mt} — ${t.name[langIdx()]}`;
  };

  const statusText = s => (s === "ok" ? T("Đủ") : s === "missing" ? T("Chưa đủ") : T("Lỗi"));

  function missingText(m, msgs, chks) {
    if (m.kind === "ack") {
      const msg = msgs[m.forIndex], idr = chks[m.forIndex] && chks[m.forIndex].identity;
      const mt = idr && idr.head ? idr.head + (idr.sub ? "." + idr.sub : "") : (msg && msg.b2 ? msg.b2.io + msg.b2.mt : "?");
      return T("Chưa thấy ACK/NAK cho #{n} ({mt}) trong dữ liệu đã nạp", { n: m.forIndex + 1, mt });
    }
    if (m.kind === "echo") return T("ACK #{n} không có bản sao điện gốc (echo)", { n: m.forIndex + 1 });
    return T("Chưa thấy {step} trong dữ liệu đã nạp", { step: typeLabel(m.typeId) });
  }

  // masked ⇒ drop the free-text 405 reason (gateway text may quote values), like the Mermaid export does.
  function issueText(x, masked) {
    if (x.kind === "nak") {
      const mean = x.meaning ? x.meaning[langIdx()] : "";
      const detail = [mean, masked ? "" : x.reason].filter(Boolean).join(" — ");
      if (x.code && detail) return T("NAK #{n} [{code}]: {detail}", { n: x.index + 1, code: x.code, detail });
      if (x.code) return T("NAK #{n} [{code}]", { n: x.index + 1, code: x.code });
      return detail ? T("NAK #{n}: {detail}", { n: x.index + 1, detail }) : T("NAK #{n}", { n: x.index + 1 });
    }
    return T("Điện #{n} có {c} lỗi", { n: x.index + 1, c: I18n.num(x.count) });
  }

  function stepLabel(s) {
    if (s.role === "nak") return s.nakCode ? `#${s.index + 1} NAK [${s.nakCode}]` : `#${s.index + 1} NAK`;
    if (s.role === "ack") return `#${s.index + 1} ACK`;
    if (s.role === "echo") return `#${s.index + 1} ${s.mt} (${T("bản sao")})`;
    return `#${s.index + 1} ${s.mt}`;
  }

  function stepTitle(s) {
    const t = s.typeId ? FinCatalog.type(s.typeId) : null;
    const base = t ? t.name[langIdx()] : (s.role === "nak" ? "NAK" : s.role === "ack" ? "ACK" : T("Không rõ loại"));
    return T("Bấm để xem điện #{n}: {name}", { n: s.index + 1, name: base });
  }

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
    const head = ["#", T("Khoá nhóm"), T("Trạng thái"), T("Số điện"), T("Thời gian phản hồi"), T("Các điện trong luồng"), T("Chưa thấy trong dữ liệu đã nạp"), T("Lỗi / NAK")];
    const body = list.map((g, idx) => [
      idx + 1, FinLink.scrub(g.key), statusText(g.status), g.steps.length,
      FinFlow.formatDuration(g.ackLatencySec !== null ? g.ackLatencySec : g.spanSec),
      FinLink.scrub(g.steps.map(stepLabel).join(" -> ")),
      FinLink.scrub(g.missing.map(m => missingText(m, srcMsgs, srcChks)).join("; ")),
      FinLink.scrub(g.issues.map(x => issueText(x, isMasked)).join("; ")),
    ]);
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

  function renderCard(g, msgs, chks) {
    const badgeCls = g.status === "ok" ? "rc-ok" : g.status === "missing" ? "rc-missing" : "rc-error";
    const badgeIcon = g.status === "ok" ? "✔" : g.status === "missing" ? "◔" : "✖";
    const stepsHtml = g.steps.map(s => {
      const cls = ["rc-step", s.role === "nak" || s.errors ? "rc-s-err" : s.role === "ack" ? "rc-s-ack" : s.role === "echo" ? "rc-s-echo" : ""].filter(Boolean).join(" ");
      return `<button type="button" class="${cls}" data-i="${s.index}" title="${esc(stepTitle(s))}">${esc(stepLabel(s))}</button>`;
    }).join(`<span class="rc-arr" aria-hidden="true">→</span>`);

    const notes = [];
    for (const x of g.issues) notes.push(`<li class="rc-err">✖ ${esc(issueText(x, false))}</li>`);
    for (const m of g.missing) notes.push(`<li class="rc-miss">◔ ${esc(missingText(m, msgs, chks))}</li>`);
    const notesHtml = notes.length
      ? `<ul class="rc-notes">${notes.join("")}</ul>`
      : `<div class="rc-clean muted">${esc(T("Đầy đủ các bước đã biết trong dữ liệu đã nạp."))}</div>`;

    const isSel = g.key === selectedKey;
    const latSec = g.ackLatencySec !== null ? g.ackLatencySec : g.spanSec;
    const latTxt = FinFlow.formatDuration(latSec);
    const latHtml = latTxt ? `<span class="rc-lat${latSec > 60 ? " lv-warn" : " muted"}" title="${esc(g.ackLatencySec !== null ? T("Thời gian Gửi → ACK/NAK") : T("Khoảng thời gian giữa bước đầu và bước cuối"))}">⏱ ${esc(latTxt)}</span>` : "";
    const pair = diffPairOf(g);
    const diffBtn = pair ? `<button type="button" class="rc-diff-btn" data-diff="${pair[0]},${pair[1]}" title="${esc(T("So sánh 2 điện đầu tiên trong nhóm này"))}">⇄ ${esc(T("So sánh"))}</button>` : "";
    return `<article class="rc-card ${badgeCls}${isSel ? " rc-sel" : ""}" data-k="${esc(g.key)}"><div class="rc-head">`
      + `<button type="button" class="rc-pick" data-pick="${esc(g.key)}" aria-pressed="${isSel}" title="${esc(T("Chọn nhóm này cho sơ đồ luồng"))}">${isSel ? "●" : "○"}</button>`
      + `<span class="rc-badge ${badgeCls}">${badgeIcon} ${esc(statusText(g.status))}</span><code class="rc-key">${esc(g.key)}</code>`
      + `<span class="rc-name">${esc(g.label[langIdx()])}</span>${latHtml}${diffBtn}<span class="rc-cnt muted">${esc(T("{n} điện", { n: I18n.num(g.steps.length) }))}</span>`
      + `</div><div class="rc-steps">${stepsHtml}</div>${notesHtml}</article>`;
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

    if (!msgs.length) {
      el.innerHTML = `<div class="empty">${esc(T("Chưa có điện nào ở chế độ Đọc — chuyển về Đọc để dán dữ liệu, mở file hoặc chọn Samples."))}</div>`;
      return;
    }

    const slice = shown.slice(0, limit);
    const kpis = [
      kpiCard("all", T("Tổng nhóm"), num(sum.total), FinTabs.label(st.tab), ""),
      kpiCard("ok", T("Đủ"), num(sum.ok), "", "st-ok"),
      kpiCard("missing", T("Chưa đủ"), num(sum.missing), T("chưa thấy trong dữ liệu đã nạp"), sum.missing ? "st-warn" : ""),
      kpiCard("error", T("Lỗi / NAK"), num(sum.error), "", sum.error ? "st-bad" : ""),
    ];

    const listHtml = slice.length
      ? slice.map(g => renderCard(g, msgs, st.chks)).join("")
      : `<div class="empty">${esc(T("Không có nhóm nào khớp bộ lọc."))}</div>`;
    const moreHtml = shown.length > slice.length
      ? `<div class="more"><button type="button" id="rcMore">${esc(T("Hiện thêm ({left} nhóm còn lại)", { left: num(shown.length - slice.length) }))}</button></div>`
      : "";

    el.innerHTML = `<div class="st-root rc-root">`
      + `<div class="st-kpis">${kpis.join("")}</div>`
      + `<p class="st-hint muted">${esc(T("Điện còn thiếu có thể nằm ở file hoặc thư mục khác chưa nạp — chỉ ghi nhận “chưa thấy trong dữ liệu đã nạp”, không phải lỗi. Bấm vào một điện để mở ở chế độ Đọc."))} ${esc(T("Bấm vào thẻ nhóm để chọn riêng cho sơ đồ luồng."))}</p>`
      + `<div class="rc-list">${listHtml}</div>${moreHtml}`
      + `</div>`;
  }

  function handleActivate(target) {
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
      el.addEventListener("click", e => handleActivate(e.target));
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

  FinApp.registerMode("reconcile", { label: "🔁 Đối soát", mount, unmount });
  return { render };
})();
