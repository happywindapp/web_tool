// FIX lines in the .fin box ⇒ the banner link opens FIX Parser with only those lines in its #pako: payload {text}.
const FixHandoff = (() => {
  const MAX_URL = 2e6;
  let seq = 0;

  const has = raw => raw.includes("8=FIX");
  const fixText = raw => raw.split(/(?<=\n)/).filter(l => l.includes("8=FIX")).join("");

  async function href(raw) {
    const u = new URL("fix-message-parser.html", location.href);
    u.hash = await ShareCodec.encode({ text: fixText(raw) });
    return u.href.length > MAX_URL ? null : u.href;
  }

  const html = () => `<div>${Dom.esc(T("Đây là FIX"))} — <a data-fix-handoff target="_blank" rel="noopener">${Dom.esc(T("Mở FIX Parser"))}</a><span class="muted"></span></div>`;

  // Fills the link rendered by html() once encoded (no href ⇒ not clickable meanwhile); a newer call wins.
  async function fill(box, raw) {
    const n = ++seq, a = box.querySelector("a[data-fix-handoff]");
    if (!a) return;
    let url = null, err = null;
    try { url = await href(raw); } catch (e) { err = e; console.error(e); }
    if (n !== seq || !a.isConnected) return;
    a.href = url || "fix-message-parser.html";
    if (!url) a.nextElementSibling.textContent = " " + (err ? T("(không mang được dữ liệu: {msg} — hãy dán lại trong tool)", { msg: err.message }) : T("(dữ liệu quá lớn để mang qua link — hãy dán lại trong tool)"));
  }

  return { has, fixText, href, html, fill };
})();
