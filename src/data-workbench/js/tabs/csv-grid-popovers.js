// CSV Grid UI popovers: extended column filter editor (contains/eq/neq/range/empty/notempty/regex), custom filter chips, and column statistics popover (Σ).
const CsvPopovers = (() => {
  let pop = null;
  const esc = Dom.esc;
  const close = () => { if (pop) pop.hidden = true; };

  function show(x, y, html, bind) {
    if (!pop) {
      pop = Object.assign(document.body.appendChild(document.createElement("div")), { className: "pop", hidden: true });
      document.addEventListener("mousedown", e => { if (!pop.hidden && !pop.contains(e.target)) close(); });
    }
    pop.innerHTML = html;
    pop.hidden = false;
    pop.style.left = Math.max(4, Math.min(x, innerWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = Math.max(4, Math.min(y, innerHeight - pop.offsetHeight - 8)) + "px";
    bind(pop);
  }

  function filterEditor(x, y, colLabel, onApply) {
    const opts = [
      ["has", T("chứa")], ["eq", T("bằng")], ["neq", T("khác")],
      ["range", T("khoảng (Từ…Đến)")], ["empty", T("rỗng")], ["notempty", T("không rỗng")], ["regex", "Regex"],
    ].map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("");
    const pVal = esc(T("Giá trị…")), pTo = esc(T("Đến…"));
    show(x, y, `<b>${esc(T("Lọc cột {col}", { col: colLabel }))}</b>`
      + `<div class="row"><select data-f="op">${opts}</select></div>`
      + `<div class="row" data-box="v1"><input type="text" data-f="v" placeholder="${pVal}"></div>`
      + `<div class="row" data-box="v2" hidden><input type="text" data-f="v2" placeholder="${pTo}"></div>`
      + `<div class="row"><button class="main" data-a="ok">${esc(T("Áp dụng"))}</button><button data-a="x">${esc(T("Đóng"))}</button></div>`, p => {
      const opEl = p.querySelector('[data-f="op"]'), v1 = p.querySelector('[data-f="v"]'), v2 = p.querySelector('[data-f="v2"]');
      const sync = () => {
        const op = opEl.value, noVal = op === "empty" || op === "notempty";
        p.querySelector('[data-box="v1"]').hidden = noVal;
        p.querySelector('[data-box="v2"]').hidden = op !== "range";
        v1.placeholder = op === "range" ? T("Từ…") : op === "regex" ? "vd: ^ORD\\d+" : T("Giá trị…");
      };
      opEl.onchange = sync; sync(); v1.focus();
      const ok = () => {
        const op = opEl.value, v = v1.value.trim(), b = v2.value.trim();
        close();
        if (op === "empty" || op === "notempty") return onApply({ op, v: "", v2: "" });
        if (op === "range" ? v || b : v) onApply({ op, v, v2: b });
      };
      p.querySelector('[data-a="ok"]').onclick = ok;
      p.querySelector('[data-a="x"]').onclick = close;
      p.onkeydown = e => { if (e.key === "Enter") ok(); if (e.key === "Escape") close(); };
    });
  }

  // read(style) → CsvExtras.colStats; "" = the style guessed from the column.
  function stats(x, y, colLabel, read, want = "") {
    const s = read(want);
    const opt = (v, label) => `<option value="${v}"${s.style === v ? " selected" : ""}>${esc(T(label))}</option>`;
    const numRows = s.numCount
      ? `<div>${esc(T("Số lượng ô số"))}: <b>${I18n.num(s.numCount)}</b></div>`
        + `<div>${esc(T("Tổng"))}: <b>${I18n.num(s.sum)}</b> · ${esc(T("Trung bình"))}: <b>${I18n.num(s.avg)}</b></div>`
        + `<div>Min: <b>${I18n.num(s.min)}</b> · Max: <b>${I18n.num(s.max)}</b></div>`
      : `<div class="muted">${esc(T("Không có ô số nào trong cột này."))}</div>`;
    show(x, y, `<b>${esc(T("Thống kê cột {col}", { col: colLabel }))}</b>`
      + `<div class="stat-box">`
      + `<div>${esc(T("Tổng hàng"))}: <b>${I18n.num(s.total)}</b> · ${esc(T("Có dữ liệu"))}: <b>${I18n.num(s.nonEmpty)}</b> · ${esc(T("Rỗng"))}: <b>${I18n.num(s.empty)}</b></div>`
      + `<div>${esc(T("Giá trị duy nhất"))}: <b>${I18n.num(s.unique)}</b></div>`
      + numRows + `<div>${esc(T("Cách đọc số"))}: <select data-a="style">${opt("en", "Số: 1,234.5 (EN)")}${opt("vn", "Số: 1.234,5 (VN)")}</select></div>`
      + (s.ambiguous ? `<div class="warn">${esc(T("Cột có số đọc được theo cả 2 kiểu (vd 27.500) — kiểm tra lại cách đọc."))}</div>` : "") + `</div><div class="row"><button data-a="x">${esc(T("Đóng"))}</button></div>`,
      p => {
        p.querySelector('[data-a="x"]').onclick = close;
        p.querySelector('[data-a="style"]').onchange = e => stats(x, y, colLabel, read, e.target.value);
      });
  }

  function chips(el, filters, labelOf, onRemove) {
    const remove = esc(T("Bỏ bộ lọc này"));
    const fmt = f => f.op === "empty" ? T("rỗng") : f.op === "notempty" ? T("không rỗng") : f.op === "range" ? `${f.v || "…"} – ${f.v2 || "…"}` : f.v;
    el.innerHTML = filters.map((f, k) => `<span class="chip" data-k="${k}">${esc(labelOf(f.col))} ${CsvExtras.OPS[f.op] || f.op} ${esc(fmt(f))}`
      + `<button title="${remove}">✕</button></span>`).join("");
    el.hidden = !filters.length;
    el.onclick = e => { const b = e.target.closest(".chip button"); if (b) onRemove(+b.parentElement.dataset.k); };
  }

  return { filterEditor, stats, chips, close };
})();
