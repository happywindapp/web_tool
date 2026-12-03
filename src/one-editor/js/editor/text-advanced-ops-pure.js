// Pure Word / Google Docs / VS Code / Notion text operations: Change Case, Footnotes, Comments, Toggle <details>, Align, Cleanup, Renumber, Smart Quotes, Symbols, Stats.
const TextAdv = (() => {
  const SYMBOLS = [
    { group: "Mũi tên", items: ["→", "←", "↑", "↓", "↔", "⇄", "⇒", "⇐", "⇔", "↗", "↘", "↩"] },
    { group: "Toán học", items: ["±", "×", "÷", "≠", "≤", "≥", "≈", "∞", "√", "∑", "°", "‰"] },
    { group: "Ký hiệu", items: ["✓", "✗", "★", "☆", "•", "—", "–", "…", "©", "®", "™", "§"] },
    { group: "Tiền tệ & Số", items: ["₫", "$", "€", "£", "¥", "½", "¼", "¾", "①", "②", "③", "④"] },
  ];

  const stripDiacritics = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
  const wordsOf = s => String(s || "").replace(/([a-z\d])([A-Z])/g, "$1 $2").match(/[\p{L}\p{N}]+/gu) || [];

  function changeCase(text, kind) {
    const s = String(text || "");
    if (kind === "lower") return s.toLocaleLowerCase();
    if (kind === "upper") return s.toLocaleUpperCase();
    if (kind === "sentence") {
      return s.toLocaleLowerCase().replace(/(^|[.!?]\s+|\n+\s*)(\p{L})/gu, (_, pre, ch) => pre + ch.toLocaleUpperCase());
    }
    if (kind === "title") {
      return s.toLocaleLowerCase().replace(/(^|[\s\-/(\["'“‘])(\p{L})/gu, (_, pre, ch) => pre + ch.toLocaleUpperCase());
    }
    if (kind === "toggle") {
      return [...s].map(ch => {
        const up = ch.toLocaleUpperCase(), lo = ch.toLocaleLowerCase();
        return ch === up && ch !== lo ? lo : ch === lo && ch !== up ? up : ch;
      }).join("");
    }
    if (kind === "slug") {
      return s.split("\n").map(line => stripDiacritics(line).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")).join("\n");
    }
    const ws = wordsOf(s);
    if (!ws.length) return s;
    if (kind === "camel") return ws.map((w, i) => { const lo = w.toLocaleLowerCase(); return i === 0 ? lo : lo[0].toLocaleUpperCase() + lo.slice(1); }).join("");
    if (kind === "snake") return ws.map(w => w.toLocaleLowerCase()).join("_");
    if (kind === "kebab") return ws.map(w => w.toLocaleLowerCase()).join("-");
    return s;
  }

  function insertFootnote(doc, from, to, placeholder = "Footnote note") {
    const text = String(doc || "");
    let max = 0;
    for (const m of text.matchAll(/\[\^(\d+)\]/g)) max = Math.max(max, +m[1]);
    const n = max + 1, ref = `[^${n}]`;
    const before = text.slice(0, to) + ref + text.slice(to);
    const sep = before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const defHead = `${sep}${ref}: `, insert = before + defHead + placeholder + "\n";
    const selFrom = before.length + defHead.length;
    return { from: 0, to: text.length, insert, selFrom, selTo: selFrom + placeholder.length };
  }

  function insertToggle(doc, from, to, summaryPlaceholder = "Click to expand", bodyPlaceholder = "Hidden details") {
    const sel = doc.slice(from, to), pre = from > 0 && doc[from - 1] !== "\n" ? "\n\n" : "", post = to < doc.length && doc[to] !== "\n" ? "\n" : "";
    const open = `${pre}<details>\n<summary>`, mid = `</summary>\n\n`, close = `\n</details>${post}`;
    const body = sel || bodyPlaceholder;
    return { from, to, insert: open + summaryPlaceholder + mid + body + close, selFrom: from + open.length, selTo: from + open.length + summaryPlaceholder.length };
  }

  function alignBlock(doc, from, to, dir, placeholder = "Aligned text") {
    const d = ["left", "center", "right"].includes(dir) ? dir : "left";
    const sel = doc.slice(from, to);
    const m = /^<div\s+align="(?:left|center|right)">\n?([\s\S]*?)\n?<\/div>$/i.exec(sel);
    const inner = m ? m[1] : (sel || placeholder);
    if (d === "left") {
      if (m) return { from, to, insert: inner, selFrom: from, selTo: from + inner.length };
      const preSlice = doc.slice(Math.max(0, from - 30), from);
      const pm = /<div\s+align="(?:left|center|right)">\n?$/i.exec(preSlice);
      const sm = /^\n?<\/div>/i.exec(doc.slice(to, to + 10));
      if (pm && sm) return { from: from - pm[0].length, to: to + sm[0].length, insert: sel, selFrom: from - pm[0].length, selTo: from - pm[0].length + sel.length };
      return { from, to, insert: inner, selFrom: from, selTo: from + inner.length };
    }
    const open = `<div align="${d}">\n`, close = `\n</div>`;
    return { from, to, insert: open + inner + close, selFrom: from + open.length, selTo: from + open.length + inner.length };
  }

  // Joins hard-wrapped lines inside plain paragraphs (e.g. pasted from PDF) while preserving headings, lists, quotes, tables and code blocks.
  const BLOCK_LINE = /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s?|```|~~~|\||---|===|\*\*\*|<\/?(?:details|summary|div|p|hr)\b|\[\^[\w-]+\]:)/i;
  function unwrapLines(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n"), out = [];
    let inFence = false, buf = [];
    const flush = () => { if (buf.length) { out.push(buf.join(" ")); buf = []; } };
    for (const l of lines) {
      if (/^\s*(?:```|~~~)/.test(l)) { flush(); inFence = !inFence; out.push(l); continue; }
      if (inFence) { out.push(l); continue; }
      if (!l.trim()) { flush(); out.push(""); continue; }
      if (BLOCK_LINE.test(l) || /  $/.test(l)) { flush(); out.push(l); continue; }
      buf.push(l.trim());
    }
    flush();
    return out.join("\n");
  }

  function cleanSpaces(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n"), out = [];
    let inFence = false, blanks = 0;
    for (const l of lines) {
      if (/^\s*(?:```|~~~)/.test(l)) { inFence = !inFence; blanks = 0; out.push(l.trimEnd()); continue; }
      if (inFence) { out.push(l); continue; }
      const t = l.trimEnd();
      if (!t.trim()) { if (++blanks <= 1) out.push(""); continue; }
      blanks = 0;
      const lead = t.match(/^[ \t]*/)[0], body = t.slice(lead.length);
      out.push(lead + (body.includes("|") ? body : body.replace(/ {2,}/g, " ")));
    }
    return out.join("\n").replace(/\n+$/, "\n");
  }

  function sortLines(text, mode = "asc") {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const cmp = (a, b) => mode === "num"
      ? a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
      : a.localeCompare(b, undefined, { sensitivity: "base" });
    lines.sort((a, b) => mode === "desc" ? -cmp(a, b) : cmp(a, b));
    return lines.join("\n");
  }

  function dedupeLines(text) {
    const seen = new Set();
    return String(text || "").replace(/\r\n?/g, "\n").split("\n").filter(l => { if (seen.has(l)) return false; seen.add(l); return true; }).join("\n");
  }

  // Renumbers ordered lists (1. 2. 3.) per indent level, resetting after headings / blank blocks.
  function renumberList(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const counters = new Map();
    let inFence = false;
    return lines.map(l => {
      if (/^\s*(?:```|~~~)/.test(l)) { inFence = !inFence; counters.clear(); return l; }
      if (inFence) return l;
      const m = /^([ \t]*)(\d+)([.)])([ \t]+.*)$/.exec(l);
      if (!m) {
        if (!l.trim() || /^\s*#{1,6}\s/.test(l)) counters.clear();
        return l;
      }
      const ind = m[1].replace(/\t/g, "  ").length;
      for (const k of [...counters.keys()]) if (k > ind) counters.delete(k);
      const next = (counters.get(ind) || 0) + 1;
      counters.set(ind, next);
      return `${m[1]}${next}${m[3]}${m[4]}`;
    }).join("\n");
  }

  function smartPunctuation(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    let inFence = false;
    const conv = seg => seg
      .replace(/---/g, "—").replace(/(?<!-)--(?!-)/g, "—").replace(/\.\.\./g, "…")
      .replace(/(^|[\s(\[{])"(\S)/g, "$1“$2").replace(/"/g, "”")
      .replace(/(^|[\s(\[{])'(\S)/g, "$1‘$2").replace(/(\S)'/g, "$1’");
    return lines.map(l => {
      if (/^\s*(?:```|~~~)/.test(l)) { inFence = !inFence; return l; }
      if (inFence || /^\s*<[^>]+>/.test(l)) return l;
      // Skip inline code spans and safe HTML tags so style="..." quotes stay intact.
      return l.split(/(`[^`]*`|<\/?(?:span|mark|div|p|u|sub|sup|details|summary)(?:\s+[^>]*)?>)/gi).map((p, i) => i % 2 ? p : conv(p)).join("");
    }).join("\n");
  }

  function stats(text, selText = "") {
    const s = String(text || ""), clean = s.replace(/\r\n?/g, "\n");
    const words = (clean.match(/[\p{L}\p{N}_]+/gu) || []).length;
    const chars = clean.length;
    const charsNoSpace = clean.replace(/\s/g, "").length;
    const lines = clean ? clean.split("\n").length : 0;
    const paragraphs = clean.trim() ? clean.trim().split(/\n\s*\n+/).filter(p => p.trim()).length : 0;
    const sentences = clean.trim() ? clean.split(/[.!?…]+(?:\s|$)/).filter(x => /[\p{L}\p{N}]/u.test(x)).length : 0;
    const headings = (clean.match(/^ {0,3}#{1,6}\s+\S/gm) || []).length;
    const tables = (clean.match(/^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/gm) || []).length;
    const readMin = Math.max(1, Math.round(words / 200));
    const speakMin = Math.max(1, Math.round(words / 130));
    const selWords = selText ? (selText.match(/[\p{L}\p{N}_]+/gu) || []).length : 0;
    return { words, chars, charsNoSpace, lines, paragraphs, sentences, headings, tables, readMin, speakMin, selWords, selChars: selText.length };
  }

  return { SYMBOLS, changeCase, insertFootnote, insertToggle, alignBlock, unwrapLines, cleanSpaces, sortLines, dedupeLines, renumberList, smartPunctuation, stats };
})();
