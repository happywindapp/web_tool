// "Danh sách điện" table: fixed columns from FinRows rows (only the filtered ones), 🔗 chain button, ★ mine / ⚑ not checked against real samples, scroll inside its own box (never scrollIntoView — the phone carousel would move).
const FinList = (() => {
  const MAX_ROWS = 3000;
  const COLS = [
    { id: "n", label: "#" }, { id: "io", label: "I/O" }, { id: "mt", label: "MT" }, { id: "type", label: "Loại" },
    { id: "ref", label: "Tham chiếu" }, { id: "date", label: "Ngày" }, { id: "sec", label: "Mã CK" }, { id: "amt", label: "SL/Tiền" }, { id: "lv", label: "Lỗi" }, { id: "chain", label: "🔗" },
  ];
  const TIPS = { io: "I = gửi đi (input), O = nhận về (output)", ref: ":20C::SEME hoặc :20:", amt: "Số lượng (:36B:) · tiền (:19A: / :32A:)", chain: "Lọc các điện cùng chuỗi (tham chiếu chung, ACK ↔ điện gốc)" };

  const lv = r => r.e ? `✖ ${r.e}${r.w ? ` · ⚠ ${r.w}` : ""}` : r.w ? `⚠ ${r.w}` : "✔";
  const lvClass = r => r.e ? "lv-error" : r.w ? "lv-warn" : "lv-ok";
  const issueTip = issues => issues.map(x => `${x.line}:${x.col} ${T(x.msg, x.params)}`).join("\n");

  function cell(c, r, issues, chainOn) {
    const esc = Dom.esc;
    if (c.id === "chain") return `<td data-col="chain">${r.chain >= 0 ? `<button class="chain-btn${chainOn ? " on" : ""}" data-chain="${r.n - 1}" title="${esc(T("Lọc các điện cùng chuỗi"))}">🔗</button>` : ""}</td>`;
    const v = c.id === "lv" ? lv(r) : String(r[c.id] ?? "");
    const tip = c.id === "lv" ? issueTip(issues) || v : c.id === "type" && !r.sampled ? v + "\n⚑ " + T("chưa đối chiếu mẫu thật") : c.id === "n" && r.mine ? v + " ★ " + T("điện của mình") : v;
    return `<td data-col="${c.id}" class="${c.id === "lv" ? lvClass(r) : c.id === "type" ? "t" : ""}" title="${esc(tip)}">${esc(v)}</td>`;
  }

  // vis: indexes of the rows to show (filters applied); chks[i].issues for tooltips; chain: chain index being filtered (null = none).
  function render(table, rows, chks, vis, sel, chain) {
    const esc = Dom.esc;
    const head = `<thead><tr>${COLS.map(c => `<th data-col="${c.id}"${TIPS[c.id] ? ` title="${esc(T(TIPS[c.id]))}"` : ""}>${esc(T(c.label))}</th>`).join("")}</tr></thead>`;
    const body = vis.slice(0, MAX_ROWS).map(i => {
      const r = rows[i], cls = [i === sel ? "sel" : "", r.e ? "err" : "", r.mt === "F21" ? "ack" : "", r.mine ? "mine" : "", r.sampled ? "" : "unsampled"].join(" ").trim();
      return `<tr data-i="${i}" class="${cls}">${COLS.map(c => cell(c, r, chks[i].issues, chain !== null && r.chain === chain)).join("")}</tr>`;
    }).join("");
    const more = vis.length > MAX_ROWS ? `<tr><td class="more" colspan="${COLS.length}">${esc(T("Chỉ hiện {n} điện đầu.", { n: I18n.num(MAX_ROWS) }))}</td></tr>` : "";
    const empty = vis.length ? "" : `<tr><td class="more" colspan="${COLS.length}">${esc(rows.length ? T("Không có điện nào khớp bộ lọc.") : T("Chưa có điện nào — dán nội dung .fin, mở file hoặc chọn Samples."))}</td></tr>`;
    table.innerHTML = head + `<tbody>${body}${more}${empty}</tbody>`;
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

  return { render, mark };
})();
