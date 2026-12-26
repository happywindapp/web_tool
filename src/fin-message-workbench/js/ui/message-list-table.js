// "Danh sách điện" table: fixed columns from FinRows rows (sortable by clicking headers), 🔗 chain button, ★ mine / ⚑ unsampled, scroll inside its own box.
const FinList = (() => {
  const MAX_ROWS = 3000;
  const COLS = [
    { id: "n", label: "#", sort: true }, { id: "io", label: "I/O", sort: true }, { id: "mt", label: "MT", sort: true }, { id: "type", label: "Loại", sort: true },
    { id: "ref", label: "Tham chiếu", sort: true }, { id: "date", label: "Ngày", sort: true }, { id: "sec", label: "Mã CK", sort: true }, { id: "amt", label: "SL/Tiền" },
    { id: "lv", label: "Lỗi", sort: true }, { id: "chain", label: "🔗" },
  ];
  const TIPS = { io: "I = gửi đi (input), O = nhận về (output)", ref: ":20C::SEME hoặc :20:", amt: "Số lượng (:36B:) · tiền (:19A: / :32A:)", chain: "Lọc các điện cùng chuỗi (tham chiếu chung, ACK ↔ điện gốc)" };

  let sortState = { col: "n", dir: 1 };

  const lv = r => r.e ? `✖ ${r.e}${r.w ? ` · ⚠ ${r.w}` : ""}` : r.w ? `⚠ ${r.w}` : "✔";
  const lvClass = r => r.e ? "lv-error" : r.w ? "lv-warn" : "lv-ok";
  const issueTip = issues => issues.map(x => `${x.line}:${x.col} ${T(x.msg, x.params)}`).join("\n");

  function sortVis(vis, rows) {
    const { col, dir } = sortState;
    if (col === "n" && dir === 1) return vis;
    return vis.slice().sort((ia, ib) => {
      const a = rows[ia], b = rows[ib];
      let d = 0;
      if (col === "n") d = a.n - b.n;
      else if (col === "lv") d = (a.e - b.e) || (a.w - b.w);
      else d = String(a[col] || "").localeCompare(String(b[col] || ""), undefined, { numeric: true });
      return (d || (a.n - b.n)) * dir;
    });
  }

  function toggleSort(col) {
    if (!COLS.some(c => c.id === col && c.sort)) return false;
    if (sortState.col === col) sortState.dir = -sortState.dir;
    else sortState = { col, dir: col === "lv" || col === "date" ? -1 : 1 };
    return true;
  }

  function cell(c, r, issues, chainOn, isNew) {
    const esc = Dom.esc;
    if (c.id === "chain") return `<td data-col="chain">${r.chain >= 0 ? `<button class="chain-btn${chainOn ? " on" : ""}" data-chain="${r.n - 1}" title="${esc(T("Lọc các điện cùng chuỗi"))}">🔗</button>` : ""}</td>`;
    const v = c.id === "lv" ? lv(r) : String(r[c.id] ?? "");
    const tip = c.id === "lv" ? issueTip(issues) || v : c.id === "type" && !r.sampled ? v + "\n⚑ " + T("chưa đối chiếu mẫu thật") : c.id === "n" && r.mine ? v + " ★ " + T("điện của mình") : c.id === "n" && isNew ? v + " · " + T("Điện mới từ lần tự quét") : v;
    const dot = c.id === "n" && isNew ? `<span class="new-dot" title="${esc(T("Điện mới từ lần tự quét"))}"></span>` : "";
    return `<td data-col="${c.id}" class="${c.id === "lv" ? lvClass(r) : c.id === "type" ? "t" : ""}" title="${esc(tip)}">${esc(v)}${dot}</td>`;
  }

  // vis: indexes of the rows to show (filters applied); chks[i].issues for tooltips; chain: chain index being filtered (null = none); newSet: Set of row indices newly arrived via watch.
  function render(table, rows, chks, vis, sel, chain, newSet) {
    const esc = Dom.esc;
    const ordered = sortVis(vis, rows);
    const head = `<thead><tr>${COLS.map(c => {
      const arrow = c.sort && sortState.col === c.id ? (sortState.dir > 0 ? " ▲" : " ▼") : "";
      const tip = TIPS[c.id] ? T(TIPS[c.id]) + (c.sort ? " · " + T("Bấm để sắp xếp") : "") : (c.sort ? T("Bấm để sắp xếp") : "");
      return `<th data-col="${c.id}"${c.sort ? ` data-sort="${c.id}" class="sortable${sortState.col === c.id ? " sorted" : ""}"` : ""}${tip ? ` title="${esc(tip)}"` : ""}>${esc(T(c.label))}${arrow}</th>`;
    }).join("")}</tr></thead>`;
    const body = ordered.slice(0, MAX_ROWS).map(i => {
      const r = rows[i], isNew = !!(newSet && newSet.has(i));
      const cls = [i === sel ? "sel" : "", r.e ? "err" : "", r.mt === "F21" ? "ack" : "", r.mine ? "mine" : "", r.sampled ? "" : "unsampled", isNew ? "is-new" : ""].join(" ").trim();
      return `<tr data-i="${i}" class="${cls}">${COLS.map(c => cell(c, r, chks[i].issues, chain !== null && r.chain === chain, isNew)).join("")}</tr>`;
    }).join("");
    const more = ordered.length > MAX_ROWS ? `<tr><td class="more" colspan="${COLS.length}">${esc(T("Chỉ hiện {n} điện đầu.", { n: I18n.num(MAX_ROWS) }))}</td></tr>` : "";
    const empty = ordered.length ? "" : `<tr><td class="more" colspan="${COLS.length}">${esc(rows.length ? T("Không có điện nào khớp bộ lọc.") : T("Chưa có điện nào — dán nội dung .fin, mở file hoặc chọn Samples."))}</td></tr>`;
    table.innerHTML = head + `<tbody>${body}${more}${empty}</tbody>`;
    return ordered;
  }

  // Marks row i and scrolls the table box just enough to show it below the sticky header.
  function mark(table, i, scroll) {
    table.querySelectorAll("tr.sel").forEach(r => r.classList.remove("sel"));
    const row = table.querySelector(`tr[data-i="${i}"]`);
    if (!row) return;
    row.classList.add("sel");
    if (!scroll) return;
    const box = table.parentElement, r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
    const headH = table.tHead ? table.tHead.getBoundingClientRect().height : 0;
    if (r.top < b.top + headH) box.scrollTop -= b.top + headH - r.top;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  }

  return { render, mark, toggleSort, sortVis, state: () => ({ ...sortState }) };
})();
