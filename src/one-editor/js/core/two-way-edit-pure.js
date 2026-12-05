// Pure helpers for editing in View 2 and syncing back to View 1: minimal diff range, reverse op map, Markmap branch edits, diagram label edits, and JSON/XML tree edits.
const TwoWayEdit = (() => {
  const DATA_LANG = { JSON: "json", YAML: "yaml", XML: "xml", CSV: "csv", TSV: "tsv" };
  const escXml = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Smallest single replacement { from, to, insert } turning oldStr into newStr (preserves View 1 scroll & undo granularity).
  function minimalChange(oldStr, newStr) {
    const a = String(oldStr ?? ""), b = String(newStr ?? "");
    if (a === b) return null;
    const min = Math.min(a.length, b.length);
    let from = 0;
    while (from < min && a.charCodeAt(from) === b.charCodeAt(from)) from++;
    let endA = a.length, endB = b.length;
    while (endA > from && endB > from && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) { endA--; endB--; }
    const low = s => s >= 0xdc00 && s <= 0xdfff;
    if (from > 0 && (low(a.charCodeAt(from)) || low(b.charCodeAt(from)))) from--;
    if (endA < a.length && low(a.charCodeAt(endA))) { endA++; endB++; }
    return { from, to: endA, insert: b.slice(from, endB) };
  }

  // Maps a linked text output op back to how edits in View 2 translate to View 1; null = one-way op.
  function reverseSpec(opId, srcLang, outLang) {
    if (opId === "format" || opId === "minify") return { mode: "direct" };
    if (opId === "json-pretty") return { mode: "json-direct" };
    if (opId === "json-minify") return { mode: "json-pretty" };
    if (opId === "to-json" || opId === "to-yaml" || opId === "to-xml" || opId === "to-csv") {
      const to = DATA_LANG[srcLang], from = DATA_LANG[outLang] || opId.slice(3);
      return to && from ? { mode: "convert", from, to } : null;
    }
    if (opId === "toml-json") {
      if (srcLang === "JSON") return { mode: "toml-to-json" };
      if (srcLang === "TOML") return { mode: "json-to-toml" };
      return null;
    }
    if (opId === "html-to-md") return { mode: "md-to-html" };
    return null;
  }

  // Writing these back regenerates the whole source (comments, layout, number precision lost), so auto-sync starts off.
  const LOSSY = new Set(["minify", "to-json", "to-yaml", "to-xml", "to-csv", "toml-json", "html-to-md"]);
  const lossyReverse = opId => LOSSY.has(opId);

  const HEAD = /^( {0,3})(#{1,6})([ \t]+)(.+?)([ \t]*#*[ \t]*)$/, ITEM = /^([ \t]*)([-*+]|\d+[.)])([ \t]+(?:\[[ xX]\][ \t]+)?)(.+)$/;
  const blank = s => !s.trim(), width = s => /^[ \t]*/.exec(s)[0].replace(/\t/g, "    ").length;
  const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;

  // End (exclusive, trailing blank lines dropped) of the branch starting at line idx: a heading's section or an item's nested lines.
  function branchEnd(lines, idx) {
    const hm = HEAD.exec(lines[idx]), level = hm ? hm[2].length : 0, ind = width(lines[idx]);
    let j = idx + 1, fence = null;
    for (; j < lines.length; j++) {
      const s = lines[j], f = FENCE.exec(s);
      if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
      if (fence) continue;
      const h = HEAD.exec(s);
      if (hm ? h && h[2].length <= level : h || (!blank(s) && width(s) <= ind)) break;
    }
    while (j - 1 > idx && blank(lines[j - 1])) j--;
    return j;
  }

  // Edits the Markdown / indented-text branch behind a Markmap node (1-based lineNo): rename | addChild | addSibling | delete (whole branch).
  function editMarkmapLine(srcText, lineNo, action, value = "") {
    const lines = String(srcText ?? "").replace(/\r\n?/g, "\n").split("\n");
    const idx = (lineNo | 0) - 1;
    if (idx < 0 || idx >= lines.length) return null;
    const line = lines[idx], clean = String(value).replace(/\r?\n/g, " ").trim(), lead = /^[ \t]*/.exec(line)[0];
    const hm = HEAD.exec(line), lm = hm ? null : ITEM.exec(line), label = clean || "New node";

    if (action === "rename") {
      if (!clean) return null;
      lines[idx] = hm ? hm[1] + hm[2] + hm[3] + clean + (hm[5].includes("#") ? hm[5] : "") : lm ? lm[1] + lm[2] + lm[3] + clean : lead + clean;
    } else if (action === "addChild") {
      const child = hm ? "- " + label : lm ? lm[1] + " ".repeat(lm[2].length + 1) + "- " + label : lead + "  " + label, next = lines[idx + 1];
      lines.splice(idx + 1, 0, child, ...(hm && next !== undefined && !blank(next) && !ITEM.test(next) ? [""] : []));
    } else if (action === "addSibling") {
      const end = branchEnd(lines, idx), num = lm && /^\d+/.exec(lm[2]);
      const sib = hm ? hm[1] + hm[2] + " " + label : lm ? lm[1] + (num ? (+num[0] + 1) + lm[2].slice(num[0].length) : lm[2]) + " " + label : lead + label;
      if (hm) lines.splice(end, 0, "", sib, ...(lines[end] !== undefined && !blank(lines[end]) ? [""] : []));
      else lines.splice(end, 0, sib);
    } else if (action === "delete") {
      const end = branchEnd(lines, idx);
      lines.splice(idx, end - idx);
      if (idx > 0 && idx < lines.length && blank(lines[idx - 1]) && blank(lines[idx])) lines.splice(idx, 1);
    } else return null;
    return lines.join("\n");
  }

  // Occurrences of a label in DSL source: word-bounded, and "label-like" when it sits inside [] () {} "" || or after ":".
  function labelHits(src, txt) {
    const all = [], labels = [], wl = /^\w/.test(txt), wr = /\w$/.test(txt);
    for (let pos = src.indexOf(txt); pos >= 0; pos = src.indexOf(txt, pos + txt.length)) {
      const end = pos + txt.length;
      if ((wl && /\w/.test(src[pos - 1] || "")) || (wr && /\w/.test(src[end] || ""))) continue;
      all.push(pos);
      const before = src.slice(src.lastIndexOf("\n", pos - 1) + 1, pos).trimEnd().slice(-1);
      const nl = src.indexOf("\n", end), after = src.slice(end, nl < 0 ? src.length : nl).trimStart()[0] || "";
      // ">" only as a tag end (>text<) or Mermaid's asymmetric shape (>text]), never an arrow head ("-->").
      if ((/[[({"'|]/.test(before) && (/[\])}"'|]/.test(after) || !after)) || (before === ">" && /[\]<]/.test(after)) || (before === ":" && !after)) labels.push(pos);
    }
    return { all, labels };
  }

  // Updates a text label inside an SVG or diagram DSL source (nth = 0-based occurrence among matches).
  function replaceDiagramLabel(srcText, lang, oldLabel, newLabel, nth = 0) {
    const src = String(srcText ?? ""), oldTxt = String(oldLabel ?? ""), nextTxt = String(newLabel ?? "");
    if (!oldTxt || oldTxt === nextTxt) return { text: src, matched: false, count: 0 };
    if (lang === "XML" || lang === "SVG") {
      const target = escXml(oldTxt), repl = escXml(nextTxt);
      const re = /(<(?:text|tspan)\b[^>]*>)([\s\S]*?)(<\/(?:text|tspan)>)/gi;
      let count = 0, matched = false;
      const out = src.replace(re, (full, open, inner, close) => {
        if (inner.trim() !== target.trim()) return full;
        const hit = count++ === nth;
        if (!hit) return full;
        matched = true;
        return open + inner.replace(target.trim(), () => repl) + close;
      });
      if (matched) return { text: out, matched: true, count };
      // Text outside <text> (e.g. <foreignObject> HTML): only between tags, never inside attributes or tag names.
      const t = target.trim(), labels = labelHits(src, t).all.filter(pos => />\s*$/.test(src.slice(Math.max(0, pos - 64), pos)) && /^\s*</.test(src.slice(pos + t.length, pos + t.length + 64)));
      if (!labels.length) return { text: src, matched: false, count: 0 };
      const at = labels[Math.min(Math.max(nth | 0, 0), labels.length - 1)];
      return { text: src.slice(0, at) + repl + src.slice(at + t.length), matched: true, count: labels.length };
    }
    const { all, labels } = labelHits(src, oldTxt), miss = { text: src, matched: false, count: 0 };
    if (labels.length) {
      const k = Math.max(nth | 0, 0);
      if (k >= labels.length && labels.length > 1) return miss;
      const at = labels[Math.min(k, labels.length - 1)];
      return { text: src.slice(0, at) + nextTxt + src.slice(at + oldTxt.length), matched: true, count: labels.length };
    }
    // Text shown is a bare identifier: label it without renaming the id (edges / messages refer to it), else refuse.
    if (!all.length || lang !== "Mermaid") return miss;
    if (/^\s*(?:flowchart|graph)\b/.test(src)) {
      const lbl = /[[\](){}"|<>]/.test(nextTxt) ? '["' + nextTxt.replace(/"/g, "#quot;") + '"]' : "[" + nextTxt + "]";
      return { text: src.slice(0, all[0] + oldTxt.length) + lbl + src.slice(all[0] + oldTxt.length), matched: true, count: all.length };
    }
    if (/^\s*sequenceDiagram\b/.test(src) && !/[\n;#]/.test(nextTxt)) {
      const re = /^([ \t]*(?:participant|actor)[ \t]+)(\S+)(?:[ \t]+as[ \t]+(.+?))?([ \t]*\r?)$/;
      const lines = src.split("\n"), i = lines.findIndex(l => { const m = re.exec(l); return m && (m[3] ?? m[2]) === oldTxt; });
      if (i >= 0) {
        const m = re.exec(lines[i]);
        lines[i] = m[1] + m[2] + " as " + nextTxt + (m[4].endsWith("\r") ? "\r" : "");
        return { text: lines.join("\n"), matched: true, count: 1 };
      }
    }
    return miss;
  }

  // Edits a JSON value by path in place (JsonSpan), or an XML/HTML text node starting at offset `at` (inTag: `at` is the element's start tag).
  function editTreeSource(srcText, fmt, target, rawValue) {
    const src = String(srcText ?? "");
    if (fmt === "json") return JsonSpan.setValue(src, target.path || [], rawValue, target.type === "str" || target.type === "num" ? target.type : null);
    if (fmt === "xml" || fmt === "html") {
      const oldRaw = String(target.oldText ?? "");
      if (!oldRaw || !Number.isInteger(target.at)) return null;
      const from = target.inTag ? src.indexOf(">", target.at) + 1 : target.at, idx = from > 0 || !target.inTag ? src.indexOf(oldRaw, from) : -1;
      if (idx < 0 || src.slice(from, idx).trim()) return null;
      if (target.raw && String(rawValue).includes("</")) return null;
      const safe = target.raw ? String(rawValue) : target.isAttr ? escXml(rawValue).replace(/"/g, "&quot;") : escXml(rawValue);
      return src.slice(0, idx) + safe + src.slice(idx + oldRaw.length);
    }
    return null;
  }

  return { minimalChange, reverseSpec, lossyReverse, editMarkmapLine, replaceDiagramLabel, editTreeSource };
})();
