// SWIFT MT (.fin) pasted here ⇒ banner linking to the MT tool with the data in its #pako: payload {tab, mode, text}; tab guessed from the VSD BIC.
const FinHandoff = (() => {
  const MAX_URL = 2e6;
  const TABS = [[/VSDSVN0[12]/g, "bond"], [/VSDSVN03/g, "carbon"], [/VSDCCP68/g, "ccp"]];
  let seq = 0;

  const isFin = text => /\{1:F[02]1/.test(text);
  // Most frequent VSD BIC wins (Carbon 540/542 also go to VSDSVN01/02), tie ⇒ the earliest; none ⇒ bond.
  function tabOf(text) {
    let tab = "bond", best = 0, at = Infinity;
    for (const [re, id] of TABS) {
      const hits = [...text.matchAll(re)];
      if (hits.length > best || (hits.length && hits.length === best && hits[0].index < at)) { best = hits.length; at = hits[0].index; tab = id; }
    }
    return tab;
  }
  // FIX lines stay in FIX Parser; the rest (EOLs kept) goes to the MT tool.
  const finText = text => text.includes("8=FIX") ? text.split(/(?<=\n)/).filter(l => !l.includes("8=FIX")).join("") : text;

  async function href(text) {
    const fin = finText(text), tab = tabOf(fin), u = new URL("fin-message-workbench.html", location.href);
    u.searchParams.set("tab", tab);
    u.hash = await ShareCodec.encode({ tab, mode: "read", text: fin });
    return u.href.length > MAX_URL ? null : u.href;
  }

  // The link gets its href once the payload is encoded (no href ⇒ not clickable meanwhile); a newer call wins.
  async function render(el, text) {
    const n = ++seq;
    if (!isFin(text)) { el.innerHTML = ""; return; }
    el.innerHTML = `<div>${Dom.esc(T("Đây là điện MT (.fin)"))} — <a target="_blank" rel="noopener">${Dom.esc(T("Mở tool Điện MT"))}</a><span class="muted"></span></div>`;
    let url = null, err = null;
    try { url = await href(text); } catch (e) { err = e; console.error(e); }
    if (n !== seq) return;
    const a = el.querySelector("a"), why = el.querySelector("span");
    a.href = url || "fin-message-workbench.html?tab=" + tabOf(finText(text));
    if (!url) why.textContent = " " + (err ? T("(không mang được dữ liệu: {msg} — hãy dán lại trong tool)", { msg: err.message }) : T("(dữ liệu quá lớn để mang qua link — hãy mở file .fin trong tool)"));
  }

  return { render, isFin, tabOf, finText, href };
})();
