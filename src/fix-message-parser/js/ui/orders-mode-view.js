const FixOrdersView = (() => {
  const PAGE = 500;
  const { keys, label, columns, cell, serialize } = FixOrderExport;
  const esc = Dom.esc;
  let source, el, app, rows, cols, filtered, lang, tz, page, selected, sort, direction, status;

  function init(container, deps) {
    el = container;
    app = deps;
    el.addEventListener("click", click);
    el.addEventListener("keydown", keydown);
  }

  function render() {
    const next = app.orders();
    if (next === rows && lang === I18n.lang && tz === app.tz()) return;
    const reset = source !== app.msgs()[0];
    source = app.msgs()[0];
    if (next !== rows) page = selected = 0;
    const query = reset ? "" : $("orderSearch")?.value || "";
    const attention = !reset && $("orderAttention")?.checked;
    if (reset) { sort = status = ""; direction = 1; }
    rows = next;
    lang = I18n.lang;
    tz = app.tz();
    cancelAnimationFrame(frame);
    if (!rows.length) {
      el.innerHTML = `<div class="mode-bar">${esc(T("Log không có message lệnh. Xem Thống kê để kiểm tra phiên."))} <button id="orderStats">${esc(T("📊 Thống kê"))}</button></div>`;
      return;
    }
    cols = keys(rows);
    const copies = app.session().copies;
    el.innerHTML = `<div class="mode-bar">
      <input type="search" id="orderSearch" placeholder="${esc(T("Mã lệnh, Symbol, tài khoản, số hiệu lệnh sàn"))}">
      <label><input type="checkbox" id="orderAttention"> ${esc(T("Chỉ lệnh cần chú ý"))}</label>
      <button id="orderCsv">↓ CSV</button><button id="orderMd">${esc(T("Chép Markdown"))}</button>
      ${copies ? esc(T("Bỏ qua {n} message lặp lại", { n: I18n.num(copies) })) : ""}
    </div><div id="orderFilters"></div>
    <div id="orderBox" tabindex="0"><table><thead></thead><tbody></tbody></table></div>
    <div id="orderPager"><button id="orderPrev">◀</button><span aria-live="polite"></span><button id="orderNext">▶</button></div>`;
    $("orderSearch").value = query;
    $("orderAttention").checked = attention;
    $("orderSearch").oninput = $("orderAttention").onchange = () => filter(true);
    filter(false);
  }

  function filter(reset) {
    const q = $("orderSearch").value.trim().toLowerCase(), attention = $("orderAttention").checked;
    const counts = new Map();
    const base = rows.filter(r => {
      if (attention && !r.warnings && !r.request && !["pending", "peer", "confirm", "rejected"].includes(r.status)) return false;
      return !q || [r.id, r.symbol, r.account, r.venueId].some(v => v.toLowerCase().includes(q));
    });
    counts.set("", base.length);
    for (const r of rows) counts.set(r.status, 0);
    for (const r of base) counts.set(r.status, counts.get(r.status) + 1);
    $("orderFilters").innerHTML = [...counts].map(([key, n]) =>
      `<button data-status="${key}" aria-pressed="${status === key}">${esc(key ? label(key) : T("Tất cả"))} · ${I18n.num(n)}</button>`).join("");
    filtered = status ? base.filter(r => r.status === status) : base;
    if (sort) {
      const collator = new Intl.Collator(lang, { numeric: true });
      const val = r => sort === "time" ? r.time : cell(r, sort, tz);
      filtered.sort((a, b) => {
        const x = val(a), y = val(b);
        return direction * (typeof x === "number" && typeof y === "number" ? x - y : collator.compare(x, y));
      });
    }
    if (reset) page = selected = 0;
    draw();
  }

  let frame;
  function draw() {
    cancelAnimationFrame(frame);
    const box = $("orderBox"), start = page * PAGE, end = Math.min(start + PAGE, filtered.length);
    box.querySelector("thead").innerHTML = "<tr>" + cols.map(k =>
      `<th><button data-sort="${k}">${esc(T(columns[k]))}${sort === k ? direction > 0 ? " ↑" : " ↓" : ""}</button></th>`).join("") + "</tr>";
    const body = box.querySelector("tbody");
    body.replaceChildren();
    let next = start;
    function append() {
      const stop = Math.min(end, Math.max(next + 40, selected + 1));
      const html = filtered.slice(next, stop).map((r, i) =>
        `<tr data-row="${next + i}" aria-selected="${next + i === selected}">` + cols.map(k => {
          const v = cell(r, k, tz);
          return `<td class="${typeof v === "number" ? "amount" : k}">${esc(typeof v === "number" ? I18n.num(v) : v || "—")}</td>`;
        }).join("") + "</tr>").join("");
      body.insertAdjacentHTML("beforeend", html);
      next = stop;
      if (next < end) frame = requestAnimationFrame(append);
    }
    append();
    box.scrollTop = 0;
    $("orderPrev").disabled = !page;
    $("orderNext").disabled = end === filtered.length;
    $("orderPager").querySelector("span").textContent = (end ? I18n.num(start + 1) + "–" + I18n.num(end) + " / " : "") + T("{n} lệnh", { n: I18n.num(filtered.length) });
  }

  async function click(e) {
    const b = e.target.closest("button"), tr = e.target.closest("[data-row]");
    if (tr) { selected = +tr.dataset.row; highlight(); return app.jumpChain(filtered[selected].root); }
    if (!b) return;
    if (b.id === "orderStats") return app.stats();
    if (b.id === "orderCsv") return Dom.download(serialize(filtered, cols, tz, false), "fix-orders.csv", "text/csv;charset=utf-8");
    if (b.id === "orderMd") {
      const ok = await Dom.copy(serialize(filtered, cols, tz, true));
      return LinkIO.note(ok ? T("✔ Đã chép.") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad");
    }
    if (b.id === "orderNext" || b.id === "orderPrev") {
      page += b.id === "orderNext" ? 1 : -1;
      selected = page * PAGE;
      return draw();
    }
    if (b.dataset.sort) {
      direction = sort === b.dataset.sort ? -direction : 1;
      sort = b.dataset.sort;
    } else if (b.hasAttribute("data-status")) status = b.dataset.status;
    else return;
    filter(true);
  }

  function highlight() {
    el.querySelector('[aria-selected="true"]')?.setAttribute("aria-selected", "false");
    const tr = el.querySelector(`[data-row="${selected}"]`);
    tr.setAttribute("aria-selected", "true");
    return tr;
  }

  function keydown(e) {
    if (e.target !== $("orderBox") || !filtered.length) return;
    if (e.key === "Enter") return app.jumpChain(filtered[selected].root);
    if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    selected = Math.max(0, Math.min(filtered.length - 1, selected + (e.key === "ArrowDown" ? 1 : -1)));
    const next = Math.floor(selected / PAGE);
    if (page !== next) { page = next; draw(); }
    if (!el.querySelector(`[data-row="${selected}"]`)) {
      selected = page * PAGE + el.querySelectorAll("[data-row]").length - 1;
    }
    highlight().scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  return { init, render };
})();
