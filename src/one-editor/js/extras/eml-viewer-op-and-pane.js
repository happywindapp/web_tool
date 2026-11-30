// "eml" op: a .eml tab → headers + plain text (text); pane: header table, HTML in a sandboxed iframe (no script, external images / links off, cid: images inline) or plain text, attachments (⬇, ⇢ tab when text).
const EmlOp = (() => {
  const OP = "eml", MAX = 50 * 1048576;
  const clean = o => ({ show: o?.show === "text" ? "text" : "html" });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const DROP = "script,iframe,frame,frameset,object,embed,applet,meta,link,base,noscript,template,portal";

  // HTML → { html, blocked }: no script / active content / on* handlers / links; cid: images → data: URLs; other remote images, srcset, CSS url() removed (the iframe CSP blocks them anyway).
  function sanitize(html, atts) {
    const cid = new Map(atts.filter(a => a.cid && /^image\//.test(a.mime)).map(a => [a.cid.toLowerCase(), "data:" + a.mime + ";base64," + a.b64]));
    const doc = new DOMParser().parseFromString(html, "text/html");
    let blocked = 0;
    const css = s => s.replace(/url\(\s*(['"]?)(?!data:)[^)]*\1\s*\)/gi, () => { blocked++; return "none"; }).replace(/@import[^;]+;?/gi, "");
    doc.querySelectorAll(DROP).forEach(e => e.remove());
    doc.querySelectorAll("style").forEach(s => { s.textContent = css(s.textContent); });
    for (const e of doc.querySelectorAll("*")) {
      for (const a of [...e.attributes]) {
        const n = a.name.toLowerCase(), val = a.value.trim();
        if (n.startsWith("on") || n === "srcset" || n === "formaction" || n === "action" || n === "background" || n === "ping" || n === "poster") { if (n === "srcset" || n === "background" || n === "poster") blocked++; e.removeAttribute(a.name); }
        else if (n === "href" || n === "xlink:href") { e.removeAttribute(a.name); if (!e.title) e.title = val; }
        else if (n === "src") { const m = /^cid:(.+)$/i.exec(val), u = m && cid.get(m[1].toLowerCase()); if (u) e.setAttribute("src", u); else if (!/^data:image\//i.test(val)) { e.removeAttribute("src"); e.setAttribute("alt", e.getAttribute("alt") || "[image]"); blocked++; } }
        else if (n === "style") e.setAttribute("style", css(val));
      }
    }
    return { html: "<!doctype html>" + doc.documentElement.outerHTML, blocked };
  }

  // Hidden from the list only when shown in the HTML: an image whose cid the HTML uses; other inline parts (PDF, .ics, unused images) stay listed.
  const listed = (m, a) => !(a.cid && /^image\//i.test(a.mime) && m.html != null && m.html.toLowerCase().includes("cid:" + a.cid.toLowerCase()));
  function run(t, c) {
    if (t.length > MAX) throw warn(T("File quá {mb} MB.", { mb: MAX / 1048576 }));
    let m;
    try { m = EmlMime.parse(t); } catch (e) { throw warn(e.code === "notEml" ? T("Không phải email .eml — cần dòng header From / Subject / MIME-Version ở đầu. (.msg của Outlook chưa hỗ trợ: lưu lại thành .eml.)") : e.message); }
    const body = m.text ?? (m.html != null ? HtmlText.convert(new DOMParser().parseFromString(m.html, "text/html")) : "");
    const head = [["From", m.from], ["To", m.to], ["Cc", m.cc], ["Date", m.date], ["Subject", m.subject]].filter(([, x]) => x).map(([k, x]) => k + ": " + x);
    const att = m.attachments.filter(a => listed(m, a)).map(a => "- " + a.name + " (" + a.mime + ", " + HarModel.size(a.size) + ")");
    const text = head.join("\n") + "\n\n" + body.replace(/\s+$/, "") + "\n" + (att.length ? "\n" + T("Đính kèm:") + "\n" + att.join("\n") + "\n" : "");
    const notes = [T("Email: {n} đính kèm · {html}", { n: I18n.num(att.length), html: m.html != null ? "HTML + text" : "text" })];
    if (m.notes.includes("partsCut")) notes.push(T("Email quá nhiều phần — chỉ đọc 500 phần đầu."));
    if (m.notes.includes("badBase64")) notes.push(T("Có phần base64 bị hỏng / cắt cụt — chỉ giải được phần còn đọc được (đính kèm có thể thiếu)."));
    if (m.notes.includes("badCharset")) notes.push(T("Bảng mã {cs} trình duyệt không hỗ trợ — đã đọc như UTF-8 (chữ có dấu có thể sai).", { cs: m.charsets.join(", ") }));
    return { text, notes, tone: m.notes.includes("badBase64") || m.notes.includes("badCharset") ? "warn" : undefined, view: { kind: "eml", srcId: c.id, m, plain: body, o: opts(c.id) } };
  }
  const save = (srcId, o) => PowerUi.saveOpts(srcId, OP, clean(o));
  return { run, save, sanitize, opts, listed };
})();

const PvEml = {
  create(p) {
    const { mk, button } = PowerUi;
    const htmlB = button("", () => pick("html")), textB = button("", () => pick("text"));
    const v = { el: mk("div", "pv-eml"), tools: [htmlB, textB], last: null };
    const head = mk("table", "rx-tab har-kv eml-head"), note = mk("div", "sql-info"), body = mk("div", "eml-body"), atts = mk("div", "eml-atts");
    v.el.append(head, note, body, atts);
    function pick(show) { if (!v.last) return; v.last.o = { show }; EmlOp.save(v.last.srcId, v.last.o); render(); }

    function render() {
      const d = v.last, m = d.m, show = m.html == null ? "text" : m.text == null ? "html" : d.o.show;
      p.type.textContent = T("Email · {n} đính kèm", { n: I18n.num(m.attachments.filter(a => EmlOp.listed(m, a)).length) });
      htmlB.disabled = m.html == null; textB.disabled = m.text == null && m.html == null;
      htmlB.setAttribute("aria-pressed", show === "html"); textB.setAttribute("aria-pressed", show === "text");
      head.replaceChildren(...[["From", m.from], ["To", m.to], ["Cc", m.cc], ["Date", m.date], ["Subject", m.subject]].filter(([, x]) => x).map(([k, x]) => { const tr = mk("tr"); tr.append(mk("th", "", k), mk("td", "", x)); return tr; }));
      if (show === "html") {
        const s = EmlOp.sanitize(m.html, m.attachments), frame = mk("iframe", "eml-frame");
        frame.setAttribute("sandbox", "");
        frame.setAttribute("referrerpolicy", "no-referrer");
        frame.title = m.subject || "email";
        frame.srcdoc = s.html.replace(/<head>/i, "<head><meta charset=\"utf-8\"><style>body{font:14px/1.5 system-ui,Arial,sans-serif;margin:12px;color:#111;background:#fff}img{max-width:100%;height:auto}</style>");
        body.replaceChildren(frame);
        note.textContent = T("HTML chạy trong sandbox: không script, không tải ảnh / CSS ngoài, link tắt (rê chuột để xem địa chỉ).") + (s.blocked ? " " + T("Đã chặn {n} ảnh / tài nguyên ngoài.", { n: I18n.num(s.blocked) }) : "");
      } else {
        body.replaceChildren(mk("pre", "har-pre eml-text", d.plain));
        note.textContent = "";
      }
      const list = m.attachments.filter(a => EmlOp.listed(m, a));
      atts.replaceChildren(...(list.length ? [mk("h5", "", T("Đính kèm ({n})", { n: I18n.num(list.length) }))] : []), ...list.map(a => {
        const row = mk("div", "eml-att");
        row.append(mk("span", "eml-name", a.name), mk("span", "eml-meta", a.mime + " · " + HarModel.size(a.size)),
          button(T("⬇ Tải"), () => Dom.download(EmlMime.b64(a.b64).bytes, a.name, a.mime || "application/octet-stream")),
          ...(a.text != null ? [button(T("⇢ Mở thành tab"), () => Views.open(Docs.create({ kind: "temp", name: a.name, lang: "", text: a.text }), Views.other(Views.where(p.doc)), true))] : []));
        return row;
      }));
    }
    v.labels = () => {
      htmlB.textContent = "HTML"; htmlB.title = T("Xem bản HTML (sandbox, chặn ảnh ngoài)");
      textB.textContent = T("Văn bản"); textB.title = T("Xem bản text/plain");
      if (v.last) render();
    };
    v.show = d => { v.last = d; render(); return true; };
    return v;
  },
};
