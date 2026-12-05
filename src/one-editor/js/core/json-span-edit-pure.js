// Exact-offset JSON editing: values / keys / items are spliced in place, so untouched numbers (> 2^53, 1.10), key order and whitespace stay as written.
const JsonSpan = (() => {
  const STR = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y, NUM = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y, LIT = /true|false|null/y, WS = /[ \t\r\n]*/y;
  const NUM_ALL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
  const splice = (text, from, to, ins) => text.slice(0, from) + ins + text.slice(to);

  // text → { t: obj | arr | str | num | lit, from, to, members?: [{ key, kfrom, kto, value }], items?: [node] }; throws on invalid JSON.
  function parse(text) {
    let i = 0;
    const fail = () => { throw new SyntaxError(T("JSON không hợp lệ ở vị trí {n}", { n: i })); };
    const ws = () => { WS.lastIndex = i; WS.exec(text); i = WS.lastIndex; };
    const tok = (re, t) => { re.lastIndex = i; const m = re.exec(text); if (!m) fail(); const n = { t, from: i, to: i + m[0].length }; i = n.to; return n; };
    const list = (n, close, each) => {
      i++; ws();
      if (text[i] === close) { i++; n.to = i; return n; }
      for (;;) {
        each(); ws();
        if (text[i] === ",") { i++; ws(); continue; }
        if (text[i] === close) { i++; n.to = i; return n; }
        fail();
      }
    };
    function value() {
      ws();
      const c = text[i];
      if (c === "{") {
        const n = { t: "obj", from: i, members: [] };
        return list(n, "}", () => {
          const k = tok(STR, "str"); ws();
          if (text[i] !== ":") fail();
          i++;
          n.members.push({ key: JSON.parse(text.slice(k.from, k.to)), kfrom: k.from, kto: k.to, value: value() });
        });
      }
      if (c === "[") { const n = { t: "arr", from: i, items: [] }; return list(n, "]", () => n.items.push(value())); }
      if (c === '"') return tok(STR, "str");
      if (c === "t" || c === "f" || c === "n") return tok(LIT, "lit");
      return tok(NUM, "num");
    }
    const root = value();
    ws();
    if (i < text.length) fail();
    return root;
  }

  const member = (obj, key) => obj?.t === "obj" ? obj.members.findLast(m => m.key === String(key)) : null;
  function at(root, path) {
    let n = root;
    for (const p of path) { n = n?.t === "obj" ? member(n, p)?.value : n?.t === "arr" ? n.items[+p] : null; if (!n) return null; }
    return n;
  }
  const kids = c => c.t === "obj" ? c.members.map(m => ({ from: m.kfrom, to: m.value.to })) : c.items;

  // Typed text → JSON text: a string cell stays a string as typed; a number / JSON cell refuses a typo instead of silently turning into a string ("…" forces a string).
  function valueText(raw, oldType) {
    const s = String(raw ?? ""), t = s.trim();
    if (oldType === "str") return JSON.stringify(s);
    if (NUM_ALL.test(t) || /^(?:true|false|null)$/.test(t)) return t;
    if (t.length > 1 && t[0] === "\"" && t.endsWith("\"")) { try { JSON.parse(t); return t; } catch { /* plain text */ } }
    if (/^[[{]/.test(t)) { try { parse(t); return t; } catch (e) { if (oldType === "json") throw e; } }
    if (oldType === "num") throw new SyntaxError(T("“{v}” không phải số — muốn lưu dạng chuỗi thì gõ trong dấu nháy kép \"…\".", { v: t }));
    if (oldType === "json") throw new SyntaxError(T("Ô này là object / mảng — gõ JSON hợp lệ, hoặc gõ trong dấu nháy kép \"…\" để lưu dạng chuỗi."));
    return JSON.stringify(s);
  }

  // Node → text for an input box: strings unquoted, everything else as written (compacted).
  const display = (text, n) => n.t === "str" ? JSON.parse(text.slice(n.from, n.to)) : n.t === "obj" || n.t === "arr" ? reindent(text.slice(n.from, n.to), null).trim() : text.slice(n.from, n.to);
  const typeOf = n => n.t === "str" ? "str" : n.t === "num" ? "num" : n.t === "lit" ? "lit" : "json";

  function setValue(text, path, raw, oldType) {
    const n = at(parse(text), path);
    return n ? splice(text, n.from, n.to, valueText(raw, oldType ?? typeOf(n))) : null;
  }

  // Inserts itemText as child #idx of container c, copying the separator style already used there.
  function insertAt(text, c, idx, itemText) {
    const k = kids(c);
    if (!k.length) return splice(text, c.from + 1, c.to - 1, itemText);
    const lead = text.slice(c.from + 1, k[0].from), sep = k.length > 1 ? text.slice(k[0].to, k[1].from) : lead.includes("\n") ? "," + lead : ", ";
    if (idx >= k.length) return splice(text, k[k.length - 1].to, k[k.length - 1].to, sep + itemText);
    return splice(text, k[idx].from, k[idx].from, itemText + sep);
  }
  function removeAt(text, c, idx) {
    const k = kids(c);
    if (!k[idx]) return null;
    if (k.length === 1) return splice(text, c.from + 1, c.to - 1, "");
    return idx < k.length - 1 ? splice(text, k[idx].from, k[idx + 1].from, "") : splice(text, k[idx - 1].to, k[idx].to, "");
  }
  const colonOf = (text, obj) => { const m = obj?.members?.[0]; return m ? text.slice(m.kto, m.value.from) : ": "; };

  // Same layout as node n with every leaf value emptied (a new row shaped like its neighbour).
  function blankLike(text, n) {
    let out = text.slice(n.from, n.to);
    for (const m of [...n.members].reverse()) out = splice(out, m.value.from - n.from, m.value.to - n.from, '""');
    return out;
  }

  // Token-preserving re-layout: unit = "  " / "\t" pretty, null = compact.
  function reindent(text, unit) {
    parse(text);
    let out = "", depth = 0, i = 0;
    const nl = () => unit == null ? "" : "\n" + unit.repeat(depth);
    while (i < text.length) {
      const c = text[i];
      if (c === '"') { STR.lastIndex = i; STR.exec(text); out += text.slice(i, STR.lastIndex); i = STR.lastIndex; continue; }
      if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
      if (c === "{" || c === "[") {
        let j = i + 1;
        while (/\s/.test(text[j] || "")) j++;
        if (text[j] === (c === "{" ? "}" : "]")) { out += c + text[j]; i = j + 1; continue; }
        depth++; out += c + nl(); i++; continue;
      }
      if (c === "}" || c === "]") { depth--; out += nl() + c; i++; continue; }
      if (c === ",") { out += "," + nl(); i++; continue; }
      if (c === ":") { out += unit == null ? ":" : ": "; i++; continue; }
      out += c; i++;
    }
    return out + "\n";
  }
  const indentUnit = text => /\n([ \t]+)\S/.exec(String(text || ""))?.[1] || "  ";

  return { parse, at, member, valueText, display, typeOf, setValue, insertAt, removeAt, colonOf, blankLike, reindent, indentUnit, splice };
})();
