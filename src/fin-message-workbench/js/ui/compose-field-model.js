// Compose form without DOM: catalog fields ⇒ form fields, typed text ⇄ raw FIN value (telex), per-field checks, header parts, clone; member BIC only joins at compose time.
const FinComposeForm = (() => {
  const DEMO_BIC = "VSDDEMXX";
  // Narrative fields where VSD escapes "/" (names, addresses, reasons); 70E::ADTX carries "TYPE//X" lines so "/" stays a separator there.
  const FREE = /^(95Q|94G|70[CDE])(::|$)/;
  // Dialect default ⇒ shape regex: digit runs ⇒ \d+, other alphanumeric runs ⇒ [A-Z0-9]+, punctuation literal.
  const shapeOf = v => new RegExp("^" + v.replace(/[A-Z0-9]+|[^A-Z0-9]/g, m => (/^\d+$/.test(m) ? "\\d+" : /^[A-Z0-9]/.test(m) ? "[A-Z0-9]+" : m.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))) + "$");
  const isFree = (key, vf) => /\d+\*\d+x$/.test(vf) && FREE.test(key) && key !== "70E::ADTX";

  // ACK/NAK: the NAK form walks the catalog nak body.
  const bodyOf = (t, nak) => (t.ack && nak ? { ...t, body: t.nak } : t);

  function fields(t, nak) {
    return FinCatalog.fields(bodyOf(t, nak)).map((f, i) => {
      const vf = FinFormatCheck.valueFormat(f.fmt || ""), codes = Object.keys(f.enums || {});
      const ls = /(\d+)\*(\d+)x$/.exec(vf), one = /^(\d+)x$/.exec(vf);
      const kind = /^8!n/.test(vf) && /^(98|177)/.test(f.tag) ? "date8" : /^6!n3!a/.test(vf) ? "date6" : "text";
      return {
        i, key: f.key, tag: f.tag, qual: f.qual, path: f.path, required: f.mo === "M", fmt: f.fmt || "", vf, mean: f.mean, enums: f.enums || {},
        select: codes.length > 0 && codes.includes(f.value), kind, free: isFree(f.key, vf), mayBeEmpty: f.mayBeEmpty,
        // The catalog default follows the system dialect (catalog dev entry) ⇒ values shaped like it pass too; the preview still warns.
        dialect: FinFormatCheck.check(f.fmt || "", f.value)?.rule === "format" ? shapeOf(f.value) : null,
        lines: ls ? +ls[1] : one ? 1 : 0, width: ls ? +ls[2] : one ? +one[1] : 0, def: f.value,
      };
    });
  }

  const bicOk = b => /^[A-Z]{6}[A-Z0-9]{2}$/.test(b || "");
  const member = (v, bic) => (bicOk(bic) && bic !== DEMO_BIC ? v.replaceAll(DEMO_BIC, bic) : v);
  // Stored values never hold the real member BIC: it is put back to the placeholder before saving / sharing.
  const unmember = (v, bic) => (bicOk(bic) && bic !== DEMO_BIC ? v.replaceAll(bic, DEMO_BIC) : v);

  // Raw value ⇒ text shown in the form (telex decoded, member BIC filled in).
  const shown = (f, raw, bic) => VnTelex.decode(member(raw, bic));

  // Typed text ⇒ {raw, bad}; raw is what goes into the message, bad = characters VSD does not take (kept, reported).
  function encode(f, text) {
    const r = FinCompose.encodeText(String(text ?? "").replace(/\r\n?/g, "\n"), f.free);
    return { raw: r.text, bad: r.bad };
  }

  // Length after encoding: {len, max} for one-line fields, {lines, maxLines, longest, width} for n*35x.
  function counter(f, raw) {
    if (!f.width) return null;
    const ls = raw.split("\n");
    return f.lines > 1 ? { lines: ls.length, maxLines: f.lines, longest: Math.max(...ls.map(l => l.length)), width: f.width } : { len: raw.length, max: f.width };
  }

  // "20260102", "20260102093000", "20260102 10:15:00", "260102VND…" ⇒ "02/01/2026 09:30:00"; "" when not a date field, null when no such day.
  function dateText(f, raw) {
    if (f.kind === "text") return "";
    const long = f.kind === "date8", d = raw.slice(0, long ? 8 : 6);
    if (!FinFormatCheck.validDate(d)) return null;
    const y = long ? d.slice(0, 4) : "20" + d.slice(0, 2), md = d.slice(long ? 4 : 2);
    const rest = long ? raw.slice(8).replace(/^ /, "") : "", hms = /^(\d\d):?(\d\d):?(\d\d)/.exec(rest);
    return `${md.slice(2)}/${md.slice(0, 2)}/${y}` + (hms ? ` ${hms[1]}:${hms[2]}:${hms[3]}` : "");
  }

  // First problem of a field the user filled: {msg, params} (msg = Vietnamese I18n key) or null.
  function check(f, raw, bad) {
    if (raw.trim() === "") return f.required && !f.mayBeEmpty ? { msg: "Bắt buộc (M) — không được để trống.", params: {} } : null;
    if (bad && bad.length) return { msg: "Ký tự VSD không nhận: {chars}", params: { chars: [...new Set(bad.map(b => b.char))].join(" ") } };
    if (f.select) return Object.hasOwn(f.enums, raw) ? null : { msg: "Mã {code} không có trong danh sách.", params: { code: raw } };
    if (f.lines <= 1 && raw.includes("\n")) return { msg: "Ô một dòng không được xuống dòng.", params: {} };
    const r = FinFormatCheck.check(f.fmt, raw), c = counter(f, raw);
    if (r && r.rule === "line") return { msg: "Dòng dài hơn {width} ký tự sau mã hoá.", params: { width: f.width } };
    if (r && r.rule === "length" && c) return c.max ? { msg: "Dài {len} ký tự sau mã hoá — tối đa {max}.", params: c } : { msg: "Quá {lines} dòng × {width} ký tự sau mã hoá.", params: { lines: f.lines, width: f.width } };
    if (r && !(f.dialect && f.dialect.test(raw))) return { msg: "Sai định dạng {fmt}.", params: { fmt: r.fmt } };
    if (dateText(f, raw) === null) return { msg: "Ngày không tồn tại.", params: {} };
    return null;
  }

  // Editable header parts (block 1 session/ISN; block 2 date/time of a full VSD output header) with their defaults.
  function header(t) {
    const h = FinCatalog.header(t), out = [{ id: "session", fmt: "4!n", def: h.b1.slice(15, 19) }, { id: "seq", fmt: "6!n", def: h.b1.slice(19, 25) }];
    const m = /^O\d{3}(\d{4})(\d{6})/.exec(h.b2 || "");
    if (m && h.b2.length > 30) out.push({ id: "date", fmt: "6!n", def: m[2] }, { id: "time", fmt: "4!n", def: m[1] });
    return out;
  }
  const headProblem = (part, v) => {
    if (!new RegExp(`^\\d{${part.fmt[0]}}$`).test(v)) return { msg: "Sai định dạng {fmt}.", params: { fmt: part.fmt } };
    if (part.id === "date" && !FinFormatCheck.validDate(v)) return { msg: "Ngày không tồn tại.", params: {} };
    if (part.id === "time" && (+v.slice(0, 2) > 23 || +v.slice(2) > 59)) return { msg: "Giờ không hợp lệ.", params: {} };
    return null;
  };

  // Field holding the message reference bumped by "Nhân bản" (:20: or SEME); -1 for ACK/NAK.
  const refIndex = list => list.findIndex(f => f.key === "20" || f.key === "20C::SEME");

  // state {values:{i: raw}, off:[i], head:{}, nak, echo} ⇒ FinCompose.compose options; the member BIC is applied here only.
  function composeOpts(state, bic) {
    const values = {};
    for (const [i, v] of Object.entries(state.values || {})) values[i] = member(v, bic);
    for (const i of state.off || []) values[i] = null;
    return { values, memberBic: bicOk(bic) ? bic : "", nak: !!state.nak, head: state.head && Object.keys(state.head).length ? state.head : undefined, echo: member(state.echo || "", bic) };
  }

  // Next state after "Nhân bản": same form, reference + 1 (keeps the width).
  function clone(state, list) {
    const k = refIndex(list);
    if (k < 0) return state;
    const cur = state.values?.[k] ?? list[k].def;
    return { ...state, values: { ...state.values, [k]: FinCompose.nextRef(cur.trim()) } };
  }

  return { fields, shown, encode, counter, dateText, check, header, headProblem, refIndex, composeOpts, clone, member, unmember, bicOk, DEMO_BIC };
})();
