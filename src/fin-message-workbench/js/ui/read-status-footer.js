// Read-mode status bar and input message count: errors in red, warnings in bold amber, built with DOM/textContent.
const FinStatus = (() => {
  function render(a, vis) {
    const msgs = a.msgs, all = a.result.issues.concat(a.chks.flatMap(c => c.issues)), n = msgs.length, num = I18n.num;
    const file = a.result.issues.slice(0, 3).map(x => ` · ${x.line}:${x.col} ${T(x.msg, x.params)}`).join("");
    const shown = vis.length < n ? " · " + T("đang hiện {k}", { k: num(vis.length) }) : "";
    $("inInfo").textContent = n ? T("{n} điện", { n: num(n) }) : "";
    const e = FinRows.count(all, "error"), w = FinRows.count(all, "warn");
    const span = (text, cls) => Object.assign(document.createElement("span"), { textContent: text, className: cls });
    $("status").replaceChildren(T("{n} điện", { n: num(n) }) + " · ", span(T("{e} lỗi", { e: num(e) }), e ? "st-bad" : ""), " · ",
      span(T("{w} cảnh báo", { w: num(w) }), w ? "st-warn" : ""), " · " + T("{u} không rõ loại", { u: num(a.rows.filter(r => r.unknown).length) }) + shown + file);
  }

  return { render };
})();
