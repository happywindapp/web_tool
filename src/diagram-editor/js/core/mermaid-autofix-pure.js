// Rule-based autofixer for common Mermaid syntax mistakes. Every change is recorded in fixes ({ line, col, msg }).
const MermaidFix = (() => {
  const SKIP_DIRECTIVE = /^\s*(?:classDef|style|click)\b/;
  const UNICODE_DASH_RE = /[\u2013\u2014\u2212]/;

  function detectType(lines) {
    let i = 0;
    if (i < lines.length && /^-{3}\s*$/.test(lines[i])) {
      const end = lines.findIndex((l, k) => k > 0 && /^-{3}\s*$/.test(l));
      if (end > 0) i = end + 1;
    }
    for (; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t || /^%%/.test(t)) continue;
      if (/^(?:flowchart|graph)\b/.test(t)) return "flowchart";
      if (/^sequenceDiagram\b/.test(t)) return "sequence";
      if (/^erDiagram\b/.test(t)) return "er";
      if (/^pie\b/.test(t)) return "pie";
      if (/^mindmap\b/.test(t)) return "mindmap";
      if (/^timeline\b/.test(t)) return "timeline";
      return "other";
    }
    return "other";
  }

  function skippableMap(lines) {
    const skip = new Array(lines.length).fill(false);
    let i = 0;
    if (i < lines.length && /^-{3}\s*$/.test(lines[i])) {
      const end = lines.findIndex((l, k) => k > 0 && /^-{3}\s*$/.test(l));
      if (end > 0) { for (let k = 0; k <= end; k++) skip[k] = true; i = end + 1; }
    }
    for (; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t || /^%%/.test(t) || SKIP_DIRECTIVE.test(lines[i])) skip[i] = true;
    }
    return skip;
  }

  function escapeQuotes(text) {
    return text.replace(/&quot;/g, "\u0000Q\u0000").replace(/"/g, "&quot;").replace(/\u0000Q\u0000/g, "&quot;");
  }

  function mapOutsideQuotes(line, fn) {
    let out = "", inQ = false, buf = "";
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i - 1] !== "\\") {
        if (!inQ) { out += fn(buf, i - buf.length); buf = ""; inQ = true; out += ch; }
        else { inQ = false; out += ch; }
      } else if (inQ) {
        out += ch;
      } else {
        buf += ch;
      }
    }
    if (buf) out += fn(buf, line.length - buf.length);
    return out;
  }

  // Kind of every char of a flowchart statement: 0 node text, 1 edge label, 2 link, 3 inside a node label or quotes.
  function scanFlow(code) {
    const kind = new Uint8Array(code.length), CLOSE = { "[": "]", "(": ")", "{": "}" };
    let p = 0;
    const mark = (to, k) => { kind.fill(k, p, to); p = to; };
    const quoteEnd = from => { const e = code.indexOf('"', from + 1); return e < 0 ? code.length : e + 1; };
    while (p < code.length) {
      const ch = code[p], rest = code.slice(p);
      if (ch === '"') { mark(quoteEnd(p), 3); continue; }
      if (CLOSE[ch]) {
        let depth = 0, j = p;
        for (; j < code.length; j++) {
          if (code[j] === '"') { j = quoteEnd(j) - 1; continue; }
          if (code[j] === ch) depth++;
          else if (code[j] === CLOSE[ch] && --depth === 0) { j++; break; }
        }
        mark(j, 3); continue;
      }
      if (ch === "|") { const e = code.indexOf("|", p + 1); if (e > 0) { mark(e + 1, 1); continue; } }
      const link = /^(?:--+[-xo>]|==+[=xo>]|-\.+-[xo>]?|~~~+)/.exec(rest);
      if (link) { mark(p + link[0].length, 2); continue; }
      const open = /^(?:--|==|-\.)/.exec(rest)?.[0];
      if (open) {
        const text = rest.slice(2).replace(/"[^"]*"/g, m => " ".repeat(m.length));
        const end = (open === "--" ? /--+[-xo>]/ : open === "==" ? /==+[=xo>]/ : /\.+-[xo>]?/).exec(text);
        if (end) { mark(p + 2, 2); mark(p + end.index, 1); mark(p + end[0].length, 2); continue; }
      }
      p++;
    }
    return kind;
  }

  // Rule 1: Unicode dash arrows (–>, —>, –>>) -> ASCII arrows
  function fixUnicodeArrows(lines, skip, type, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || !UNICODE_DASH_RE.test(lines[i])) continue;
      let line = lines[i];
      const next = mapOutsideQuotes(line, (seg, at) => {
        return seg.replace(/(?:<|o|x)?[\u2013\u2014\u2212.]+(?:>>|>|x|o|\)|[\u2013\u2014\u2212])/g, (m, off) => {
          let asc = m.replace(/[\u2013\u2014\u2212]/g, "-");
          if (type === "flowchart" && asc === "->") asc = "-->";
          if (asc !== m) {
            fixes.push({ line: i + 1, col: at + off + 1, msg: T("Đổi mũi tên gạch dài “{old}” thành “{next}”.", { old: m, next: asc }) });
          }
          return asc;
        });
      });
      lines[i] = next;
    }
  }

  // Rule 2: flowchart subgraph header containing brackets / parens / braces / @
  function fixSubgraphHeader(lines, skip, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const m = /^(\s*subgraph\s+)(.+?)\s*$/.exec(lines[i]);
      if (!m) continue;
      const [, prefix, rest] = m;
      const br = /^([A-Za-z0-9_.-]+)(\s*\[)([\s\S]*)\]$/.exec(rest);
      if (br) {
        const [, id, gap, inner] = br;
        if (/^".*"$/.test(inner.trim())) continue;
        if (!/[()[\]{}@"]/.test(inner)) continue;
        const quoted = `"${escapeQuotes(inner)}"`;
        lines[i] = `${prefix}${id}${gap}${quoted}]`;
        fixes.push({ line: i + 1, col: prefix.length + id.length + gap.length + 1, msg: T("Bọc tiêu đề subgraph bằng ngoặc kép: {old} → {next}.", { old: `[${inner}]`, next: `[${quoted}]` }) });
        continue;
      }
      if (/^".*"$/.test(rest)) continue;
      if (!/[()[\]{}@]/.test(rest)) continue;
      const quoted = `"${escapeQuotes(rest)}"`;
      lines[i] = `${prefix}${quoted}`;
      fixes.push({ line: i + 1, col: prefix.length + 1, msg: T("Bọc tiêu đề subgraph bằng ngoặc kép: {old} → {next}.", { old: rest, next: quoted }) });
    }
  }

  // Scans node shape delimiters like [...], (...), {...}, ([...]), [(...)], ((...)), {{...}}, >...], [/.../].
  const SHAPE_OPENERS = [
    ["(((", ")))"], ["((", "))"], ["([", "])"], ["[(", ")]"], ["[[", "]]"],
    ["{{", "}}"], ["[", "]"], ["(", ")"], ["{", "}"], [">", "]"],
  ];

  function isValidParallelogram(inner) {
    return /^(?:\/[\s\S]*\/|\\[\s\S]*\\|\/[\s\S]*\\|\\[\s\S]*\/)$/.test(inner) &&
      (/^"[^"]*"$/.test(inner.slice(1, -1)) || !/[()[\]{}@"]/.test(inner.slice(1, -1)));
  }

  function matchShapeClose(line, pos, close) {
    if (close.length === 1) {
      let depth = 1, inQ = false;
      const open = line[pos];
      for (let j = pos + 1; j < line.length; j++) {
        const ch = line[j];
        if (ch === '"' && line[j - 1] !== "\\") { inQ = !inQ; continue; }
        if (inQ) continue;
        // Stop before another arrow or statement terminator when brackets are unbalanced.
        if (ch === open && open !== ">") { depth++; continue; }
        if (ch === close) {
          depth--;
          if (depth === 0) return j;
        }
      }
      return -1;
    }
    for (let j = pos + close.length, inQ = false; j < line.length; j++) {
      if (line[j] === '"') inQ = !inQ;
      else if (!inQ && line.startsWith(close, j)) return j;
    }
    return -1;
  }

  // Rule 3: flowchart labels with parens/brackets/braces/@, leading /, or <br>"..."
  function fixNodeLabels(lines, skip, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || /^\s*subgraph\b/.test(lines[i])) continue;
      let line = lines[i], out = "", changed = false;
      const kind = scanFlow(line);
      for (let p = 0; p < line.length; p++) {
        const ch = line[p], prev = p > 0 ? line[p - 1] : " ";
        // Only treat delimiters as node labels when attached to an id char (avoid edge arrows/pipes).
        const attached = /[A-Za-z0-9_]/.test(prev);
        const htmlTag = ch === ">" && /<\/?\w+$/.test(line.slice(0, p));
        if (!attached || kind[p] === 1 || htmlTag) { out += ch; continue; }
        let hit = null;
        for (const [op, cl] of SHAPE_OPENERS) {
          if (line.startsWith(op, p)) { hit = [op, cl]; break; }
        }
        if (!hit) { out += ch; continue; }
        const [op, cl] = hit;
        // Wait for inner quote check if already started with ".
        const end = matchShapeClose(line, p, cl);
        if (end < 0) { out += ch; continue; }
        const inner = line.slice(p + op.length, end);
        if (op === "[" && isValidParallelogram(inner)) {
          out += line.slice(p, end + cl.length);
          p = end + cl.length - 1;
          continue;
        }
        if (/^"[\s\S]*"$/.test(inner)) {
          const core = inner.slice(1, -1);
          if (core.includes('"')) {
            const fixedCore = escapeQuotes(core);
            out += `${op}"${fixedCore}"${cl}`;
            fixes.push({ line: i + 1, col: p + op.length + 1, msg: T("Đổi dấu ngoặc kép bên trong nhãn thành &quot;.") });
            changed = true;
          } else {
            out += line.slice(p, end + cl.length);
          }
          p = end + cl.length - 1;
          continue;
        }
        const hasBrQuote = /<br\s*\/?>\s*"/i.test(inner) || inner.includes('"');
        const badSlash = op === "[" && (inner.startsWith("/") || inner.startsWith("\\"));
        const badChars = /[()[\]{}@]/.test(inner);
        if (hasBrQuote || badSlash || badChars) {
          const quoted = `"${escapeQuotes(inner)}"`;
          out += `${op}${quoted}${cl}`;
          const msg = hasBrQuote
            ? T("Bọc nhãn và đổi dấu ngoặc kép sau <br> thành &quot;.")
            : badSlash
              ? T("Bọc nhãn bắt đầu bằng dấu / bằng ngoặc kép: {old} → {next}.", { old: inner, next: quoted })
              : T("Bọc nhãn có ký tự đặc biệt bằng ngoặc kép: {old} → {next}.", { old: inner, next: quoted });
          fixes.push({ line: i + 1, col: p + op.length + 1, msg });
          changed = true;
        } else {
          out += line.slice(p, end + cl.length);
        }
        p = end + cl.length - 1;
      }
      if (changed) lines[i] = out;
    }
  }

  // Rule 4: flowchart edge labels |...| containing parens/brackets/braces/@/"
  function fixEdgePipeLabels(lines, skip, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      lines[i] = lines[i].replace(/((?:-->|---|-\.->|-\.-|==>|===|--o|--x|<-->|o--o|x--x)\s*\|)([^|\n]+)(\|)/g, (m, pre, inner, post, offset) => {
        if (/^"[\s\S]*"$/.test(inner.trim())) return m;
        if (!/[()[\]{}@"]/.test(inner)) return m;
        const quoted = `"${escapeQuotes(inner)}"`;
        fixes.push({ line: i + 1, col: offset + pre.length + 1, msg: T("Bọc nhãn cạnh bằng ngoặc kép: |{old}| → |{next}|.", { old: inner, next: quoted }) });
        return `${pre}${quoted}${post}`;
      });
    }
  }

  // Where `end` stands alone as a node id: not `front-end`, not a word of a label.
  function endNodeSpots(line) {
    if (/^\s*(?:class|linkStyle|direction|accTitle|accDescr)\b/.test(line)) return [];
    const kind = scanFlow(line), bare = line.split("").map((c, k) => kind[k] === 0 ? c : kind[k] === 3 ? "\u0002" : "\u0001").join("");
    return [...bare.matchAll(/(^|[\s&;\u0001])end(?=$|[\s&;@\u0001\u0002]|:::)/g)].map(m => m.index + m[1].length);
  }

  function pickEndReplacement(lines) {
    const joined = lines.join("\n");
    let name = "end_", n = 2;
    while (new RegExp(`\\b${name}\\b`).test(joined)) name = `end_${n++}`;
    return name;
  }

  // Rule 5: flowchart node id named `end` (outside subgraph closers)
  function fixEndNodeId(lines, skip, fixes) {
    const DIRECTIVE = /^(\s*(?:style|class|click)\s+)end(?=\s|,|$)/;
    let depth = 0, usedAsNode = false;
    const isCloser = new Array(lines.length).fill(false);
    for (let i = 0; i < lines.length; i++) {
      if (DIRECTIVE.test(lines[i])) { usedAsNode = true; continue; }
      if (skip[i]) continue;
      if (/^\s*subgraph\b/.test(lines[i])) { depth++; continue; }
      if (/^\s*end\s*;?\s*$/.test(lines[i])) { if (depth > 0) { depth--; isCloser[i] = true; } continue; }
      if (endNodeSpots(lines[i]).length) usedAsNode = true;
    }
    if (!usedAsNode) return;
    const repl = pickEndReplacement(lines);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i], spots = DIRECTIVE.test(line) ? [DIRECTIVE.exec(line)[1].length] : skip[i] || isCloser[i] || /^\s*subgraph\b/.test(line) ? [] : endNodeSpots(line);
      if (!spots.length) continue;
      lines[i] = [...spots].reverse().reduce((s, at) => s.slice(0, at) + repl + s.slice(at + 3), line);
      fixes.push({ line: i + 1, col: spots[0] + 1, msg: T("Đổi id “end” (từ khoá) thành “{next}”.", { next: repl }) });
    }
  }

  // Rule 6: flowchart bare node ids containing spaces (e.g. Order Service --> Payment API)
  function fixSpacedNodeIds(lines, skip, fixes) {
    const map = new Map(), declared = new Set(), taken = new Set();
    const scans = lines.map((line, i) => skip[i] ? null : scanFlow(line));
    lines.forEach((line, i) => { for (const m of skip[i] ? [] : line.matchAll(/\w+/g)) if (scans[i][m.index] === 0) taken.add(m[0]); });
    const slug = raw => {
      if (map.has(raw)) return map.get(raw);
      let base = raw.replace(/\s+/g, "_").replace(/[^A-Za-z0-9_]/g, "") || "node";
      if (base === "end") base = "end_";
      let id = base, n = 2;
      while (taken.has(id)) id = `${base}_${n++}`;
      taken.add(id); map.set(raw, id);
      return id;
    };

    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || /^\s*(?:subgraph|end|direction|linkStyle|class|accTitle|accDescr)\b/.test(lines[i])) continue;
      const line = lines[i], kind = scans[i];
      if (!kind.includes(2)) continue;
      let out = "", changed = false;
      for (let p = 0; p < line.length;) {
        const edge = kind[p] === 1 || kind[p] === 2;
        let q = p;
        while (q < line.length && (kind[q] === 1 || kind[q] === 2) === edge) q++;
        out += edge ? line.slice(p, q) : line.slice(p, q).split(/(\s*&\s*)/).map((sub, k, all) => k % 2 ? sub : fixId(sub, p + all.slice(0, k).join("").length)).join("");
        p = q;
      }
      if (changed) lines[i] = out;

      function fixId(sub, at) {
        // `e1@` before a link names the edge, it is not part of the node id.
        const [, lead, s, tail] = /^(\s*)([\s\S]*?)((?:\s+[\w-]+@)?\s*)$/.exec(sub);
        const m = /^([A-Za-z0-9_][^[\](){}|:;@]*?\s+[A-Za-z0-9_][^[\](){}|:;@]*?)(\s*(?:[\[(>{][\s\S]*|:::[\w-]+)?)$/.exec(s);
        if (!m || /--|==|-\.|~~~/.test(m[1])) return sub;
        const rawId = m[1].trim().replace(/\s+/g, " "), suffix = m[2], id = slug(rawId);
        const next = /^[\[(>{]/.test(suffix.trim()) || declared.has(id) ? `${id}${suffix}` : `${id}["${escapeQuotes(rawId)}"]${suffix}`;
        declared.add(id); changed = true;
        fixes.push({ line: i + 1, col: at + lead.length + 1, msg: T("Đổi id có dấu cách “{old}” thành “{next}”.", { old: rawId, next: id }) });
        return lead + next + tail;
      }
    }
  }

  // Rule 7: sequenceDiagram participant named `end` (outside block closers)
  function fixSequenceEndParticipant(lines, skip, fixes) {
    const MESSAGE = /^(\s*)(.+?)(\s*(?:<<)?--?(?:>>|>|x|\))\s*[+-]?\s*)(.+?)(\s*)$/, NOTE = /^(\s*Note\s+(?:left of|right of|over)\s+)(.*)$/i;
    let depth = 0;
    const isCloser = new Array(lines.length).fill(false);
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      if (/^\s*(?:loop|alt|opt|par|critical|break|rect|box)\b/.test(lines[i])) depth++;
      else if (/^\s*end\s*;?\s*$/.test(lines[i]) && depth > 0) { depth--; isCloser[i] = true; }
    }
    const repl = pickEndReplacement(lines), swap = name => name === "end" ? repl : name;
    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || isCloser[i]) continue;
      const line = lines[i];
      let next = line.replace(/^(\s*(?:create\s+)?(?:participant|actor)\s+)end(\s+as\s+)/, `$1${repl}$2`)
        .replace(/^(\s*(?:create\s+)?(?:participant|actor)\s+)end\s*$/, `$1${repl} as end`)
        .replace(/^(\s*(?:activate|deactivate|destroy)\s+)end(\s*)$/, `$1${repl}$2`);
      const colon = next.indexOf(":");
      if (colon >= 0) {
        const head = next.slice(0, colon), note = NOTE.exec(head), msg = note ? null : MESSAGE.exec(head);
        if (note) next = note[1] + note[2].split(",").map(x => x.trim() === "end" ? x.replace("end", repl) : x).join(",") + next.slice(colon);
        else if (msg) next = msg[1] + swap(msg[2]) + msg[3] + swap(msg[4]) + msg[5] + next.slice(colon);
      }
      if (next !== line) {
        lines[i] = next;
        fixes.push({ line: i + 1, col: line.search(/(?<![\w-])end(?![\w-]*\w)/) + 1, msg: T("Đổi participant “end” (từ khoá) thành “{next}”.", { next: repl }) });
      }
    }
  }

  // Rule 8: sequenceDiagram semicolons end a statement; one inside a message becomes `,`
  function fixSequenceSemicolons(lines, skip, fixes) {
    const STATEMENT = /^\s*(?:$|end\s*$|autonumber\b|(?:participant|actor|create|activate|deactivate|destroy)\s+\S|note\s+(?:left of|right of|over)\s|[^:]+?--?(?:>>|>|x|\))[^:]*:)/i;
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const line = lines[i], colon = line.indexOf(":");
      if (colon < 0) continue;
      let at = colon + 1, out = line.slice(0, at), bad = 0;
      // `#9829;` and `#quot;` are entities, their semicolon stays.
      const parts = line.slice(at).split(/(?<!#\w+);/);
      parts.forEach((part, k) => {
        if (k && STATEMENT.test(part)) out += ";";
        else if (k) { out += ","; bad ||= at; }
        out += part; at += part.length + 1;
      });
      if (!bad) continue;
      lines[i] = out.replace(/;\s*$/, m => /#\w+;\s*$/.test(out) ? m : "");
      fixes.push({ line: i + 1, col: bad, msg: T("Bỏ/đổi dấu “;” trong tin nhắn sequenceDiagram.") });
    }
  }

  // Rule 9: erDiagram relationship missing `: "label"`
  function fixErMissingLabels(lines, skip, fixes) {
    const REL = /^(\s*(?:"[^"]+"|[A-Za-z0-9_-]+)\s+(?:\|\||\|o|o\||\}\||\}\{|\|\{|\}o|o\{|1)(?:--|\.\.)(?:\|\||\|o|o\||\}\||\}\{|\|\{|\}o|o\{|1)\s+(?:"[^"]+"|[A-Za-z0-9_-]+))(\s*)$/;
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const m = REL.exec(lines[i]);
      if (!m) continue;
      lines[i] = `${m[1]} : ""`;
      fixes.push({ line: i + 1, col: m[1].length + 1, msg: T("Thêm nhãn rỗng : \"\" cho quan hệ ER.") });
    }
  }

  // Rule 10: pie unquoted labels
  function fixPieUnquotedLabels(lines, skip, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const t = lines[i].trim();
      if (/^(?:pie|title|accTitle|accDescr)\b/.test(t)) continue;
      const m = /^(\s*)([^"'\s][^:]*?)\s*:\s*(-?\d+(?:\.\d+)?)\s*$/.exec(lines[i]);
      if (!m) continue;
      const [, indent, label, num] = m;
      const clean = escapeQuotes(label.trim());
      lines[i] = `${indent}"${clean}" : ${num}`;
      fixes.push({ line: i + 1, col: indent.length + 1, msg: T("Bọc nhãn biểu đồ pie bằng ngoặc kép: “{old}” → “\"{next}\"”.", { old: label.trim(), next: clean }) });
    }
  }

  // Rule 11: mindmap nodes with parens/brackets mixed into plain text
  function fixMindmapBrackets(lines, skip, fixes) {
    const SHAPED = /^(?:[A-Za-z0-9_.-]+)?(?:\(\(\([^)]*\)\)\)|\(\([^)]*\)\)|\([^)]*\)|\[\[[^\]]*\]\]|\[[^\]]*\]|\{\{[^}]*\}\}|\)\)[^()]*\(\(|\)[^()]*\()$/;
    const QUOTED = /^(?:[A-Za-z0-9_.-]+)?(?:\(\("[^"]*"\)\)|\("[^"]*"\)|\["[^"]*"\]|\{\{"[^"]*"\}\}|\)\)"[^"]*"\(\(|\)"[^"]*"\()$/;
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const m = /^(\s*)(.+?)\s*$/.exec(lines[i]);
      if (!m) continue;
      const [, indent, body] = m;
      if (/^(?:mindmap|::icon\(|:::)/.test(body) || !/[()[\]]/.test(body)) continue;
      if (SHAPED.test(body) || QUOTED.test(body)) continue;
      const next = `["${escapeQuotes(body)}"]`;
      lines[i] = indent + next;
      fixes.push({ line: i + 1, col: indent.length + 1, msg: T("Bọc node mindmap có ngoặc bằng [\"…\"]: {old} → {next}.", { old: body, next }) });
    }
  }

  // Rule 12: timeline time label like `09:00 : Start` -> `09.00 : Start`
  function fixTimelineTimeColons(lines, skip, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const m = /^(\s*)(\d{1,2}):(\d{2}(?::\d{2})?)(\s*:.*)$/.exec(lines[i]);
      if (!m) continue;
      const [, indent, hh, restTime, tail] = m;
      const oldT = `${hh}:${restTime}`, newT = oldT.replace(/:/g, ".");
      lines[i] = `${indent}${newT}${tail}`;
      fixes.push({ line: i + 1, col: indent.length + 1, msg: T("Đổi giờ trên timeline để tránh trùng dấu “:”: {old} → {next}.", { old: oldT, next: newT }) });
    }
  }

  function findInlineComment(line) {
    let inQ = false;
    for (let j = 0; j < line.length - 1; j++) {
      const ch = line[j];
      if (ch === '"' && line[j - 1] !== "\\") { inQ = !inQ; continue; }
      if (!inQ && ch === "%" && line[j + 1] === "%" && j > 0 && /\s/.test(line[j - 1])) return j;
    }
    return -1;
  }

  // Rule 13: inline %% comments moved to the line above. Taken off first so the other rules see plain statements, put back last so line numbers stay exact.
  function takeInlineComments(lines, skip) {
    return lines.map((line, i) => {
      const at = skip[i] ? -1 : findInlineComment(line);
      if (at < 0) return null;
      lines[i] = line.slice(0, at).replace(/\s+$/, "");
      return { at, text: /^\s*/.exec(line)[0] + line.slice(at).trim() };
    });
  }
  function putInlineComments(lines, taken, fixes) {
    for (let i = taken.length - 1; i >= 0; i--) {
      if (!taken[i]) continue;
      lines.splice(i, 0, taken[i].text);
      fixes.push({ line: i + 1, col: taken[i].at + 1, msg: T("Chuyển chú thích %% cuối dòng lên dòng trên.") });
    }
  }

  function run(source) {
    const raw = String(source ?? "").replace(/\r\n?/g, "\n");
    const lines = raw.split("\n");
    const type = detectType(lines);
    const skip = skippableMap(lines);
    const fixes = [], comments = takeInlineComments(lines, skip);

    fixUnicodeArrows(lines, skip, type, fixes);
    if (type === "flowchart") {
      fixSubgraphHeader(lines, skip, fixes);
      fixNodeLabels(lines, skip, fixes);
      fixEdgePipeLabels(lines, skip, fixes);
      fixEndNodeId(lines, skip, fixes);
      fixSpacedNodeIds(lines, skip, fixes);
    } else if (type === "sequence") {
      fixSequenceEndParticipant(lines, skip, fixes);
      fixSequenceSemicolons(lines, skip, fixes);
    } else if (type === "er") {
      fixErMissingLabels(lines, skip, fixes);
    } else if (type === "pie") {
      fixPieUnquotedLabels(lines, skip, fixes);
    } else if (type === "mindmap") {
      fixMindmapBrackets(lines, skip, fixes);
    } else if (type === "timeline") {
      fixTimelineTimeColons(lines, skip, fixes);
    }
    putInlineComments(lines, comments, fixes);

    fixes.sort((a, b) => a.line - b.line || a.col - b.col);
    return { code: lines.join("\n"), fixes };
  }

  return { run, detectType };
})();
if (typeof module !== "undefined") module.exports = { MermaidFix };
