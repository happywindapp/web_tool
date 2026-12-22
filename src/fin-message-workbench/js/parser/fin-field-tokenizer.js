// Block-4 text ⇒ fields, one line at a time (no nested regex): tag line opens a field, other lines continue it; splits ISO 15022 ":QUAL/[issuer]/value".
const FinFields = (() => {
  const isDigit = c => c >= "0" && c <= "9";
  const isUpper = c => c >= "A" && c <= "Z";
  const isQual = s => s.length === 4 && [...s].every(c => isUpper(c) || isDigit(c));
  const isIssuer = s => s.length <= 8 && [...s].every(c => isUpper(c) || isDigit(c));

  // ":NN:" or ":NNa:" at line start ⇒ { tag, rest }.
  function splitTag(line) {
    if (line.length < 4 || line[0] !== ":" || !isDigit(line[1]) || !isDigit(line[2])) return null;
    if (line[3] === ":") return { tag: line.slice(1, 3), rest: line.slice(4) };
    if (line.length >= 5 && isUpper(line[3]) && line[4] === ":") return { tag: line.slice(1, 4), rest: line.slice(5) };
    return null;
  }

  // Generic field "::QUAL//value" or "::QUAL/ISSUER/value"; the one-colon form ":QUAL//" is a dialect seen in samples (accepted, reported).
  function splitQualifier(tag, rest, add) {
    if (tag.length !== 3 || tag === "16R" || tag === "16S") return null;
    const canonical = rest[0] === ":";
    const s = canonical ? rest.slice(1) : rest;
    if (s.length < 5 || !isQual(s.slice(0, 4)) || s[4] !== "/") return null;
    const after = s.slice(5);
    if (!canonical) {
      if (after[0] !== "/") return null;
      add("warn", "fin.qual-single-colon", "Thiếu dấu : trước qualifier (chuẩn :{tag}::{qual}//)", { tag, qual: s.slice(0, 4) });
    }
    const skip = canonical ? 6 : 5;
    if (after[0] === "/") return { qual: s.slice(0, 4), issuer: "", head: skip + 1 };
    const k = after.indexOf("/");
    if (k > 0 && isIssuer(after.slice(0, k))) return { qual: s.slice(0, 4), issuer: after.slice(0, k), head: skip + k + 1 };
    add("warn", "fin.qual-single-slash", "Qualifier {qual} chỉ có một dấu / (chuẩn {qual}//)", { qual: s.slice(0, 4) });
    return { qual: s.slice(0, 4), issuer: "", head: skip };
  }

  // 32A "YYMMDDCCYamount," / 32B "CCYamount," ⇒ parts; anything else ⇒ "/"-separated parts of the first line for qualified fields.
  function subfieldsOf(tag, qual, value) {
    const first = value.split("\n")[0];
    if (tag === "32A" || tag === "32B") {
      const at = tag === "32A" ? 6 : 0;
      const head = first.slice(0, at), ccy = first.slice(at, at + 3), amt = first.slice(at + 3);
      const ok = [...head].every(isDigit) && ccy.length === 3 && [...ccy].every(isUpper) && amt !== "" && [...amt].every(c => isDigit(c) || c === ",");
      return ok ? (at ? [head, ccy, amt] : [ccy, amt]) : [];
    }
    return qual ? first.split("/") : [];
  }

  // body = block-4 text between "{4:" and "\n-}"; offsets map back to the original file through idx.pos.
  function tokenize(text, from, to, idx) {
    const fields = [], issues = [];
    let cur = null;
    const addAt = offset => (level, ruleId, msg, params) => issues.push(Object.assign({ level, ruleId, msg, params: params || {} }, idx.pos(offset)));
    for (let start = from; start <= to;) {
      let end = text.indexOf("\n", start);
      if (end < 0 || end > to) end = to;
      let line = text.slice(start, end);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      const t = splitTag(line);
      if (t) {
        const valueOffset = start + line.length - t.rest.length;
        cur = { tag: t.tag, qual: "", issuer: "", value: "", text: "", subfields: [], seq: "", pos: idx.pos(start), valuePos: idx.pos(valueOffset), lines: [{ raw: t.rest, offset: valueOffset }] };
        const q = splitQualifier(t.tag, t.rest, addAt(start));
        if (q) {
          Object.assign(cur, { qual: q.qual, issuer: q.issuer, valuePos: idx.pos(valueOffset + q.head) });
          cur.lines[0] = { raw: t.rest.slice(q.head), offset: valueOffset + q.head };
        }
        fields.push(cur);
      } else if (line.trim() === "") {
        if (cur && text[end] === "\n") addAt(start)("warn", "fin.blank-line", "Dòng trống giữa block 4 — đã bỏ qua");
      } else if (!cur) {
        addAt(start)("error", "fin.text-before-tag", "Có chữ trước tag đầu tiên của block 4");
      } else {
        if (":{}".includes(line[0])) addAt(start)("error", "fin.bad-tag-line", "Dòng bắt đầu bằng \"{c}\" nhưng không phải tag hợp lệ", { c: line[0] });
        cur.lines.push({ raw: line, offset: start });
      }
      start = end + 1;
    }
    for (const f of fields) finish(f, idx, addAt);
    return { fields, issues };
  }

  function finish(f, idx, addAt) {
    f.value = f.lines.map(l => l.raw).join("\n");
    f.subfields = subfieldsOf(f.tag, f.qual, f.value);
    f.text = VnTelex.decode(f.value);
    const seqTag = f.tag === "16R" || f.tag === "16S";
    if (!seqTag && f.value.trim() === "") addAt(f.lines[0].offset)("warn", "fin.empty-field", "Field :{tag}: không có giá trị", { tag: f.tag + (f.qual ? "::" + f.qual : "") });
    for (const l of f.lines) for (const k of VnTelex.problems(l.raw)) addAt(l.offset + k)("warn", "telex.unknown", "Dấu ? không mở mã telex hợp lệ (vd ?AW?, ?_38?)");
    f.lines = f.lines.map(l => ({ raw: l.raw, pos: idx.pos(l.offset) }));
  }

  return { tokenize };
})();
