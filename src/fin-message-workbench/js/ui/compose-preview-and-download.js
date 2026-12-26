// Compose preview: full message (blocks 1–5 as the system writes them) coloured like the Read view, live FinValidate issues, editable file name, download / copy.
const FinComposePreview = (() => {
  const esc = s => Dom.esc(s);
  let box = null, nameEl = null, last = { text: "", auto: "" }, edited = false;

  // Colour tags, qualifiers and block markers; EOL shown as is (CRLF kept in the text, drawn as line breaks).
  function paint(text) {
    return text.split(/\r?\n/).map(line => {
      const m = /^(:\d\d[A-Za-z]?:)(:?[A-Z0-9]{4}\/\/?)?(.*)$/.exec(line);
      if (m) return `<span class="hl-t">${esc(m[1])}</span>${m[2] ? `<span class="hl-q">${esc(m[2])}</span>` : ""}${esc(m[3])}`;
      return esc(line).replace(/(\{\d:|-\}|\{[A-Z]{3}:|\{\d{3}:|\})/g, '<span class="hl-b">$1</span>');
    }).join("\n");
  }

  // Parse issues of the composed text checked against the tab catalog: file-level + every message (ACK + echo).
  function issuesOf(text, tab) {
    const r = FinBlocks.parse(text);
    const out = r.issues.slice();
    for (const m of r.messages) out.push(...FinValidate.check(m, tab).issues);
    return { issues: out.sort((a, b) => a.line - b.line || a.col - b.col), messages: r.messages };
  }

  function render(el) {
    const typed = nameEl && edited ? nameEl.value : "";
    box = el;
    box.innerHTML = `<div class="cp-warn">⚠ ${esc(T("Chỉ dùng UAT/simulator — MAC/CHK giữ chỗ, không đặt vào thư mục STP thật"))}</div>
      <label class="cp-name">${esc(T("Tên file"))} <input type="text" id="cpName" spellcheck="false" autocomplete="off"></label>
      <pre class="code cp-text" id="cpText"></pre><div class="cp-sum" id="cpSum"></div><ul class="cp-issues" id="cpIssues"></ul>`;
    nameEl = box.querySelector("#cpName");
    nameEl.value = typed;
    nameEl.addEventListener("input", () => { edited = nameEl.value.trim() !== "" && nameEl.value !== last.auto; });
  }

  // {text, tab, name}: name = suggested file name, kept while the user has typed their own.
  function update(p) {
    last = { text: p.text, auto: p.name };
    if (!edited) nameEl.value = p.name;
    box.querySelector("#cpText").innerHTML = paint(p.text);
    const { issues } = issuesOf(p.text, p.tab), e = issues.filter(x => x.level === "error").length;
    box.querySelector("#cpSum").innerHTML = `<b class="${e ? "bad" : "good"}">${esc(T("{e} lỗi · {w} cảnh báo", { e: I18n.num(e), w: I18n.num(issues.length - e) }))}</b>`;
    box.querySelector("#cpIssues").innerHTML = issues.map(x => `<li class="lv-${x.level}"><span class="muted">${x.line}:${x.col}</span> ${esc(T(x.msg, x.params))} <code class="muted">${esc(x.ruleId)}</code></li>`).join("");
    return { errors: e, warnings: issues.length - e };
  }

  // New type / clone / restore: the suggested name takes over again.
  const resetName = () => { edited = false; };
  const fileName = () => nameEl.value.trim() || last.auto;

  const download = () => Dom.download(last.text, fileName(), "application/octet-stream");
  const copy = () => Dom.copy(last.text);

  return { render, update, resetName, fileName, download, copy, issuesOf, paint, text: () => last.text };
})();
