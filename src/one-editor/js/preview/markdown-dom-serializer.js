// Converts an edited Markdown preview DOM (.pv-md) back to clean Markdown, preserving One Editor's extended features (fenced diagrams, task checkboxes, <u>, <sub>, <sup>, <mark>, colored <span>, <details>, aligned <div>, footnotes).
const MdDomToMd = (() => {
  let service = null;
  const SOFT = "\u2063";
  const fenceFor = (text, ch = "`") => ch.repeat(Math.max(3, ...(String(text).match(ch === "~" ? /~+/g : /`+/g) || []).map(m => m.length + 1)));
  // A soft break (SOFT) starts a source line too, so block markers after it need escaping as well.
  const LINE_MARK = new RegExp(`(^|${SOFT})(#{1,6}[ \\t]|>|[-+*][ \\t]|=+[ \\t]*(?=${SOFT}|$)|-+[ \\t]*(?=${SOFT}|$))`, "g");
  const LINE_NUM = new RegExp(`(^|${SOFT})(\\d+)([.)][ \\t])`, "g");
  // Only a "<" the renderer would act on: block HTML at a line start, comments, autolinks, the inline tags it renders.
  const LT = new RegExp(`(^|${SOFT})<(?=[A-Za-z/!?])|<(?=!--|\\/?(?:u|sub|sup|mark|span)\\b|(?:https?|ftp):|mailto:|[\\w.+-]+@)`, "gi");
  const word = c =>!!c && /[\p{L}\p{N}]/u.test(c);
  // Lighter than Turndown's escape: only marks that would change meaning (intraword _ and spaced * stay as typed).
  const escapeMd = str => str
    .replace(/\\(?=[!-/:-@[-`{-~])/g, "\\\\")
    .replace(/[*_]/g, (m, at, s) => (m === "_" ? word(s[at - 1]) && word(s[at + 1]) : /\s/.test(s[at - 1] ?? " ") && /\s/.test(s[at + 1] ?? " ")) ? m : "\\" + m)
    .replace(/`/g, "\\`")
    .replace(/\[(?=[^\]\n]*\][(\[:])/g, "\\[")
    .replace(LT, (_m, pre) => (pre ?? "") + "\\<")
    .replace(LINE_MARK, "$1\\$2")
    .replace(LINE_NUM, "$1$2\\$3");

  function make() {
    const s = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
    s.use(turndownPluginGfm.gfm);
    s.escape = escapeMd;

    s.addRule("diagramFigure", {
      filter: n => n.nodeName === "FIGURE" && n.classList?.contains("md-diagram") && n.dataset?.mdEngine,
      replacement: (_c, n) => {
        const code = n.dataset.mdCode || "", f = fenceFor(code, s.options.fence);
        return "\n\n" + f + n.dataset.mdEngine + "\n" + code + "\n" + f + "\n\n";
      },
    });

    s.addRule("fencedCode", {
      filter: n => n.nodeName === "PRE" && n.firstChild && n.firstChild.nodeName === "CODE",
      replacement: (_c, n) => {
        const code = n.firstChild, lang = code.dataset?.mdLang || (/(?:^|\s)(?:language|lang)-([\w#+-]+)/.exec(code.className || "") || [])[1] || "";
        const text = code.textContent.replace(/\n$/, ""), f = fenceFor(text, s.options.fence);
        return "\n\n" + f + lang + "\n" + text + "\n" + f + "\n\n";
      },
    });

    // "- item" / "1. item" (Turndown writes "-   item"); a blank line between items only for loose lists (items holding <p>).
    s.addRule("listItemCompact", {
      filter: "li",
      replacement: (content, n, o) => {
        const parent = n.parentNode, box = n.classList?.contains("task") ? n.querySelector("input[type='checkbox']") : null;
        let prefix = o.bulletListMarker + " ";
        if (parent?.nodeName === "OL") { const start = parent.getAttribute("start"); prefix = (start ? +start : 1) + [...parent.children].indexOf(n) + ". "; }
        const body = content.replace(/^[ \t\n]+/, "").replace(/\s+$/, "").replace(/\n/g, "\n" + " ".repeat(prefix.length));
        const loose = !!n.querySelector(":scope > p");
        return prefix + (box ? (box.checked ? "[x] " : "[ ] ") : "") + body + (n.nextElementSibling ? (loose ? "\n\n" : "\n") : "");
      },
    });

    s.addRule("noteLink", {
      filter: n => n.nodeName === "A" && n.dataset?.wiki !== undefined,
      replacement: (_c, n) => {
        const raw = n.dataset.wiki, bar = raw.search(/\\?\|/), target = bar < 0 ? raw : raw.slice(0, bar), old = bar < 0 ? raw : raw.slice(bar).replace(/^\\?\|/, ""), now = n.textContent.replace(/[[\]\s]+/g, " ").trim();
        return !now ? "" : now === old.trim() ? "[[" + raw + "]]" : "[[" + target + "|" + now + "]]";
      },
    });

    // A bare "|" in a cell would start another column.
    s.addRule("cellWithPipes", {
      filter: ["th", "td"],
      replacement: (content, n) => (n.parentNode.firstElementChild === n ? "| " : " ") + content.replace(/(\\*)\|/g, (m, b) => b.length % 2 ? m : b + "\\|") + " |",
    });

    s.addRule("skipTaskCheckbox", {
      filter: n => n.nodeName === "INPUT" && n.type === "checkbox",
      replacement: () => "",
    });

    s.addRule("footnoteRef", {
      filter: n => n.nodeName === "SUP" && n.classList?.contains("fn-ref"),
      replacement: (_c, n) => {
        const a = n.querySelector("a"), id = (a?.getAttribute("href") || "").replace(/^#fn-/, "") || n.textContent.replace(/^\[|\]$/g, "");
        return id ? "[^" + id + "]" : "";
      },
    });

    s.addRule("footnotesSection", {
      filter: n => n.nodeName === "SECTION" && n.classList?.contains("footnotes"),
      replacement: (_c, n) => {
        const items = [...n.querySelectorAll("ol > li")].map(li => {
          const id = (li.id || "").replace(/^fn-/, "") || "1";
          const txt = s.turndown(li.innerHTML).replace(/\n+/g, " ").trim();
          return "[^" + id + "]: " + txt;
        });
        return items.length ? "\n\n" + items.join("\n") + "\n" : "";
      },
    });

    s.addRule("inlineHtmlKeep", {
      filter: n => n.nodeName === "U" || n.nodeName === "SUB" || (n.nodeName === "SUP" && !n.classList?.contains("fn-ref")),
      replacement: (content, n) => {
        const tag = n.nodeName.toLowerCase();
        return content ? `<${tag}>${content}</${tag}>` : "";
      },
    });

    const safeStyleOf = n => {
      const raw = n.getAttribute("style") || "";
      if (!raw) return "";
      return typeof MdInline !== "undefined" && MdInline.safeStyle ? MdInline.safeStyle(raw) : "";
    };

    s.addRule("markKeep", {
      filter: n => n.nodeName === "MARK",
      replacement: (content, n) => {
        const st = safeStyleOf(n);
        return content ? (st ? `<mark style="${st}">${content}</mark>` : `<mark>${content}</mark>`) : "";
      },
    });

    s.addRule("coloredSpanKeep", {
      filter: n => n.nodeName === "SPAN" && !!safeStyleOf(n),
      replacement: (content, n) => {
        const st = safeStyleOf(n);
        return content && st ? `<span style="${st}">${content}</span>` : content;
      },
    });

    s.addRule("detailsBlock", {
      filter: n => n.nodeName === "DETAILS",
      replacement: (_c, n) => {
        const sum = n.querySelector(":scope > summary");
        const sumMd = sum ? s.turndown(sum.innerHTML).trim() : "";
        const clone = n.cloneNode(true);
        clone.querySelector(":scope > summary")?.remove();
        const bodyMd = s.turndown(clone.innerHTML).trim();
        return `\n\n<details>\n${sum ? `<summary>${sumMd}</summary>\n\n` : ""}${bodyMd}\n</details>\n\n`;
      },
    });

    s.addRule("alignedDiv", {
      filter: n => n.nodeName === "DIV" && (n.getAttribute("align") || n.style?.textAlign),
      replacement: (content, n) => {
        const al = n.getAttribute("align") || n.style.textAlign;
        if (!["left", "center", "right"].includes(al)) return "\n\n" + content + "\n\n";
        return `\n\n<div align="${al}">\n${content.trim()}\n</div>\n\n`;
      },
    });

    return s;
  }

  function convert(rootEl) {
    const md = (service ??= make()).turndown(rootEl);
    return md.replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "") + "\n";
  }

  // Marker style of the original Markdown so a re-serialized block keeps "*" bullets, "_em_", "__strong__", "~~~" fences.
  function styleOf(md) {
    const t = String(md || ""), b = /^[ \t]*([-*+])[ \t]/m.exec(t);
    return {
      bullet: b ? b[1] : "-",
      em: /(^|[^\w_])_[^_\s]/.test(t) && !/(^|[^\w*])\*[^*\s]/.test(t) ? "_" : "*",
      strong: /__[^_\s]/.test(t) && !/\*\*[^*\s]/.test(t) ? "__" : "**",
      fence: /^[ \t]*~~~/m.test(t) && !/^[ \t]*```/m.test(t) ? "~" : "`",
    };
  }

  // One top-level preview block (the element itself, not just its children) → Markdown; soft line breaks stay line breaks.
  function block(el, style = {}) {
    const s = (service ??= make()), wrap = document.createElement("div"), c = el.cloneNode(true);
    wrap.append(c);
    c.querySelectorAll?.("th, td").forEach(x => { const al = x.style.textAlign; if (al && !x.getAttribute("align")) x.setAttribute("align", al); });
    const walk = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) if (!t.parentElement.closest("pre, code") && t.data.includes("\n")) t.data = t.data.replace(/[ \t]*\n[ \t]*/g, SOFT);
    Object.assign(s.options, { bulletListMarker: style.bullet || "-", emDelimiter: style.em || "*", strongDelimiter: style.strong || "**", fence: style.fence || "`" });
    try { return s.turndown(wrap).split(SOFT).join("\n").replace(/\n{3,}/g, "\n\n").trim(); }
    finally { Object.assign(s.options, { bulletListMarker: "-", emDelimiter: "*", strongDelimiter: "**", fence: "`" }); }
  }

  return { convert, block, styleOf };
})();
