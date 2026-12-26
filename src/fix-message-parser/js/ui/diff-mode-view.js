// Diff mode UI: compare two FIX messages semantically (by group path + tag), pick from parsed log or paste raw, export CSV/Markdown.
const FixDiffView = (() => {
  const esc = s => Dom.esc(s);
  let root = null, deps = null;
  const st = { a: "", b: "", ignoreTech: true, onlyDiff: false, last: null };

  const parseOne = (raw, dict) => {
    const ex = FixLog.extract(raw || "");
    return ex.items.length ? FixCheck.analyse(ex.items[0], dict) : null;
  };

  function filterOptions(side, query) {
    const dict = deps.dict(), q = query.trim().toLowerCase();
    const options = [`<option value="">${esc(T("Chọn từ dữ liệu đang mở…"))}</option>`];
    let count = 0;
    deps.msgs().forEach((m, i) => {
      if (!q && (Timeline.ADMIN.has(m.type) || m.type === "h" || m.type === "f")) return;
      const label = [`#${i + 1}`, `35=${m.type} ${FixDict.msgName(dict, m.type) || ""}`, m.get("11"), m.get("55")].filter(Boolean).join(" · ");
      if (q && !label.toLowerCase().includes(q) && !m.raw.toLowerCase().includes(q)) return;
      if (++count <= 200) options.push(`<option value="${i}">${esc(label)}</option>`);
    });
    root.querySelector("#dfPick" + side).innerHTML = options.join("");
    root.querySelector("#dfCount" + side).textContent = count > 200 ? T("Đang hiện 200/{n}, gõ thêm để lọc", { n: count }) : "";
  }

  function picker(side) {
    return `<div class="pane"><div class="bar"><b>Message ${side}</b>` +
      `<input type="search" id="dfFilter${side}" aria-label="${esc(T("Lọc message {side}", { side }))}" placeholder="${esc(T("Lọc message (kể cả phiên và broadcast)"))}">` +
      `<small id="dfCount${side}" aria-live="polite"></small><select id="dfPick${side}" aria-label="Message ${side}"></select></div>` +
      `<textarea id="df${side}" class="code" spellcheck="false" placeholder="${esc(side === "A" ? T("Dán message FIX A…") : T("Dán message FIX B…"))}">${esc(st[side.toLowerCase()])}</textarea></div>`;
  }

  function renderTable() {
    if (!root) return;
    const dict = deps.dict(), mA = parseOne(st.a, dict), mB = parseOne(st.b, dict);
    const box = root.querySelector("#dfOut"), sum = root.querySelector("#dfSum");
    if (!mA && !mB) {
      st.last = null;
      sum.innerHTML = "";
      box.innerHTML = `<div class="empty">${esc(T("Dán hoặc chọn 2 message FIX ở trên để so sánh theo từng tag."))}</div>`;
      return;
    }
    const res = FixDiff.compare(mA, mB, dict, { ignoreTech: st.ignoreTech });
    st.last = res;
    const c = res.counts;
    sum.innerHTML = `<span class="df-badge df-diff">${esc(T("Khác: {n}", { n: c.diff }))}</span>` +
      `<span class="df-badge df-a">${esc(T("Chỉ A: {n}", { n: c.onlyA }))}</span>` +
      `<span class="df-badge df-b">${esc(T("Chỉ B: {n}", { n: c.onlyB }))}</span>` +
      `<span class="df-badge df-same">${esc(T("Giống: {n}", { n: c.same }))}</span>` +
      (c.skippedTech ? `<span class="muted">${esc(T("Đã bỏ qua {n} tag kỹ thuật", { n: c.skippedTech }))}</span>` : "");

    const rows = st.onlyDiff ? res.rows.filter(r => r.status !== "same") : res.rows;
    if (!rows.length) {
      box.innerHTML = `<div class="empty">${esc(T("Hai message giống nhau hoàn toàn theo tiêu chí đang chọn."))}</div>`;
      return;
    }
    const BADGE = { same: "=", diff: "≠", onlyA: "A", onlyB: "B" };
    const mean = (m, tag, val) => {
      if (!m || val === "") return "";
      const v = TagInfo.value(dict, m, { tag, value: val }, deps.tz());
      return v ? ` <span class="muted">(${esc(v.main)})</span>` : "";
    };
    box.innerHTML = `<table class="fields df-table"><thead><tr><th>${esc(T("Trạng thái"))}</th><th>Tag</th><th>${esc(T("Tên"))}</th><th>Message A</th><th>Message B</th></tr></thead><tbody>` +
      rows.map(r => `<tr class="df-${r.status}"><td class="df-st">${BADGE[r.status]}</td>` +
        `<td class="tg">${esc(r.groupPath ? r.groupPath + "/" + r.tag : r.tag)}</td>` +
        `<td>${esc(r.name || T("(không rõ)"))}</td>` +
        `<td class="v">${esc(r.a)}${mean(mA, r.tag, r.a)}</td>` +
        `<td class="v">${esc(r.b)}${mean(mB, r.tag, r.b)}</td></tr>`).join("") + `</tbody></table>`;
  }

  function render() {
    if (!root) return;
    root.innerHTML =
      `<div class="mode-bar">` +
        `<label class="chk"><input type="checkbox" id="dfTech" ${st.ignoreTech ? "checked" : ""}>${esc(T("Bỏ qua tag kỹ thuật (8/9/10/34/52/60/122/369/11/17)"))}</label>` +
        `<label class="chk"><input type="checkbox" id="dfOnly" ${st.onlyDiff ? "checked" : ""}>${esc(T("Chỉ xem khác biệt"))}</label>` +
        `<button id="dfSwap">⇄ ${esc(T("Đổi A ⇄ B"))}</button>` +
        `<button id="dfCsv">⬇ CSV</button>` +
        `<button id="dfMd">📋 ${esc(T("Chép Markdown"))}</button>` +
        `<span id="dfSum" class="df-sum"></span>` +
      `</div>` +
      `<div class="df-inputs">` +
        picker("A") + picker("B") +
      `</div>` +
      `<div class="pane df-result"><div class="scroll" id="dfOut" data-i18n-skip></div></div>`;

    for (const side of ["A", "B"]) {
      filterOptions(side, "");
      root.querySelector("#dfFilter" + side).oninput = e => filterOptions(side, e.target.value);
    }
    const bindInput = (id, key) => {
      root.querySelector(id).addEventListener("input", Dom.debounce(e => { st[key] = e.target.value; renderTable(); }, 180));
    };
    bindInput("#dfA", "a");
    bindInput("#dfB", "b");
    const bindPick = (id, taId, key) => {
      root.querySelector(id).onchange = e => {
        const i = e.target.value; e.target.value = "";
        if (i === "") return;
        const m = deps.msgs()[+i];
        if (!m) return;
        st[key] = FixCodec.toWire(m.fields, "|");
        root.querySelector(taId).value = st[key];
        renderTable();
      };
    };
    bindPick("#dfPickA", "#dfA", "a");
    bindPick("#dfPickB", "#dfB", "b");
    root.querySelector("#dfTech").onchange = e => { st.ignoreTech = e.target.checked; renderTable(); };
    root.querySelector("#dfOnly").onchange = e => { st.onlyDiff = e.target.checked; renderTable(); };
    root.querySelector("#dfSwap").onclick = () => { [st.a, st.b] = [st.b, st.a]; render(); };
    root.querySelector("#dfCsv").onclick = () => {
      if (!st.last) return;
      Dom.download(FixDiff.toCsv(st.last), "fix-diff.csv", "text/csv;charset=utf-8");
    };
    root.querySelector("#dfMd").onclick = async () => {
      if (!st.last) return;
      const ok = await Dom.copy(FixDiff.toMarkdown(st.last, st.onlyDiff));
      LinkIO.note(ok ? T("✔ Đã chép.") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad");
    };
    renderTable();
  }

  function openPair(rawA, rawB = "") {
    st.a = rawA || "";
    if (rawB) st.b = rawB;
    render();
  }

  function init(container, d) { root = container; deps = d; }
  return { init, render, openPair, state: () => ({ a: st.a, b: st.b, ignoreTech: st.ignoreTech, onlyDiff: st.onlyDiff }) };
})();
