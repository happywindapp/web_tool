// Markdown tree (MdRender.parse) → Word document parts for Zip.create, pure. Pictures and drawn diagrams come ready in o.pics; whatever cannot be shown keeps its text and is listed in the report.
const DocxWrite = (() => {
  const P = DocxParts, esc = P.esc, EMU = 9525, BLOCK = /^(?:h[1-6]|p|blockquote|ul|ol|pre|hr|table|details|summary|div|section|diagram)$/, VI = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i;
  const plain = nodes => (nodes || []).map(n => typeof n === "string" ? n : n.t === "br" ? " " : n.t === "img" ? n.a?.alt || "" : plain(n.c)).join("");
  const isBlock = n => !!n && typeof n === "object" && BLOCK.test(n.t);

  // Order of w:pPr children in the schema.
  function para(p, runs) {
    const ppr = (p.style ? `<w:pStyle w:val="${p.style}"/>` : "") + (p.keep ? "<w:keepNext/>" : "") + (p.num ? `<w:numPr><w:ilvl w:val="${p.num.level}"/><w:numId w:val="${p.num.id}"/></w:numPr>` : "")
      + (p.rule ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="94A3B8"/></w:pBdr>' : "") + (p.after !== undefined ? `<w:spacing w:after="${p.after}"/>` : "") + (p.left || p.hang ? `<w:ind w:left="${p.left || 0}"${p.hang ? ` w:hanging="${p.hang}"` : ""}/>` : "") + (p.jc ? `<w:jc w:val="${p.jc}"/>` : "");
    return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${runs}</w:p>`;
  }

  // Order of w:rPr children in the schema. f: { link, code, b, i, s, u, color, bg, mark, v }
  function rpr(f) {
    const x = (f.link ? '<w:rStyle w:val="Hyperlink"/>' : f.code ? '<w:rStyle w:val="CodeText"/>' : "") + (f.link && f.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : "") + (f.b ? "<w:b/><w:bCs/>" : "") + (f.i ? "<w:i/><w:iCs/>" : "") + (f.s ? "<w:strike/>" : "")
      + (f.color ? `<w:color w:val="${f.color}"/>` : "") + (f.mark && !f.bg ? '<w:highlight w:val="yellow"/>' : "") + (f.u ? '<w:u w:val="single"/>' : "") + (f.bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${f.bg}"/>` : "") + (f.v ? `<w:vertAlign w:val="${f.v}"/>` : "");
    return x ? `<w:rPr>${x}</w:rPr>` : "";
  }
  // Tabs and line breaks are elements of their own.
  const run = (s, f = {}) => s ? `<w:r>${rpr(f)}${s.split(/(\t|\n)/).map(x => x === "\t" ? "<w:tab/>" : x === "\n" ? "<w:br/>" : x ? `<w:t xml:space="preserve">${esc(x)}</w:t>` : "").join("")}</w:r>` : "";

  function hexColor(v, named) {
    let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (m) return (m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]).toUpperCase();
    m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(v);
    if (m) return m.slice(1).map(n => Math.min(255, +n).toString(16).padStart(2, "0")).join("").toUpperCase();
    return named?.(v) || "";
  }

  // o: { title, date, font, size, paper, toc, pages, pics: Map(node → { data, type, w, h } | { error }), named(colour) → RRGGBB, labels: { toc, diagram(engine, why) } }
  function build(tree, o) {
    const main = P.rels(), noteRels = P.rels(), media = [], notes = [], noteOf = new Map(), defs = new Map(), starts = [], anchors = new Map(), heads = [], headOf = new Map(), page = P.area(o.paper);
    const report = { failed: [], network: 0, pictures: 0, diagrams: 0, noToc: false };
    let ids = 0, bookmarks = 0;

    (function scan(list) {
      for (const n of list || []) {
        if (!n || typeof n !== "object") continue;
        if (/^h[1-6]$/.test(n.t)) { const h = { level: +n.t[1], text: plain(n.c).trim(), name: "_h" + (heads.length + 1) }; heads.push(h); headOf.set(n, h); if (n.slug) anchors.set(n.slug, h.name); }
        if (n.t === "section" && n.a?.class === "footnotes") for (const li of n.c.find(x => x.t === "ol")?.c || []) defs.set(li.a.id.slice(3), li.c);
        else scan(n.c);
      }
    })(tree);

    function picture(n, pic, alt, ctx) {
      const max = Math.max(8, (page.w - (ctx.left || 0)) / 15), k = Math.min(1, max / pic.w, (page.h / 15 - 60) / pic.h), cx = Math.max(1, Math.round(pic.w * k * EMU)), cy = Math.max(1, Math.round(pic.h * k * EMU)), id = ++ids, name = "image" + (media.length + 1) + "." + pic.type;
      media.push({ name: "word/media/" + name, data: pic.data });
      const rid = (ctx.note ? noteRels : main).add("image", "media/" + name);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${esc(alt || "")}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${P.OOX}drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }

    // A Word footnote sits in one place: the second mention of the same note is a cross-reference to the first.
    function footnote(id, f, ctx) {
      if (ctx.note || !defs.has(id)) return run("[" + id + "]", { ...f, v: "superscript" });
      if (noteOf.has(id)) { const k = noteOf.get(id); return P.field(`NOTEREF _fn${k} \\f \\h`, `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:t>${k}</w:t></w:r>`); }
      const k = noteOf.size + 1, b = ++bookmarks;
      noteOf.set(id, k);
      notes[k - 1] = `<w:footnote w:id="${k}">${para({ style: "FootnoteText" }, '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>' + run(" ") + inline(defs.get(id), {}, { note: true }))}</w:footnote>`;
      return `<w:bookmarkStart w:id="${b}" w:name="_fn${k}"/><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${k}"/></w:r><w:bookmarkEnd w:id="${b}"/>`;
    }

    function link(n, f, ctx) {
      const href = n.a?.href || "", web = /^(?:https?:\/\/|mailto:)/i.test(href), to = !web && !ctx.note && href.startsWith("#") && (anchors.get(href.slice(1)) || anchors.get(safeDecode(href.slice(1)))), kids = inline(n.c, web || to ? { ...f, link: true } : f, ctx);
      if (typeof n.c?.[0] === "string" && n.c[0].startsWith("🖼 ")) { report.network++; report.failed.push({ what: n.c[0].slice(3), why: "network" }); }
      if (web) return `<w:hyperlink r:id="${(ctx.note ? noteRels : main).add("hyperlink", href, true)}" w:history="1">${kids}</w:hyperlink>`;
      return to ? `<w:hyperlink w:anchor="${to}" w:history="1">${kids}</w:hyperlink>` : kids;
    }
    const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };

    function styled(n, f) {
      const x = { ...f };
      for (const part of (n.a?.style || "").split(";")) {
        const [k, v] = part.split(/:(.*)/).map(y => y?.trim()), c = v && hexColor(v, o.named);
        if (c && k === "color") x.color = c; else if (c && k === "background-color") x.bg = c;
      }
      if (n.t === "mark") x.mark = true;
      return x;
    }

    function inline(nodes, f = {}, ctx = {}) {
      return (nodes || []).map(n => {
        if (typeof n === "string") return run(n.replace(/\n/g, " ").replace(/<br\s*\/?>/gi, "\n"), f);
        switch (n.t) {
          case "strong": return inline(n.c, { ...f, b: true }, ctx);
          case "em": return inline(n.c, { ...f, i: true }, ctx);
          case "del": return inline(n.c, { ...f, s: true }, ctx);
          case "u": return inline(n.c, { ...f, u: true }, ctx);
          case "sub": return inline(n.c, { ...f, v: "subscript" }, ctx);
          case "sup": return n.a?.class === "fn-ref" ? footnote(n.c[0].a.href.slice(4), f, ctx) : inline(n.c, { ...f, v: "superscript" }, ctx);
          case "mark": case "span": return inline(n.c, styled(n, f), ctx);
          case "code": return run(ctx.cell ? n.c.join("").replace(/\\\|/g, "|") : n.c.join(""), { ...f, code: true });
          case "br": return "<w:r><w:br/></w:r>";
          case "input": return run("checked" in (n.a || {}) ? "☑" : "☐", f);
          case "a": return link(n, f, ctx);
          case "img": {
            const pic = o.pics?.get(n);
            if (pic?.data) { report.pictures++; return picture(n, pic, n.a.alt, ctx); }
            report.failed.push({ what: n.a.alt || "", why: pic?.error || "image" });
            return run("🖼 " + (n.a.alt || ""), f);
          }
          default: return n.c ? inline(n.c, f, ctx) : "";
        }
      }).join("");
    }

    const line = (ctx, x = {}) => ({ style: ctx.quote ? "Quote" : undefined, left: ctx.left || 0, jc: ctx.jc, ...x });
    const gap = () => para({ style: "Gap" }, "");

    function table(n, ctx) {
      const rows = n.c.flatMap(part => part.c.map(tr => ({ head: part.t === "thead", tr }))), cols = rows[0].tr.c.length, width = page.w - (ctx.left || 0);
      // Widths follow the text (a column's longest cell, longest word at least) and the pictures (up to half the page), then fit the page.
      const pic = c => Math.min(width / 2, pictures(c).reduce((m, x) => Math.max(m, (o.pics?.get(x)?.w || 0) * 15 + 216), 0));
      const want = Array.from({ length: cols }, (_, c) => rows.reduce((m, r) => { const t = plain(r.tr.c[c].c), word = t.split(/\s+/).reduce((a, w) => Math.max(a, w.length), 0); return Math.max(m, Math.min(t.length, 48), Math.min(word, 24)); }, 3) * o.size * 11.5 + 260).map((x, c) => Math.max(x, ...rows.map(r => pic(r.tr.c[c].c))));
      const sum = want.reduce((a, b) => a + b, 0), k = Math.min(1, width / sum), w = want.map(x => Math.floor(x * k)), total = w.reduce((a, b) => a + b, 0);
      const body = rows.map(({ head, tr }) => `<w:tr><w:trPr><w:cantSplit/>${head ? "<w:tblHeader/>" : ""}</w:trPr>${tr.c.map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="E2E8F0"/>' : ""}</w:tcPr>${para({ style: "TableText", jc: c.a?.align }, inline(c.c, head ? { b: true } : {}, { ...ctx, cell: true, left: page.w - w[i] + 216 }))}</w:tc>`).join("")}</w:tr>`).join("");
      return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${total}" w:type="dxa"/>${ctx.left ? `<w:tblInd w:w="${ctx.left}" w:type="dxa"/>` : ""}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${w.map(x => `<w:gridCol w:w="${x}"/>`).join("")}</w:tblGrid>${body}</w:tbl>` + gap();
    }

    const code = (text, ctx) => { const l = text.split("\n"); return l.map((s, i) => para({ style: "CodeBlock", left: ctx.left, after: i === l.length - 1 ? 160 : undefined }, run(s))).join(""); };

    function list(n, ctx) {
      const level = Math.min(8, ctx.level ?? 0), left = (ctx.left || 0) + 360, sub = { ...ctx, left, level: level + 1 };
      let id = 1;
      if (n.t === "ol") { starts.push({ level, start: Math.max(0, +(n.a?.start ?? 1)) }); id = starts.length + 1; }
      return n.c.map(li => {
        let kids = li.c || [];
        const task = kids[0]?.t === "input";
        // A loose task item holds its box outside the paragraph: put it back in front of the text.
        if (task && kids[2]?.t === "p") kids = [{ t: "p", c: [kids[0], ...kids[2].c] }, ...kids.slice(3)];
        else if (task) kids = [kids[0], ...kids.slice(2)];
        if (task) { const p = kids[0].t === "p" ? kids[0].c : kids; p.splice(1, 0, "\t"); }
        const first = { left, hang: 360, ...(task ? {} : { num: { level, id } }) };
        return flow(!kids.length || (isBlock(kids[0]) && kids[0].t !== "p") ? [{ t: "p", c: [] }, ...kids] : kids, sub, first);
      }).join("");
    }

    // Blocks in order; loose inline nodes between them make a paragraph of their own. first: paragraph settings of the opening paragraph (list item).
    function flow(nodes, ctx = {}, first = null) {
      const out = [];
      let loose = [];
      const text = c => { out.push(para(line(ctx, first || {}), inline(c, {}, ctx))); first = null; };
      const flush = () => { if (loose.some(n => typeof n !== "string" || n.trim())) text(loose); loose = []; };
      let before = "";
      for (const n of nodes || []) {
        if (!isBlock(n)) { loose.push(n); continue; }
        flush();
        if (before === "pre" && n.t === "pre") out.push(gap());
        before = n.t;
        if (/^h/.test(n.t) && n.t !== "hr") {
          const h = headOf.get(n), b = ++bookmarks;
          out.push(para(line(ctx, { style: "Heading" + n.t[1] }), `<w:bookmarkStart w:id="${b}" w:name="${h.name}"/>${inline(n.c, {}, ctx)}<w:bookmarkEnd w:id="${b}"/>`));
        } else if (n.t === "p") text(n.c);
        else if (n.t === "summary") out.push(para(line(ctx, { keep: true }), inline(n.c, { b: true }, ctx)));
        else if (n.t === "hr") out.push(para({ rule: true, left: ctx.left }, ""));
        else if (n.t === "blockquote") out.push(flow(n.c, { ...ctx, quote: true, left: (ctx.left || 0) + 280 }));
        else if (n.t === "ul" || n.t === "ol") out.push(list(n, ctx));
        else if (n.t === "pre") out.push(code(plain(n.c), ctx));
        else if (n.t === "table") out.push(table(n, ctx));
        else if (n.t === "div") out.push(flow(n.c, { ...ctx, jc: n.a?.align }));
        else if (n.t === "diagram") {
          const pic = o.pics?.get(n);
          if (pic?.data) { report.diagrams++; out.push(para(line(ctx), picture(n, pic, n.engine, ctx))); } else {
            const why = pic?.error || "";
            report.failed.push({ what: n.engine, line: n.line, why });
            out.push(para(line(ctx, { keep: true }), run(o.labels.diagram(n.engine, why), { i: true, color: "B91C1C" })), code(n.code, ctx));
          }
        } else if (n.t !== "section") out.push(flow(n.c, ctx));
      }
      flush();
      return out.join("");
    }

    let body = flow(tree);
    // Notes nobody refers to would vanish: they go to the end as text.
    const idle = [...defs].filter(([id]) => !noteOf.has(id));
    if (idle.length) body += para({ rule: true }, "") + idle.map(([id, c]) => para({}, run("[" + id + "] ") + inline(c))).join("");
    report.noToc = !!o.toc && !heads.some(h => h.level <= 3);
    if (o.toc && heads.length) {
      const items = heads.filter(h => h.level <= 3), entry = (h, runs) => `<w:hyperlink w:anchor="${h.name}" w:history="1">${runs}</w:hyperlink>`;
      const begin = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>', end = '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
      if (items.length) body = para({ style: "TOCHeading" }, run(o.labels.toc)) + items.map((h, i) => para({ style: "TOC" + h.level }, (i ? "" : begin) + entry(h, run(h.text)) + (i === items.length - 1 ? end : ""))).join("") + para({ rule: true }, "") + body;
    }

    const lang = VI.test(plain(tree)) ? "vi-VN" : "en-US", footerId = o.pages ? main.add("footer", "footer1.xml") : "";
    for (const [t, f] of [["styles", "styles.xml"], ["numbering", "numbering.xml"], ["settings", "settings.xml"], ["footnotes", "footnotes.xml"]]) main.add(t, f);
    const top = P.rels();
    top.add("officeDocument", "word/document.xml");
    top.add(P.OOX + "package/2006/relationships/metadata/core-properties", "docProps/core.xml");
    const files = [["_rels/.rels", top.xml()], ["word/document.xml", P.HEAD + `<w:document ${P.NS}><w:body>${body || "<w:p/>"}${P.section(o, footerId)}</w:body></w:document>`], ["word/styles.xml", P.styles({ ...o, lang })], ["word/numbering.xml", P.numbering(starts)],
      ["word/settings.xml", P.settings({ toc: o.toc && heads.some(h => h.level <= 3) })], ["word/footnotes.xml", P.footnotes(notes)], ...(o.pages ? [["word/footer1.xml", P.footer()]] : []), ["word/_rels/document.xml.rels", main.xml()], ...(noteRels.size ? [["word/_rels/footnotes.xml.rels", noteRels.xml()]] : []), ["docProps/core.xml", P.core(o.title, o.date)]];
    const enc = new TextEncoder();
    files.unshift(["[Content_Types].xml", P.contentTypes(files.map(f => f[0]))]);
    return { parts: [...files.map(([name, s]) => ({ name, data: enc.encode(s) })), ...media], report };
  }

  // Everything a page must draw before build(): pictures and diagrams, in reading order.
  function pictures(tree) { const out = []; (function walk(l) { for (const n of l || []) if (n && typeof n === "object") { if (n.t === "img" || n.t === "diagram") out.push(n); else walk(n.c); } })(tree); return out; }

  return { build, pictures, plain, hexColor };
})();
