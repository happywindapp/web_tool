// Read-mode auxiliary bars: Order Lifecycle summary card + Mermaid Diagram Editor handoff, Buy/Sell Totals bar, and JSON-wrapped log unwrap banner.
const FixPanels = (() => {
  const esc = s => Dom.esc(s);
  let diagSeq = 0;

  function renderLifecycle(el, msgs, members, ctx, rows) {
    if (!el) return;
    const indices = members ? [...members] : [];
    const key = ChainPick.save(), family = typeof key === "string";
    const root = family ? Number(key.slice(2)) : key;
    const kids = family ? rows.filter(r => r.root !== root && members.has(r.root)) : [];
    const lc = rows && (rows.find(r => r.root === root) || (kids.length && {
      id: key.slice(4), status: "missing", rejects: [], orderQty: null, avgPx: null, spanMs: null,
    }));
    if (!lc) { el.hidden = true; el.innerHTML = ""; return; }
    const num = I18n.num;
    const qtyText = lc.orderQty !== null
      ? `${lc.cumQty !== null ? num(lc.cumQty) + " / " : ""}${num(lc.orderQty)}${lc.leavesQty !== null ? ` (${T("còn {n}", { n: num(lc.leavesQty) })})` : ""}`
      : "—";
    const pxText = lc.avgPx !== null ? num(lc.avgPx) : "—";
    const spanText = lc.spanMs !== null ? FixTime.delta(lc.spanMs) : "";
    const rejText = lc.rejects.length ? `<span class="lv-error">✖ ${esc(T("Từ chối ({n}): {msg}", { n: lc.rejects.length, msg: lc.rejects.at(-1).reason || lc.rejects.at(-1).code }))}</span>` : "";
    const wait = lc.waitPeer ? T("Sàn đã nhận, chờ đối ứng xác nhận") : lc.pending ? T("Chưa thấy phản hồi (ER/ACK) cho yêu cầu cuối") : "";
    const pendText = wait ? `<span class="lv-warn">⏳ ${esc(wait)}</span>` : "";

    el.hidden = false;
    el.innerHTML =
      `<div class="lc-row">` +
        `<b>${esc([lc.id, lc.symbol, FixOrderExport.cell(lc, "side")].filter(Boolean).join(" · ") || T("Tóm tắt chuỗi lệnh"))}</b>` +
        `<span class="lc-pill" title="${esc(lc.lastStatus || "")}">${esc(FixOrderExport.label(lc.status))}</span>` +
        (lc.request ? `<span>${esc(FixOrderExport.cell(lc, "request"))}</span>` : "") +
        (kids.length ? `<b>${esc(T("{n} lệnh con, tổng khớp {qty}", { n: kids.length, qty: num(kids.reduce((s, k) => s + k.cumQty, 0)) }))}</b>` : "") +
        `<span>${esc(T("SL"))}: <b>${esc(qtyText)}</b></span>` +
        `<span>${esc(T("Giá khớp bình quân"))}: <b>${esc(pxText)}</b></span>` +
        (lc.amends ? `<span>${esc(T("Sửa: {n}", { n: lc.amends }))}</span>` : "") +
        (spanText ? `<span class="muted">⏱ ${esc(spanText)}</span>` : "") +
        rejText + pendText +
        `<span class="lc-acts"><a class="btn is-disabled" id="lcDiagOpen" target="_blank" rel="noopener" aria-disabled="true" title="${esc(T("Mở sơ đồ luồng Mermaid ở Diagram Editor"))}">🗺 ${esc(T("Sơ đồ luồng"))}</a>` +
        `<button type="button" id="lcDiagCopy" title="${esc(T("Chép mã Mermaid sequenceDiagram"))}">${esc(T("Chép Mermaid"))}</button></span>` +
      `</div>`;

    const res = FixMermaid.render(msgs, indices, { dict: ctx.dict, deltas: ctx.deltas, order: lc });
    const a = el.querySelector("#lcDiagOpen"), cp = el.querySelector("#lcDiagCopy");
    cp.onclick = async () => {
      const ok = await Dom.copy(res.code);
      LinkIO.note(ok ? T("✔ Đã chép mã Mermaid ({n} bước).", { n: res.stepCount }) : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad");
    };
    const token = ++diagSeq;
    if (res.tooMany) {
      a.title = T("Quá {n} message — hãy bấm “Chép Mermaid”.", { n: FixMermaid.MAX_STEPS });
      return;
    }
    FixMermaid.href(res.code).then(url => {
      if (token !== diagSeq || !a.isConnected || !url) return;
      a.href = url; a.classList.remove("is-disabled"); a.removeAttribute("aria-disabled");
    }).catch(() => {});
  }

  function renderTotals(el, msgs, vis, sess, dict, onOpenStats) {
    if (!el) return;
    if (!vis.length && !sess?.events.length) { el.hidden = true; el.innerHTML = ""; return; }
    const t = FixSession.totals(msgs, vis, dict, sess?.repeats), num = I18n.num;
    const modeLbl = t.mode === "fills" ? T("Khớp lệnh") : T("Đặt lệnh");
    const sessCount = sess ? sess.events.length : 0;
    const parts = [];
    if (sess?.copies) parts.push(esc(T("Bỏ qua {n} message lặp lại", { n: num(sess.copies) })));
    if (t.count) {
      parts.push(`<span class="muted">${esc(modeLbl)} (${num(t.count)}):</span>`);
      if (t.buyQty) parts.push(`<span class="tot-buy">${esc(T("Mua"))} <b>${num(t.buyQty)}</b>${t.buyVal ? ` · ${num(Math.round(t.buyVal))}` : ""}</span>`);
      if (t.sellQty) parts.push(`<span class="tot-sell">${esc(T("Bán"))} <b>${num(t.sellQty)}</b>${t.sellVal ? ` · ${num(Math.round(t.sellVal))}` : ""}</span>`);
    }
    if (sessCount) parts.push(`<button type="button" class="tot-sess" id="totSessBtn">🩺 ${esc(T("{n} cảnh báo phiên", { n: num(sessCount) }))}</button>`);
    if (!parts.length) { el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false;
    el.innerHTML = parts.join(`<span class="tot-sep">·</span>`);
    const btn = el.querySelector("#totSessBtn");
    if (btn && onOpenStats) btn.onclick = onOpenStats;
  }

  function renderJsonBanner(banner, text, onUnwrap) {
    const old = banner.querySelector(".json-log-note");
    if (old) old.remove();
    if (!FixLog.hasJsonWrapped(text)) return;
    const div = document.createElement("div");
    div.className = "json-log-note";
    div.innerHTML = `<span>${esc(T("Phát hiện log FIX bọc trong JSON / chuỗi escape (\\u0001) — rút gọn để đọc sạch hơn?"))}</span>` +
      `<button type="button" class="main">${esc(T("Rút gọn log JSON"))}</button>`;
    div.querySelector("button").onclick = onUnwrap;
    banner.appendChild(div);
  }

  return { renderLifecycle, renderTotals, renderJsonBanner };
})();
