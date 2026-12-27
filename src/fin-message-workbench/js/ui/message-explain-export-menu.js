// Builds the Markdown explanation and printable A4 #printSheet from the selected message; respects "Che dữ liệu" and always scrubs ⚙ BICs to VSDDEMXX.
const FinExplainMenu = (() => {
  const esc = s => Dom.esc(s);
  let prevTitle = null;

  function safeDoc(msg, tab, analyseFn) {
    const isMask = $("maskShare").checked;
    const raw = isMask ? FinLink.maskText(msg.raw) : FinLink.scrub(msg.raw);
    if (FinBlocks.parse(raw).messages.length !== 1) return { error: T("✖ Không che an toàn được điện này.") };
    const a = analyseFn(raw, tab);
    if (!a.msgs.length) return { error: T("✖ Không phân tích được bản diễn giải.") };
    const doc = FinExplainDoc.build(a.msgs[0], a.chks[0], I18n.lang, {
      masked: isMask,
      say: x => T(x.msg, x.params),
    });
    return { doc, masked: isMask };
  }

  function renderPrintSheet(el, doc) {
    const isEn = doc.lang === "en";
    const flags = [
      doc.masked ? `<span class="ps-flag">${esc(isEn ? "Masked" : T("Dữ liệu đã che"))}</span>` : "",
      doc.unverified ? `<span class="ps-flag">${esc(T("chưa đối chiếu mẫu thật"))}</span>` : "",
    ].filter(Boolean).join(" ");
    const ackHtml = doc.ack ? `<div class="ps-ack"><b>${esc(doc.ack.status)}</b>${doc.ack.code ? ` <code>${esc(doc.ack.code)}</code> ${esc(doc.ack.codeMeaning)}` : ""}${doc.ack.time ? ` <span class="ps-muted">(${esc(doc.ack.time)})</span>` : ""}${doc.ack.reason ? `<div>${esc(T("Lý do"))}: ${esc(doc.ack.reason)}</div>` : ""}</div>` : "";
    const hdrHtml = doc.headers.length ? `<section class="ps-sec"><h2>${esc(T("Header block 1/2"))}</h2><table class="ps-kv">${doc.headers.map(h => `<tr><th>${esc(h.label)}</th><td class="ps-mono">${esc(h.value)}</td><td class="ps-muted">${esc(h.note)}</td></tr>`).join("")}</table></section>` : "";
    const bodyRows = doc.groups.map(g => {
      const heading = g.seq ? (g.label ? `${g.seq} — ${g.label}` : g.seq) : g.name;
      const rows = g.rows.map(r => `<tr><td class="ps-key">${esc(r.key)}</td><td>${esc(r.name)}</td><td class="ps-val">${esc(r.decoded || r.rawValue)}</td><td>${esc(r.meaning || "")}</td></tr>`).join("");
      return `<tr class="ps-seq-row"><th colspan="4">${esc(heading)}</th></tr>${rows}`;
    }).join("");
    const groupsHtml = bodyRows ? `<section class="ps-sec"><table class="ps-tbl"><thead><tr><th>Field</th><th>${esc(T("Tên trường"))}</th><th>${esc(T("Giá trị"))}</th><th>${esc(T("Ý nghĩa"))}</th></tr></thead><tbody>${bodyRows}</tbody></table></section>` : "";
    const issueHtml = `<section class="ps-sec"><h2>${esc(T("Lỗi & cảnh báo"))}</h2>` +
      (doc.issues.length ? `<ul class="ps-issues">${doc.issues.map(x => `<li class="${esc(x.level)}"><b>${esc(x.levelLabel)}</b> ${x.line}:${x.col} — ${esc(x.msg)}</li>`).join("")}</ul>`
        : `<div class="ps-ok">✔ ${esc(T("Không có lỗi hay cảnh báo."))}</div>`) + `</section>`;
    el.innerHTML = `<div class="ps-head"><h1>${esc(doc.title)}</h1>${flags ? `<div class="ps-flags">${flags}</div>` : ""}<p class="ps-sum">${esc(doc.summary)}</p></div>${ackHtml}${hdrHtml}${groupsHtml}${issueHtml}`;
  }

  function copyMarkdown(msg, tab, analyseFn, noteFn, idx) {
    const res = safeDoc(msg, tab, analyseFn);
    if (res.error) return noteFn(res.error, "bad");
    const md = FinExplainDoc.toMarkdown(res.doc);
    return Dom.copy(md).then(ok => {
      if (!ok) return noteFn(T("✖ Trình duyệt chặn sao chép."), "bad");
      noteFn(T("✔ Đã chép bản diễn giải Markdown của điện #{n}.", { n: idx + 1 }) + (res.masked ? " " + T("Dữ liệu đã che.") : ""), "good");
    });
  }

  function printMessage(msg, tab, analyseFn, noteFn) {
    const res = safeDoc(msg, tab, analyseFn);
    if (res.error) return noteFn(res.error, "bad");
    const sheet = $("printSheet");
    if (!sheet) return;
    renderPrintSheet(sheet, res.doc);
    if (prevTitle === null) prevTitle = document.title;
    document.title = res.doc.fileStem;
    // The print rules only apply under this class, so the browser's own Ctrl+P still prints the page.
    document.documentElement.classList.add("print-msg");
    addEventListener("afterprint", () => {
      if (prevTitle !== null) { document.title = prevTitle; prevTitle = null; }
      document.documentElement.classList.remove("print-msg");
      sheet.innerHTML = "";
    }, { once: true });
    window.print();
  }

  return { copyMarkdown, printMessage, safeDoc, renderPrintSheet };
})();
