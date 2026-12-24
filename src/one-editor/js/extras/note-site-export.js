// Chosen notes → static offline site (ZIP of HTML pages, no script, no remote load). A link to a note that is not in the export becomes a neutral placeholder, so its title does not travel.
const NoteSitePure = (() => {
  const MENU_MAX = 200, LINK = /\[\[([^[\]|#\\\n]{1,200})(#[^[\]|\n]{0,200})?((?:\\?\|[^[\]\n]{0,300})?)\]\]/g;
  const CSS = "body{font:15px/1.6 system-ui,'Segoe UI',sans-serif;margin:0;color:#0f172a;background:#fff;display:flex}nav{flex:0 0 240px;padding:16px;border-right:1px solid #cbd5e1;min-height:100vh;box-sizing:border-box;overflow-wrap:anywhere}nav ul{list-style:none;margin:8px 0;padding:0}nav a[aria-current]{font-weight:700}main{flex:1;min-width:0;max-width:860px;padding:16px 28px 60px;overflow-wrap:anywhere}a{color:#0e7490}pre{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;padding:10px;overflow:auto}table{border-collapse:collapse}td,th{border:1px solid #cbd5e1;padding:4px 8px}img{max-width:100%}.m{color:#64748b}@media(max-width:700px){body{display:block}nav{min-height:0;border-right:0;border-bottom:1px solid #cbd5e1}}";
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const slug = s => NoteScan.bare(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "note";
  const headSlug = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");

  // notes: [{ id, name, text, code }] (code = shown as is); resolve(id, key) → { id } | { gone } | { many } | { none }; w: { title, menu, missing, left(n), lost, none, lang }.
  function build(notes, resolve, w) {
    const page = new Map(notes.map((n, i) => [n.id, String(i + 1).padStart(3, "0") + "-" + slug(n.name) + ".html"])), missing = [];
    let left = 0;
    const shell = (title, body, cur) => `<!doctype html>\n<html lang="${w.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${esc(title)}</title><style>${CSS}</style></head><body><nav><a href="index.html"${cur ? "" : ' aria-current="page"'}>${esc(w.menu)}</a>${notes.length <= MENU_MAX && cur ? menu(cur) : ""}</nav><main>${body}</main></body></html>\n`;
    const menu = cur => "<ul>" + notes.map(n => `<li><a href="${page.get(n.id)}"${n.id === cur ? ' aria-current="page"' : ""}>${esc(n.name)}</a></li>`).join("") + "</ul>";
    const files = notes.map(n => {
      // Left-out targets go before parsing, so code blocks and labels lose the title too.
      const text = n.text.slice(!n.code && NoteRefs.front(n.text).lines ? n.text.split("\n").slice(0, NoteRefs.front(n.text).lines).join("\n").length : 0).replace(LINK, (m, name) => { const r = resolve(n.id, NoteRefs.key(name)); if (r.none || r.gone || (r.id && page.has(r.id))) return m; left++; return w.lost; });
      const fix = nodes => nodes.map(x => {
        if (!x || typeof x !== "object") return x;
        if (x.t === "diagram") return { t: "pre", c: [{ t: "code", c: [x.code] }] };
        if (x.wiki !== undefined) {
          const m = /^([^#|\\]*)(?:#([^|\\]*))?/.exec(x.wiki), r = resolve(n.id, NoteRefs.key(m[1]));
          if (r.id) return { t: "a", a: { href: page.get(r.id) + (m[2] ? "#" + encodeURIComponent(headSlug(m[2])) : "") }, c: x.c };
          missing.push({ from: n, name: m[1].trim() });
          return { t: "em", c: [...x.c, " (" + w.none + ")"] };
        }
        return { ...x, ...(x.slug ? { a: { ...x.a, id: x.slug } } : {}), ...(x.c ? { c: fix(x.c) } : {}) };
      });
      return { name: page.get(n.id), text: shell(n.name, `<p class="m">${esc(n.name)}</p>` + MdRender.toHtml(n.code ? [{ t: "pre", c: [{ t: "code", c: [text] }] }] : fix(MdRender.parse(text, { wiki: true }))), n.id) };
    });
    const lost = missing.length ? `<h2>${esc(w.missing)}</h2><ul>${missing.map(m => `<li>${esc(m.name)} ← <a href="${page.get(m.from.id)}">${esc(m.from.name)}</a></li>`).join("")}</ul>` : "";
    files.unshift({ name: "index.html", text: shell(w.title, `<h1>${esc(w.title)}</h1>` + menu("") + lost + (left ? `<p class="m">${esc(w.left(left))}</p>` : ""), "") });
    return { files, missing, left };
  }
  return { build, slug, esc };
})();

const NoteSite = (() => {
  const { mk, button } = PowerUi;
  // Same patterns as the anonymiser: tokens, keys, passwords.
  const risky = t => SmartAnonPure.RULES.some(r => (r.kind === "jwt" || r.kind === "secret") && new RegExp(r.re.source, r.re.flags.replace("g", "")).test(t));

  async function dialog() {
    await NoteIndex.update();
    const all = NoteIndex.open().map(n => ({ ...n, tags: new Set(n.info.tags.map(([t]) => t)), risk: risky(Docs.text(Docs.get(n.id))) })).sort((a, b) => a.name.localeCompare(b.name)), secret = Docs.notes().filter(d => d.crypt || d.sealed);
    if (!all.length) { StatusBar.msg(T("Không có ghi chú nào xuất được."), "warn"); return; }
    const dlg = mk("dialog", "qp nst-dlg", null, { "aria-label": T("Xuất ghi chú thành website") }), on = new Set(all.filter(n => !n.risk).map(n => n.id)), find = mk("input", "", null, { type: "search", placeholder: T("Tìm tên hoặc #tag…"), "aria-label": T("Tìm tên hoặc #tag…") }), title = mk("input", "", null, { type: "text", value: T("Ghi chú của tôi"), maxLength: 100, "aria-label": T("Tiêu đề website") }), list = mk("div", "nst-list"), count = mk("p", "rpv-status", null, { role: "status" }), save = button(T("⬇ Tải ZIP"), () => go());
    save.className = "main";
    const shown = () => { const q = find.value.trim(); return all.filter(n => !q || (q.startsWith("#") ? [...n.tags].some(t => t.startsWith(q.slice(1).toLowerCase())) : NoteScan.find(n.name, q).n)); };
    const sum = () => { count.textContent = T("{n} / {all} ghi chú được chọn.", { n: I18n.num(on.size), all: I18n.num(all.length) }) + (secret.length ? " " + T("{n} ghi chú có mật khẩu không đưa vào.", { n: I18n.num(secret.length) }) : ""); save.disabled = !on.size; };
    const draw = () => { list.replaceChildren(); PowerUi.appendSliced(list, shown(), n => { const l = mk("label", "chk"), c = mk("input", "", null, { type: "checkbox", checked: on.has(n.id) }); c.onchange = () => { if (c.checked) on.add(n.id); else on.delete(n.id); sum(); }; l.append(c, " " + n.name + (n.risk ? " — ⚠ " + T("có vẻ chứa mật khẩu / token") : "")); return l; }, list); sum(); };
    const each = fn => () => { shown().forEach(n => fn(n.id)); draw(); };
    find.oninput = Dom.debounce(draw, 150);
    const row = mk("div", "rpv-head"), foot = mk("div", "rpv-foot");
    row.append(find, button(T("Chọn hết"), each(id => on.add(id))), button(T("Bỏ chọn"), each(id => on.delete(id))));
    foot.append(title, save, button(T("Huỷ"), () => dlg.close()));
    dlg.append(mk("b", "", T("Xuất ghi chú thành website")), mk("p", "muted", T("Trang HTML tĩnh, mở được khi không có mạng, không có script. Liên kết tới ghi chú không được chọn sẽ bị thay bằng chữ trung tính.")), row, list, count, foot);
    dlg.addEventListener("close", () => dlg.remove());
    async function go() {
      const pick = all.filter(n => on.has(n.id)).map(n => Docs.get(n.id)).filter(d => d && !d.crypt && !d.sealed).map(d => ({ id: d.id, name: d.name, text: Docs.text(d), code: NoteIndex.isCode(d) || ["JSON", "XML", "CSV"].includes(Docs.effectiveLang(d)) }));
      dlg.close();
      const r = NoteSitePure.build(pick, (id, k) => NoteLinks.resolve(Docs.get(id), k), { title: title.value.trim() || T("Ghi chú của tôi"), menu: T("Mục lục"), missing: T("Liên kết thiếu"), left: n => T("{n} liên kết tới ghi chú không có trong bản xuất.", { n }), lost: T("(ghi chú không kèm theo)"), none: T("chưa có"), lang: I18n.lang });
      const enc = new TextEncoder(), told = Docs.notes().filter(d => !pick.some(x => x.id === d.id) && d.name.length > 3 && r.files.some(f => f.text.includes(d.name) || f.text.includes(NoteSitePure.esc(d.name)))).length;
      Dom.download(await Zip.create(r.files.map(f => ({ name: f.name, data: enc.encode(f.text) }))), "notes-site-" + DailyNote.iso(new Date()) + ".zip", "application/zip");
      StatusBar.msg(T("⬇ Đã xuất {n} ghi chú · {m} liên kết thiếu · {k} liên kết tới ghi chú không kèm theo.", { n: I18n.num(pick.length), m: I18n.num(r.missing.length), k: I18n.num(r.left) }) + (told ? " " + T("⚠ Tên của {n} ghi chú không kèm theo vẫn xuất hiện trong nội dung người viết gõ tay — kiểm lại trước khi gửi.", { n: told }) : ""), told ? "warn" : "good");
    }
    document.body.append(dlg);
    draw();
    dlg.showModal();
  }
  return { dialog, risky };
})();
