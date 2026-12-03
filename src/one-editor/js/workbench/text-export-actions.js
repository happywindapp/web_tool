// Rich document exports for text / Markdown tabs: standalone HTML, Word (.doc), Markdown (.md), plain text (stripped), rich-HTML clipboard copy, and rendered print / PDF.
const TextExport = (() => {
  const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const DOC_CSS = "body{max-width:860px;margin:28px auto;padding:0 20px;font:15px/1.65 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;background:#fff}"
    + "h1,h2{border-bottom:1px solid #cbd5e1;padding-bottom:.25em}code{font-family:Consolas,monospace;font-size:.92em;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:4px;padding:1px 4px}"
    + "pre{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px 14px;overflow:auto}pre code{border:0;padding:0;background:none}"
    + "blockquote{margin:0 0 1em;padding:4px 14px;border-left:4px solid #0e7490;color:#475569;background:#f8fafc}"
    + "table{border-collapse:collapse;margin:0 0 1em;width:auto;max-width:100%}th,td{border:1px solid #cbd5e1;padding:6px 10px}th{background:#f1f5f9}"
    + "mark{background:#fef08a;color:#0f172a;padding:0 3px;border-radius:3px}details{margin:0 0 1em;padding:8px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc}summary{font-weight:600}section.footnotes{margin-top:1.5em;font-size:.9em;color:#475569}img{max-width:100%;height:auto}li.task{list-style:none}hr{border:0;border-top:1px solid #cbd5e1}"
    + "@media print{body{margin:0;max-width:none}}";

  const sourceDoc = d => {
    const cur = d || Views.activeDoc();
    if (!cur) { StatusBar.msg(T("Chưa có tab nào đang mở."), "warn"); return null; }
    const r = Docs.root(cur);
    return PreviewPane.isPreview(r) ? Docs.get(r.link.src) || r : r;
  };
  const baseOf = doc => OutputOps.baseName(doc.name).replace(/[\p{Cc}\\/:*?"<>|]+/gu, "_") || "document";
  const bodyHtml = text => MdRender.toHtml(MdRender.parse(text));

  function standaloneHtml(title, text) {
    return `<!doctype html>\n<html lang="vi">\n<head>\n<meta charset="utf-8">\n<title>${esc(title)}</title>\n<style>${DOC_CSS}</style>\n</head>\n<body>\n${bodyHtml(text)}\n</body>\n</html>\n`;
  }

  function wordDocHtml(title, text) {
    return `\ufeff<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">\n<head><meta charset="utf-8"><title>${esc(title)}</title><style>${DOC_CSS}</style></head>\n<body>\n${bodyHtml(text)}\n</body></html>`;
  }

  function downloadHtml(d) {
    const doc = sourceDoc(d);
    if (!doc) return;
    const name = baseOf(doc) + ".html";
    Dom.download(standaloneHtml(doc.name, Docs.text(doc)), name, "text/html;charset=utf-8");
    StatusBar.msg(T("✔ Đã xuất HTML “{name}”.", { name }), "good");
  }

  function downloadWord(d) {
    const doc = sourceDoc(d);
    if (!doc) return;
    const name = baseOf(doc) + ".doc";
    Dom.download(wordDocHtml(doc.name, Docs.text(doc)), name, "application/msword;charset=utf-8");
    StatusBar.msg(T("✔ Đã xuất Word “{name}”.", { name }), "good");
  }

  function downloadMd(d) {
    const doc = sourceDoc(d);
    if (!doc) return;
    const name = baseOf(doc) + ".md";
    Dom.download(Docs.text(doc), name, "text/markdown;charset=utf-8");
    StatusBar.msg(T("✔ Đã xuất Markdown “{name}”.", { name }), "good");
  }

  function downloadPlain(d) {
    const doc = sourceDoc(d);
    if (!doc) return;
    const name = baseOf(doc) + ".txt";
    Dom.download(TextFmt.clearFormat(Docs.text(doc)), name, "text/plain;charset=utf-8");
    StatusBar.msg(T("✔ Đã xuất văn bản thuần “{name}”.", { name }), "good");
  }

  async function copyRichMarkdown(d) {
    const doc = sourceDoc(d);
    if (!doc) return;
    const v = Views.activeView(), st = Docs.ensureState(doc), sel = v && v.state === st ? st.selection.main : { empty: true };
    const text = sel.empty ? Docs.text(doc) : st.sliceDoc(sel.from, sel.to);
    const html = `<div style="font:14px/1.6 system-ui,-apple-system,Segoe UI,sans-serif">${bodyHtml(text)}</div>`;
    const why = await ExportActions.copyRich(html, TextFmt.clearFormat(text));
    StatusBar.msg(why ? T("Không chép được: {msg}", { msg: why }) : T("✔ Đã chép HTML đã định dạng — dán vào Word, Gmail, Docs…"), why ? "bad" : "good");
  }

  function printRendered(d) {
    const doc = sourceDoc(d);
    if (!doc) return;
    const box = $("printOut"), title = document.createElement("h1"), wrap = document.createElement("div");
    title.textContent = doc.name;
    wrap.className = "pv-md";
    wrap.append(...MdRender.parse(Docs.text(doc)).map(PvMarkdown.build));
    box.replaceChildren(title, wrap);
    window.print();
  }

  return { standaloneHtml, wordDocHtml, downloadHtml, downloadWord, downloadMd, downloadPlain, copyRichMarkdown, printRendered };
})();
