// Rule-based autofixer for common Mermaid syntax mistakes. Every change is recorded in fixes ({ line, col, msg }).
const MermaidFix = (() => {
  const SKIP_DIRECTIVE = /^\s*(?:classDef|style|click)\b/;
  const ARROW_RE = /<-->|<->|o--o|x--x|-->|---|-\.->|-\.-|==>|===|--o|--x|->|->>|-->>|--\)|-\)/;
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
        if (!inQ) { out += fn(buf); buf = ""; inQ = true; out += ch; }
        else { inQ = false; out += ch; }
      } else if (inQ) {
        out += ch;
      } else {
        buf += ch;
      }
    }
    if (buf) out += fn(buf);
    return out;
  }

  // Rule 1: Unicode dash arrows (–>, —>, –>>) -> ASCII arrows
  function fixUnicodeArrows(lines, skip, type, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || !UNICODE_DASH_RE.test(lines[i])) continue;
      let line = lines[i];
      const next = mapOutsideQuotes(line, seg => {
        return seg.replace(/(?:<|o|x)?[\u2013\u2014\u2212.]+(?:>>|>|x|o|\)|[\u2013\u2014\u2212])/g, m => {
          let asc = m.replace(/[\u2013\u2014\u2212]/g, "-");
          if (type === "flowchart" && asc === "->") asc = "-->";
          if (asc !== m) {
            const col = line.indexOf(m) + 1;
            fixes.push({ line: i + 1, col, msg: T("Đổi mũi tên gạch dài “{old}” thành “{next}”.", { old: m, next: asc }) });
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
      !/[()[\]{}@"]/.test(inner.slice(1, -1));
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
    const idx = line.indexOf(close, pos + close.length);
    return idx;
  }

  // Rule 3: flowchart labels with parens/brackets/braces/@, leading /, or <br>"..."
  function fixNodeLabels(lines, skip, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || /^\s*subgraph\b/.test(lines[i])) continue;
      let line = lines[i], out = "", changed = false;
      for (let p = 0; p < line.length; p++) {
        const ch = line[p], prev = p > 0 ? line[p - 1] : " ";
        // Only treat delimiters as node labels when attached to an id char (avoid edge arrows/pipes).
        const attached = /[A-Za-z0-9_]/.test(prev);
        if (!attached) { out += ch; continue; }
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

  function isEndNodeToken(line) {
    if (/^\s*end\s*$/.test(line)) return false;
    if (/^\s*(?:style|class|click)\s+end(?=\s|,|$)/.test(line)) return true;
    return /(?:^|[\s&;>ox\-=.])end(?=\s*(?:\[|\(|\{|:::|-->|---|-\.->|-\.-|==>|===|--o|--x|<-->|&|$|;|%%))/.test(line);
  }

  function pickEndReplacement(lines) {
    const joined = lines.join("\n");
    let name = "end_", n = 2;
    while (new RegExp(`\\b${name}\\b`).test(joined)) name = `end_${n++}`;
    return name;
  }

  // Rule 5: flowchart node id named `end` (outside subgraph closers)
  function fixEndNodeId(lines, skip, fixes) {
    let depth = 0, usedAsNode = false;
    const isCloser = new Array(lines.length).fill(false);
    for (let i = 0; i < lines.length; i++) {
      if (skip[i] && !/^\s*(?:style|class|click)\b/.test(lines[i])) continue;
      if (/^\s*subgraph\b/.test(lines[i])) { depth++; continue; }
      if (/^\s*end\s*$/.test(lines[i]) && depth > 0) { depth--; isCloser[i] = true; continue; }
      const codePart = lines[i].replace(/%%.*$/, "");
      const noLabels = codePart.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\[[^\]]*\]/g, "[]");
      if (isEndNodeToken(noLabels)) usedAsNode = true;
    }
    if (!usedAsNode) return;
    const repl = pickEndReplacement(lines);
    for (let i = 0; i < lines.length; i++) {
      if (isCloser[i] || /^\s*(?:classDef|%%|---)/.test(lines[i])) continue;
      const line = lines[i];
      if (/^\s*(?:style|class|click)\s+end(?=\s|,|$)/.test(line)) {
        const next = line.replace(/^(\s*(?:style|class|click)\s+)end(?=\s|,|$)/, `$1${repl}`);
        if (next !== line) {
          lines[i] = next;
          fixes.push({ line: i + 1, col: line.indexOf("end") + 1, msg: T("Đổi id “end” (từ khoá) thành “{next}”.", { next: repl }) });
        }
        continue;
      }
      if (skip[i]) continue;
      let changed = false, firstCol = 0;
      const next = mapOutsideBracketAndQuote(line, seg => {
        return seg.replace(/(^|[\s&;>ox\-=.|])end(?=$|[\s&;\[({:<>\-=.|])/g, (m, pre, off) => {
          changed = true;
          if (!firstCol) firstCol = off + pre.length + 1;
          return pre + repl;
        });
      });
      if (changed) {
        lines[i] = next;
        fixes.push({ line: i + 1, col: firstCol || 1, msg: T("Đổi id “end” (từ khoá) thành “{next}”.", { next: repl }) });
      }
    }
  }

  function mapOutsideBracketAndQuote(line, fn) {
    let out = "", buf = "", inQ = false, bDepth = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i - 1] !== "\\") {
        if (!inQ && bDepth === 0) { out += fn(buf); buf = ""; }
        inQ = !inQ; out += ch; continue;
      }
      if (inQ) { out += ch; continue; }
      if (ch === "[" || ch === "(" || ch === "{") {
        if (bDepth === 0) { out += fn(buf); buf = ""; }
        bDepth++; out += ch; continue;
      }
      if ((ch === "]" || ch === ")" || ch === "}") && bDepth > 0) {
        bDepth--; out += ch; continue;
      }
      if (bDepth > 0) { out += ch; continue; }
      buf += ch;
    }
    if (buf) out += fn(buf);
    return out;
  }

  const FLOW_ARROW_SPLIT = /(\s*(?:<-->|o--o|x--x|-\.->|-\.-|==>|===|-->|---|--o|--x|--\s+[^-\n]+?\s+-->|-\.\s+[^.\n]+?\s+\.->|==\s+[^=\n]+?\s+==>)\s*)/;

  // Rule 6: flowchart bare node ids containing spaces (e.g. Order Service --> Payment API)
  function fixSpacedNodeIds(lines, skip, fixes) {
    const map = new Map();
    const declared = new Set();
    const slug = raw => {
      if (map.has(raw)) return map.get(raw);
      let base = raw.trim().replace(/\s+/g, "_").replace(/[^A-Za-z0-9_]/g, "");
      if (!base) base = "node";
      if (base === "end") base = "end_";
      let id = base, n = 2;
      while ([...map.values()].includes(id)) id = `${base}_${n++}`;
      map.set(raw, id);
      return id;
    };

    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || /^\s*(?:subgraph|end|direction|linkStyle|class|accTitle|accDescr)\b/.test(lines[i])) continue;
      if (!ARROW_RE.test(lines[i])) continue;
      // Ignore inline %% comment when inspecting spaced node ids; fixInlineComments moves it last.
      const lead = /^\s*/.exec(lines[i])[0], rawBody = lines[i].slice(lead.length);
      const cIdx = findInlineComment(rawBody);
      const body = cIdx >= 0 ? rawBody.slice(0, cIdx) : rawBody;
      const tailComment = cIdx >= 0 ? rawBody.slice(cIdx) : "";
      const parts = body.split(FLOW_ARROW_SPLIT);
      if (parts.length < 3) continue;
      let changed = false;
      for (let k = 0; k < parts.length; k += 2) {
        let seg = parts[k], prePipe = "";
        if (k > 0) {
          const pm = /^(\|[^|]*\|\s*)/.exec(seg);
          if (pm) { prePipe = pm[1]; seg = seg.slice(prePipe.length); }
        }
        const subs = seg.split(/(\s*&\s*)/);
        for (let j = 0; j < subs.length; j += 2) {
          const s = subs[j].trim();
          if (!s || /^%%/.test(s)) continue;
          const m = /^([A-Za-z0-9_][^[\](){}|:;]*?)\s+([A-Za-z0-9_][^[\](){}|:;]*?)(\s*(?:[\[(>{][\s\S]*|:::[\w-]+)?)$/.exec(s);
          if (!m) continue;
          const rawId = `${m[1]} ${m[2]}`.trim(), suffix = m[3] || "";
          // Ignore valid edge label fragments or keywords.
          if (/^(?:--|\.\.|==|subgraph|end)\b/.test(rawId)) continue;
          const id = slug(rawId);
          const hasLabel = /^[\[(>{]/.test(suffix.trim());
          const next = hasLabel || declared.has(id) ? `${id}${suffix}` : `${id}["${escapeQuotes(rawId)}"]${suffix}`;
          declared.add(id);
          subs[j] = subs[j].replace(s, next);
          fixes.push({ line: i + 1, col: lines[i].indexOf(rawId) + 1, msg: T("Đổi id có dấu cách “{old}” thành “{next}”.", { old: rawId, next: id }) });
          changed = true;
        }
        parts[k] = prePipe + subs.join("");
      }
      if (changed) lines[i] = lead + parts.join("") + tailComment;
    }
  }

  // Rule 7: sequenceDiagram participant named `end` (outside block closers)
  function fixSequenceEndParticipant(lines, skip, fixes) {
    let depth = 0, used = false;
    const isCloser = new Array(lines.length).fill(false);
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      if (/^\s*(?:loop|alt|opt|par|critical|break|rect|box)\b/.test(lines[i])) { depth++; continue; }
      if (/^\s*end\s*$/.test(lines[i]) && depth > 0) { depth--; isCloser[i] = true; continue; }
      if (/^\s*(?:create\s+)?(?:participant|actor)\s+end(?:\s|$)/.test(lines[i]) ||
          /^\s*end\s*<?-{1,2}[>x)]{0,2}/.test(lines[i]) ||
          /<?-{1,2}[>x)]{0,2}\s*[+-]?\s*end\s*:/.test(lines[i]) ||
          /^\s*(?:activate|deactivate|destroy)\s+end\s*$/.test(lines[i]) ||
          /^\s*Note\s+(?:left of|right of|over)\s+[^:]*\bend\b[^:]*:/i.test(lines[i])) {
        used = true;
      }
    }
    if (!used) return;
    const repl = pickEndReplacement(lines);
    for (let i = 0; i < lines.length; i++) {
      if (skip[i] || isCloser[i]) continue;
      const line = lines[i];
      let next = line;
      next = next.replace(/^(\s*(?:create\s+)?(?:participant|actor)\s+)end(\s+as\s+)/, `$1${repl}$2`);
      if (next === line) next = next.replace(/^(\s*(?:create\s+)?(?:participant|actor)\s+)end\s*$/, `$1${repl} as end`);
      next = next.replace(/^(\s*(?:activate|deactivate|destroy)\s+)end(\s*)$/, `$1${repl}$2`);
      const colon = next.indexOf(":");
      const head = colon >= 0 ? next.slice(0, colon) : next;
      const tail = colon >= 0 ? next.slice(colon) : "";
      let nextHead = head;
      if (/^\s*Note\s+(?:left of|right of|over)\s+/i.test(head)) {
        nextHead = head.replace(/(^|[\s,])end(?=$|[\s,])/g, `$1${repl}`);
      } else if (/<?-{1,2}[>x)]{0,2}/.test(head)) {
        nextHead = head.replace(/(^|[\s+\->x)])end(?=$|[\s\-<])/g, `$1${repl}`);
      }
      next = nextHead + tail;
      if (next !== line) {
        lines[i] = next;
        fixes.push({ line: i + 1, col: line.indexOf("end") + 1, msg: T("Đổi participant “end” (từ khoá) thành “{next}”.", { next: repl }) });
      }
    }
  }

  // Rule 8: sequenceDiagram semicolons (remove trailing `;`, replace mid-line `;` with `,`)
  function fixSequenceSemicolons(lines, skip, fixes) {
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const line = lines[i];
      const colon = line.indexOf(":");
      if (colon < 0) continue;
      const head = line.slice(0, colon + 1), body = line.slice(colon + 1);
      if (!body.includes(";")) continue;
      const trimmedEnd = body.replace(/;\s*$/, "");
      const fixedBody = trimmedEnd.replace(/;/g, ",");
      lines[i] = head + fixedBody;
      fixes.push({ line: i + 1, col: colon + body.indexOf(";") + 2, msg: T("Bỏ/đổi dấu “;” trong tin nhắn sequenceDiagram.") });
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
    const SHAPED = /^(?:[A-Za-z0-9_.-]+)?(?:\(\(\([^)]*\)\)\)|\(\([^)]*\)\)|\([^)]*\)|\[\[[^\]]*\]\]|\[[^\]]*\]|\{\{[^}]*\}\}|\)[^(\n]*\()$/;
    for (let i = 0; i < lines.length; i++) {
      if (skip[i]) continue;
      const m = /^(\s*)(.+?)\s*$/.exec(lines[i]);
      if (!m) continue;
      const [, indent, body] = m;
      if (/^(?:mindmap|::icon\(|:::)/.test(body) || !/[()[\]]/.test(body)) continue;
      if (/^\[".*"\]$/.test(body) || SHAPED.test(body)) continue;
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

  // Rule 13: inline %% comments moved to the line above (runs last so earlier line numbers stay exact)
  function fixInlineComments(lines, skip, fixes) {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (skip[i]) continue;
      const line = lines[i], splitAt = findInlineComment(line);
      if (splitAt < 0) continue;
      const indent = /^\s*/.exec(line)[0];
      const before = line.slice(0, splitAt).replace(/\s+$/, "");
      const comment = line.slice(splitAt).trim();
      if (!before.trim()) continue;
      lines.splice(i, 1, indent + comment, before);
      fixes.push({ line: i + 1, col: splitAt + 1, msg: T("Chuyển chú thích %% cuối dòng lên dòng trên.") });
    }
  }

  function run(source) {
    const raw = String(source ?? "").replace(/\r\n?/g, "\n");
    const lines = raw.split("\n");
    const type = detectType(lines);
    const skip = skippableMap(lines);
    const fixes = [];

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
    fixInlineComments(lines, skip, fixes);

    fixes.sort((a, b) => a.line - b.line || a.col - b.col);
    return { code: lines.join("\n"), fixes };
  }

  return { run, detectType };
})();
if (typeof module !== "undefined") module.exports = { MermaidFix };
