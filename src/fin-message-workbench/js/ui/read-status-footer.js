// Read-mode status bar, input message count, and filtered quantity/cash totals strip: built with DOM/textContent.
const FinStatus = (() => {
  function renderTotals(a, vis) {
    const el = $("listTotals");
    if (!el || typeof FinTotals === "undefined") return;
    const t = FinTotals.compute(a.msgs, vis);
    if (!t.qty.length && !t.cash.length) { el.hidden = true; el.textContent = ""; return; }
    const num = I18n.num, parts = [];
    if (t.qty.length) parts.push(T("SL") + ": " + t.qty.map(q => `${num(q.total)} ${q.unit}`).join(" · "));
    for (const c of t.cash) {
      const detail = [];
      if (c.buy) detail.push(`${T("Mua")} ${num(c.buy)}`);
      if (c.sell) detail.push(`${T("Bán")} ${num(c.sell)}`);
      if (c.credit) detail.push(`${T("Ghi có")} ${num(c.credit)}`);
      if (c.debit) detail.push(`${T("Ghi nợ")} ${num(c.debit)}`);
      parts.push(`${T("Tiền")}: ${num(c.total)} ${c.ccy}` + (detail.length ? ` (${detail.join(" · ")})` : ""));
    }
    const skip = t.skippedEcho ? ` · ${T("bỏ qua {n} bản sao echo", { n: num(t.skippedEcho) })}` : "";
    el.textContent = `${T("Tổng ({n} điện)", { n: num(t.counted) })} — ${parts.join(" | ")}${skip}`;
    el.title = el.textContent;
    el.hidden = false;
  }

  function render(a, vis) {
    const msgs = a.msgs, all = a.result.issues.concat(a.chks.flatMap(c => c.issues)), n = msgs.length, num = I18n.num;
    const file = a.result.issues.slice(0, 3).map(x => ` · ${x.line}:${x.col} ${T(x.msg, x.params)}`).join("");
    const shown = vis.length < n ? " · " + T("đang hiện {k}", { k: num(vis.length) }) : "";
    $("inInfo").textContent = n ? T("{n} điện", { n: num(n) }) : "";
    const e = FinRows.count(all, "error"), w = FinRows.count(all, "warn");
    const span = (text, cls) => Object.assign(document.createElement("span"), { textContent: text, className: cls });
    $("status").replaceChildren(T("{n} điện", { n: num(n) }) + " · ", span(T("{e} lỗi", { e: num(e) }), e ? "st-bad" : ""), " · ",
      span(T("{w} cảnh báo", { w: num(w) }), w ? "st-warn" : ""), " · " + T("{u} không rõ loại", { u: num(a.rows.filter(r => r.unknown).length) }) + shown + file);
    renderTotals(a, vis);
  }

  return { render };
})();
