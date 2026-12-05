// HTML preview edit mode: the iframe gets a script-free copy (scripts → placeholders, on* / srcdoc / javascript: attributes parked as data-oe-x-*), and edits come back per top-level body element so untouched markup stays byte-for-byte.
const HtmlEditSession = (() => {
  const SCRIPT = "scr" + "ipt", PARK = "data-oe-x-";
  const STRIP_SCRIPTS = new RegExp("<" + SCRIPT + "\\b[^>]*>[\\s\\S]*?<\\/" + SCRIPT + "\\s*>", "gi");
  const ON_ATTR = /\s(?:on[a-z]+|srcdoc)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, JS_URL = /^\s*(?:javascript|vbscript):/i;
  const URL_ATTRS = new Set(["href", "src", "action", "formaction", "data", "xlink:href"]);

  // pre | body inner | post; without <body> the body is what follows </head> (or <html>) up to </html>, and `bare` asks for a synthetic <body>.
  function split(src) {
    const tags = outerTags(src), find = (close, name) => tags.filter(m => !!m[1] === close && m[2].toLowerCase() === name);
    const open = find(false, "body")[0];
    if (open) {
      const start = open.index + open[0].length, close = find(true, "body").filter(m => m.index >= start).pop(), end = close ? close.index : src.length;
      return { pre: src.slice(0, start), body: src.slice(start, end), post: src.slice(end), bare: false };
    }
    const head = find(true, "head")[0], html = find(false, "html")[0], start = head ? head.index + head[0].length : html ? html.index + html[0].length : 0;
    const closeHtml = find(true, "html").filter(m => m.index >= start).pop(), end = closeHtml ? closeHtml.index : src.length;
    return { pre: src.slice(0, start), body: src.slice(start, end), post: src.slice(end), bare: true };
  }

  // <html> / <head> / <body> tags outside comments and raw-text elements (a "<body>" inside a script or comment is not one).
  function outerTags(src) {
    const ANY = /<(\/?)([a-z][^\s/>]*)(?:[^>"']|"[^"]*"|'[^']*')*>/iy, RAW = /^(?:script|style|textarea|title|xmp)$/i, out = [], low = src.toLowerCase();
    for (let i = src.indexOf("<"); i >= 0; i = src.indexOf("<", i + 1)) {
      if (src.startsWith("<!--", i)) { const e = src.indexOf("-->", i + 4); if (e < 0) break; i = e + 2; continue; }
      ANY.lastIndex = i;
      const m = ANY.exec(src);
      if (!m) continue;
      i += m[0].length - 1;
      if (/^(?:body|head|html)$/i.test(m[2])) out.push(m);
      else if (!m[1] && RAW.test(m[2])) { const e = low.indexOf("</" + m[2].toLowerCase(), i); if (e < 0) break; i = e; }
    }
    return out;
  }

  // Shown but never written back (head, <body> tag, after </body>): just drop scripts and handler attributes.
  const cleanOuter = html => html.replace(STRIP_SCRIPTS, "").replace(/<[^>]+>/g, tag => tag.replace(ON_ATTR, ""));

  function park(root, stash) {
    for (const sc of [...root.querySelectorAll(SCRIPT)]) {
      const t = document.createElement("template");
      t.setAttribute("data-oe-s", String(stash.length));
      if (sc.hasAttribute("data-oe-k")) t.setAttribute("data-oe-k", sc.getAttribute("data-oe-k"));
      sc.removeAttribute("data-oe-k");
      stash.push(sc.outerHTML);
      sc.replaceWith(t);
    }
    for (const el of root.querySelectorAll("*")) for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase(), anim = /^(?:set|animate)$/i.test(el.localName) && n === "attributename" && /^(?:on|href|xlink:href)/i.test(a.value);
      if (n.startsWith("on") || n === "srcdoc" || anim || (URL_ATTRS.has(n) && JS_URL.test(a.value))) { el.removeAttribute(a.name); el.setAttribute(PARK + n, a.value); }
    }
  }

  function unpark(root, stash) {
    for (const t of [...root.querySelectorAll("template[data-oe-s]")]) {
      const back = document.createElement("template");
      back.innerHTML = stash[+t.getAttribute("data-oe-s")] ?? "";
      t.replaceWith(...back.content.childNodes);
    }
    for (const el of root.querySelectorAll("*")) for (const a of [...el.attributes]) {
      if (a.name === "data-oe-k") el.removeAttribute(a.name);
      else if (a.name.startsWith(PARK)) { el.removeAttribute(a.name); el.setAttribute(a.name.slice(PARK.length), a.value); }
    }
  }

  const serialize = node => { const t = document.createElement("template"); t.content.append(node.cloneNode(true)); return t; };
  const textOf = node => serialize(node).innerHTML.trim();
  // Top-level nodes that map to spans: elements and non-blank text runs.
  const significant = root => [...root.childNodes].filter(n => n.nodeType === 1 || (n.nodeType === 3 && n.data.trim()));
  const elKs = isText => isText.flatMap((t, i) => t ? [] : [i]);

  // Source → { html for the iframe (synthetic <body> when the page has none), st (session state) }.
  function build(src) {
    const parts = split(src), { items, loose } = BlockSplice.htmlSpans(parts.body);
    let stamped = parts.body;
    for (let i = items.length - 1; i >= 0; i--) { if (items[i].text) continue; const at = items[i].from + 1 + items[i].tag.length; stamped = stamped.slice(0, at) + ` data-oe-k="${i}"` + stamped.slice(at); }
    const tpl = document.createElement("template"), stash = [];
    tpl.innerHTML = stamped;
    park(tpl.content, stash);
    const tops = significant(tpl.content), isText = items.map(x => !!x.text);
    const block = !loose && tops.length === items.length && tops.every((n, i) => isText[i] ? n.nodeType === 3 : n.getAttribute("data-oe-k") === String(i));
    const st = { src, parts, stash, block, isText, spans: items.map(x => [x.from, x.to]), snaps: block ? tops.map(n => n.nodeType === 3 ? textOf(n) : n.outerHTML) : [] };
    const body = tpl.innerHTML;
    return { st, html: cleanOuter(parts.pre) + (parts.bare ? "<body>" + body + "</body>" : body) + cleanOuter(parts.post) };
  }

  // The iframe's own parse must give the same top-level elements, else edits fall back to replacing the whole body.
  function checkReady(st, ks) {
    const want = elKs(st.isText);
    if (!st.block || (ks.length === want.length && ks.every((k, i) => k === want[i]))) return false;
    st.block = false;
    return true;
  }

  // Edited iframe body → { text: new source, ks: data-oe-k to restamp on the iframe's top-level elements (null = none) }.
  function apply(st, bodyHtml) {
    const tpl = document.createElement("template"), body = st.parts.body;
    tpl.innerHTML = bodyHtml;
    const whole = extra => { unpark(tpl.content, st.stash); return finish(st, /^\s*/.exec(body)[0] + tpl.innerHTML.trim() + /\s*$/.exec(body)[0], null, extra); };
    if (!st.block) return whole();
    const entries = [], els = [];
    let next = 0;
    for (const node of significant(tpl.content)) {
      if (node.nodeType === 3) {
        // A text run has no stamp: it is the text span right after the previous kept block, if that span is text.
        const k = st.isText[next] ? next : -1, txt = textOf(node);
        if (k >= 0) next = k + 1;
        entries.push({ k, same: k >= 0 && txt === st.snaps[k], get: () => txt });
        els.push(null);
        continue;
      }
      const k = node.hasAttribute("data-oe-k") ? +node.getAttribute("data-oe-k") : -1;
      if (k >= 0) next = k + 1;
      entries.push({ k, same: k >= 0 && node.outerHTML === st.snaps[k], get: () => { const t = serialize(node); unpark(t.content, st.stash); return t.innerHTML; } });
      els.push(node);
    }
    // New inline content beside a text run (Ctrl+B mid-sentence) would land on its own line ⇒ whole-body writes from now on.
    if (entries.some((e, i) => e.k < 0 && (!els[i] || els[i - 1] === null || els[i + 1] === null))) return whole({ block: false });
    const res = BlockSplice.patch(body, st.spans, entries, "\n"), ks = [], snaps = [];
    els.forEach((el, i) => { if (!el) { snaps[i] = entries[i].get(); return; } el.setAttribute("data-oe-k", String(i)); ks.push(i); snaps[i] = el.outerHTML; });
    return finish(st, res.text, ks, { spans: res.spans, snaps, isText: els.map(el => !el) });
  }

  // save() only after the source accepted the text, so a refused push leaves the session on the old source.
  function finish(st, body, ks, extra = {}) {
    const text = st.parts.pre + body + st.parts.post;
    return { text, ks, save: () => { Object.assign(st, extra); st.parts.body = body; st.src = text; } };
  }

  return { build, apply, checkReady };
})();
