// Card HTML renderer for Reconcile mode (split from reconcile-mode-entry.js to keep files under ~200 lines).
const FinReconcileCard = (() => {
  const esc = s => Dom.esc(s);
  const langIdx = () => (I18n.lang === "en" ? 1 : 0);

  const typeLabel = id => {
    const t = id ? FinCatalog.type(id) : null;
    if (!t) return id || "?";
    const mt = (t.dir === "out" ? "I" : "O") + t.mt + (t.sub ? "." + t.sub : "");
    return `${mt} — ${t.name[langIdx()]}`;
  };

  const statusText = s => (s === "ok" ? T("Đủ") : s === "missing" ? T("Chưa đủ") : s === "mismatch" ? T("Lệch giá trị") : T("Lỗi"));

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
    if (x.kind === "value-mismatch") {
      return T(x.msg, x.params);
    }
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

  function diffPairOf(g) {
    const nonAck = g.steps.filter(s => s.role !== "ack" && s.role !== "nak");
    if (nonAck.length < 2) return null;
    return [nonAck[0].index, nonAck[1].index];
  }

  function render(g, msgs, chks, selectedKey) {
    const badgeCls = g.status === "ok" ? "rc-ok" : g.status === "missing" ? "rc-missing" : g.status === "mismatch" ? "rc-mismatch" : "rc-error";
    const badgeIcon = g.status === "ok" ? "✔" : g.status === "missing" ? "◔" : g.status === "mismatch" ? "≠" : "✖";
    const stepsHtml = g.steps.map(s => {
      const cls = ["rc-step", s.role === "nak" || s.errors ? "rc-s-err" : s.role === "ack" ? "rc-s-ack" : s.role === "echo" ? "rc-s-echo" : ""].filter(Boolean).join(" ");
      return `<button type="button" class="${cls}" data-i="${s.index}" title="${esc(stepTitle(s))}">${esc(stepLabel(s))}</button>`;
    }).join(`<span class="rc-arr" aria-hidden="true">→</span>`);

    const notes = [];
    for (const x of g.issues) {
      const cls = x.kind === "value-mismatch" ? "rc-miss" : "rc-err";
      const icon = x.kind === "value-mismatch" ? "≠" : "✖";
      notes.push(`<li class="${cls}">${icon} ${esc(issueText(x, false))}</li>`);
    }
    for (const m of g.missing) notes.push(`<li class="rc-miss">◔ ${esc(missingText(m, msgs, chks))}</li>`);
    const notesHtml = notes.length
      ? `<ul class="rc-notes">${notes.join("")}</ul>`
      : `<div class="rc-clean muted">${esc(T("Đầy đủ các bước đã biết trong dữ liệu đã nạp."))}</div>`;

    const isSel = g.key === selectedKey;
    const ackTxt = FinFlow.formatDuration(g.ackLatencySec);
    const spanTxt = FinFlow.formatDuration(g.spanSec);
    const latHtml = (ackTxt ? `<span class="rc-lat rc-lat-ack${g.ackLatencySec > 60 ? " lv-warn" : " muted"}" title="${esc(T("Thời gian Gửi → ACK/NAK"))}">⏱ ACK ${esc(ackTxt)}</span>` : "")
      + (spanTxt ? `<span class="rc-lat rc-lat-span muted" title="${esc(T("Khoảng thời gian giữa bước đầu và bước cuối"))}">↔ ${esc(spanTxt)}</span>` : "");
    const rejtTag = g.rejected ? `<span class="rc-rejt-tag">${esc(T("Bị từ chối"))}</span>` : "";
    const pair = diffPairOf(g);
    const diffBtn = pair ? `<button type="button" class="rc-diff-btn" data-diff="${pair[0]},${pair[1]}" title="${esc(T("So sánh 2 điện đầu tiên trong nhóm này"))}">⇄ ${esc(T("So sánh"))}</button>` : "";
    return `<article class="rc-card ${badgeCls}${isSel ? " rc-sel" : ""}" data-k="${esc(g.key)}"><div class="rc-head">`
      + `<button type="button" class="rc-pick" data-pick="${esc(g.key)}" aria-pressed="${isSel}" title="${esc(T("Chọn nhóm này cho sơ đồ luồng"))}">${isSel ? "●" : "○"}</button>`
      + `<span class="rc-badge ${badgeCls}">${badgeIcon} ${esc(statusText(g.status))}</span>${rejtTag}<code class="rc-key">${esc(g.key)}</code>`
      + `<span class="rc-name">${esc(g.label[langIdx()])}</span>${latHtml}${diffBtn}<span class="rc-cnt muted">${esc(T("{n} điện", { n: I18n.num(g.steps.length) }))}</span>`
      + `</div><div class="rc-steps">${stepsHtml}</div>${notesHtml}</article>`;
  }

  return { render, statusText, missingText, issueText, stepLabel };
})();
