// Reconcile-mode panel for CCP margin-by-day table (903 · 911 · 910 · 900 · 913) and attached CSV files (RAM-only).
const FinCcpMarginPanel = (() => {
  const esc = s => Dom.esc(s);
  const fmtAmt = s => {
    if (!s) return "";
    const n = Number(s);
    return Number.isFinite(n) ? I18n.num(n) : s;
  };

  function matchLabel(checks) {
    if (!checks) return "";
    if (checks.matchMode === "sum") return T("khớp theo tổng");
    if (checks.matchMode === "both") return T("khớp theo tổng và dòng");
    if (checks.matchMode === "row") return T("khớp theo dòng {acct}", { acct: checks.matchedAccounts.filter(Boolean).join(", ") || "?" });
    if (checks.matchMode === "unlinked") return T("chưa thấy điện tương ứng trong dữ liệu đã nạp");
    return T("không khớp cách nào");
  }

  function renderCell(items, col) {
    if (!items || !items.length) return `<td class="ccp-empty muted">—</td>`;
    const parts = items.map(it => {
      const numTxt = it.amount ? fmtAmt(it.amount) : `#${it.msgIndex + 1}`;
      const badges = [];
      let tip = T("Bấm để xem điện #{n}", { n: it.msgIndex + 1 });
      if (col === "obligation") {
        if (!it.hasCsv) {
          badges.push(`<span class="ccp-chip muted">${esc(T("chưa thấy CSV"))}</span>`);
          tip += " — " + T("chưa thấy CSV trong dữ liệu đã nạp");
        } else if (it.issueCount) {
          badges.push(`<span class="ccp-chip ccp-warn">⚠ ${I18n.num(it.issueCount)}</span>`);
        }
      } else if (col === "confirmed") {
        const fl = it.flag === "1" ? T("đủ") : it.flag === "0" ? T("thiếu") : "";
        if (fl) badges.push(`<span class="ccp-chip">${esc(fl)}</span>`);
        if (it.hint) {
          badges.push(`<span class="ccp-chip ccp-hint" title="${esc(T("Gợi ý nối 903 ↔ 911 — không có tag nối, VSD chưa xác nhận"))}">~ ${esc(T("gợi ý"))}</span>`);
        }
      } else if (col === "closing") {
        badges.push(`<span class="ccp-chip ccp-warn" title="${esc(T("chưa đối chiếu mẫu thật"))}">⚑</span>`);
        if (it.memberScope) tip += " — " + T("phạm vi toàn thành viên");
      }
      return `<button type="button" class="ccp-num-btn" data-jump="${it.msgIndex}" title="${esc(tip)}">${esc(numTxt)}</button>${badges.join("")}`;
    });
    return `<td class="ccp-cell">${parts.join("<br>")}</td>`;
  }

  function renderFileCard(f) {
    const typeLbl = f.kind === "913" ? T("CSV 913 — số dư cuối ngày") : T("CSV 903 — nghĩa vụ ký quỹ");
    const unv = f.isUnverified ? ` <span class="flag warn">⚑ ${esc(T("chưa đối chiếu mẫu thật"))}</span>` : "";
    const status = f.msgIndex >= 0
      ? `<button type="button" class="ccp-num-btn" data-jump="${f.msgIndex}">${esc(T("Nối điện #{n}", { n: f.msgIndex + 1 }))}</button> · <span class="ccp-match">${esc(matchLabel(f.checks))}</span>`
      : `<span class="muted">${esc(T("chưa thấy điện tương ứng trong dữ liệu đã nạp"))}</span>`;
    const rowErr = f.issueCount ? ` <span class="ccp-chip ccp-warn">⚠ ${esc(T("{n} vấn đề", { n: I18n.num(f.issueCount) }))}</span>` : ` <span class="good">✔ ${esc(T("0 lỗi dòng"))}</span>`;
    const open = f.issueCount > 0 ? " open" : "";
    const byLine = new Map();
    for (const x of f.issues) {
      if (!byLine.has(x.line)) byLine.set(x.line, []);
      byLine.get(x.line).push(x);
    }
    const head = `<tr><th>#</th>${f.headers.map(h => `<th>${esc(h)}</th>`).join("")}<th>${esc(T("Kiểm tra"))}</th></tr>`;
    const body = f.rows.map(r => {
      const hits = byLine.get(r.line) || [];
      const cls = hits.some(x => x.level === "error") ? "lv-error" : hits.length ? "lv-warn" : "";
      const note = hits.map(x => T(x.msg, x.params)).join("; ");
      return `<tr class="${cls}" data-csv-line="${r.line}"><td class="num">${r.line}</td>${f.headers.map(h => `<td>${esc(r.values[h] ?? "")}</td>`).join("")}<td>${esc(note || "✔")}</td></tr>`;
    }).join("");
    const rmBtn = f.rawName ? `<button type="button" class="ccp-rm" data-rm-csv="${esc(f.rawName)}" title="${esc(T("Bỏ file CSV này khỏi bộ nhớ RAM"))}">×</button>` : "";
    return `<details class="ccp-file"${open}><summary><span class="ccp-fname">${esc(f.name)}</span> <span class="muted">${esc(typeLbl)} (${esc(T("{n} dòng", { n: I18n.num(f.rowCount) }))})</span>${unv}${rowErr}${rmBtn}</summary>`
      + `<div class="ccp-fmeta">${status}</div>`
      + `<div class="ccp-tbl-wrap"><table class="st-tbl ccp-csv-tbl"><thead>${head}</thead><tbody>${body}</tbody></table></div></details>`;
  }

  function render(msgs, attachments, opts = {}) {
    const data = FinCcpMargin.build(msgs, attachments, opts);
    if (!data.days.length && !data.files.length) return "";
    const clearBtn = data.files.length
      ? `<button type="button" id="ccpClearCsv" class="ccp-clear-btn" title="${esc(T("Xoá toàn bộ file CSV trong RAM"))}">✕ ${esc(T("Xoá CSV ({n})", { n: I18n.num(data.files.length) }))}</button>`
      : "";
    const daysHtml = data.days.length
      ? `<div class="ccp-tbl-wrap"><table class="st-tbl ccp-day-tbl"><thead><tr>`
        + `<th>${esc(T("Ngày"))}</th><th>${esc(T("Tài khoản"))}</th>`
        + `<th>${esc(T("903 Nghĩa vụ"))}</th><th>${esc(T("911 Xác nhận"))}</th>`
        + `<th>${esc(T("910 Nộp"))}</th><th>${esc(T("900 Rút"))}</th><th>${esc(T("913 Số dư"))}</th>`
        + `</tr></thead><tbody>`
        + data.days.map(d => `<tr><td><code>${esc(d.date || "—")}</code></td><td><code>${esc(d.account || "—")}</code></td>`
          + `${renderCell(d.obligation, "obligation")}${renderCell(d.confirmed, "confirmed")}`
          + `${renderCell(d.deposited, "deposited")}${renderCell(d.withdrawn, "withdrawn")}${renderCell(d.closing, "closing")}</tr>`).join("")
        + `</tbody></table></div>`
      : `<div class="muted">${esc(T("Chưa có điện ký quỹ (903/911/910/900/913) trong dữ liệu đã nạp."))}</div>`;
    const filesHtml = data.files.length
      ? `<div class="ccp-files">${data.files.map(renderFileCard).join("")}</div>`
      : `<p class="ccp-note muted">${esc(T("Chưa có file CSV kèm theo — mở hoặc kéo-thả .csv (903 / 913) ở tab CCP. CSV chỉ giữ trong RAM, không lưu localStorage hay link chia sẻ."))}</p>`;
    return `<section class="ccp-margin-panel" id="ccpMarginPanel">`
      + `<div class="ccp-head"><h3>${esc(T("Ký quỹ theo ngày (CCP)"))}</h3><span class="ccp-ram-note muted">${esc(T("CSV chỉ ở RAM · không vào link / JSON / localStorage"))}</span>${clearBtn}</div>`
      + `<p class="ccp-note muted">${esc(T("So sánh :32A: với CSV chỉ hiện cách nào khớp (không gắn mức lỗi). Liên kết 903 ↔ 911 chỉ là gợi ý, không tính vào trạng thái nhóm."))}</p>`
      + daysHtml + filesHtml + `</section>`;
  }

  return { render, matchLabel };
})();
