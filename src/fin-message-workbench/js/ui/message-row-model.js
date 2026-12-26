// FinMessage + FinValidate.check result ⇒ one row of the message list (no DOM): I/O, MT, catalog type, reference, date, security, quantity/amount, issue counts; CSV / JSON export shapes.
const FinRows = (() => {
  const field = (m, tag, qual) => m.fields.find(f => f.tag === tag && (qual === undefined || f.qual === qual));
  const firstOf = (m, pairs) => { for (const [tag, qual] of pairs) { const f = field(m, tag, qual); if (f && f.text.trim()) return f; } return null; };
  const L = lang => (lang === "en" ? 1 : 0);

  const ackLabel = m => m.ack && m.ack.status ? m.ack.status + (m.ack.code ? ` [${m.ack.code}]` : "") : "ACK/NAK ?";
  const fill = (key, p) => key.replace(/\{(\w+)\}/g, (_, x) => p[x]);
  // Type shown in the list: catalog name of the tab, ACK/NAK with its code, or "unknown" + block-2 head (".sub" for MT598); t = UI translator (T).
  function typeOf(m, idr, lang, t = fill) {
    if (m.kind === "ack") return { key: m.ack && m.ack.status ? m.ack.status : "ACK/NAK", label: ackLabel(m), sampled: true };
    const type = idr && idr.type, head = idr ? idr.head + (idr.sub ? "." + idr.sub : "") : "";
    if (type) return { key: type.id, label: type.name[L(lang)], sampled: !!type.sampled };
    return { key: "?" + head, label: t("Không rõ loại {head}", { head: head || "?" }), sampled: true, unknown: true };
  }

  const ymd = s => /^\d{8}/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : /^\d{6}$/.test(s) ? `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}` : s;

  function date(m) {
    if (m.kind === "ack") { const t = m.ack ? m.ack.time : ""; return /^\d{8} /.test(t) ? ymd(t) + t.slice(8) : t; }
    const f = firstOf(m, [["98A", "SETT"], ["98A", "ESET"], ["98C", "TRAD"], ["98A", "PREP"], ["98A"], ["98C"]]);
    if (f) return ymd(f.text.trim().slice(0, 8));
    const a = field(m, "32A");
    return a && a.subfields.length ? ymd(a.subfields[0]) : "";
  }

  // "500000000," / "1234,5" (SWIFT decimal comma) ⇒ number for display; anything else (1E5, 0x10, blanks) stays as written.
  const amount = (v, fmt) => /^\d+(,\d*)?$/.test(v) ? fmt(Number(v.replace(",", "."))) : v;

  function qtyAmt(m, fmt) {
    const out = [];
    const q = field(m, "36B");
    if (q && q.subfields.length >= 2) out.push(`${amount(q.subfields[1], fmt)} ${q.subfields[0]}`);
    const s = firstOf(m, [["19A", "SETT"], ["19A"]]);
    const cash = s ? /^N?([A-Z]{3})([\d,]+)$/.exec(s.subfields[0] || "") : null;
    if (cash) out.push(`${amount(cash[2], fmt)} ${cash[1]}`);
    const a = field(m, "32A") || field(m, "32B");
    if (a && a.subfields.length >= 2) out.push(`${amount(a.subfields[a.subfields.length - 1], fmt)} ${a.subfields[a.subfields.length - 2]}`);
    return out.join(" · ");
  }

  function security(m) {
    const f = field(m, "35B");
    const first = f ? f.text.split("\n")[0].trim() : "";
    return first.split(/[/ ]/).filter(Boolean).pop() || "";
  }

  const count = (issues, level) => issues.filter(x => x.level === level).length;
  const bicsOf = m => [m.b1 && m.b1.bic8, m.b2 && m.b2.receiver.slice(0, 8), m.b2 && m.b2.sender.slice(0, 8)].filter(Boolean);
  // "Mine" = the member BIC set in ⚙ appears in block 1/2 (an ACK/NAK follows the message it echoes).
  const mine = (m, member, msgs) => {
    if (!member) return false;
    const src = m.kind === "ack" && m.ack && msgs && msgs[m.ack.echoIndex] ? msgs[m.ack.echoIndex] : m;
    return bicsOf(src).includes(member.slice(0, 8));
  };

  // chk: FinValidate.check(m, tab) (its issues include the parser's); o: { fmt (number formatter of the UI language), lang, t (translator) }.
  function row(m, chk, o = {}) {
    const fmt = o.fmt || String;
    const ref = m.kind === "ack" ? "" : (firstOf(m, [["20C", "SEME"], ["20"]]) || { text: "" }).text.trim();
    const t = typeOf(m, chk && chk.identity, o.lang, o.t), issues = chk ? chk.issues : m.issues;
    return {
      n: m.index + 1, io: m.kind === "ack" ? "" : m.b2 ? m.b2.io : "", mt: m.kind === "ack" ? "F21" : m.b2 ? m.b2.mt : "",
      type: t.label, typeKey: t.key, sampled: t.sampled, unknown: !!t.unknown,
      ref, date: date(m), sec: security(m), amt: qtyAmt(m, fmt), e: count(issues, "error"), w: count(issues, "warn"),
    };
  }

  // FinValidate must not take the whole list down: a crash on one message becomes an error on that message.
  function checkSafe(m, tab) {
    try { return FinValidate.check(m, tab); } catch (e) {
      console.error("FinValidate.check failed on message", m.index + 1, e);
      const issue = { level: "error", line: m.pos.line, col: m.pos.col, ruleId: "ui.check-failed", msg: "Lỗi nội bộ khi kiểm điện này: {msg}", params: { msg: String(e && e.message) } };
      return { identity: { type: null, profile: tab, head: FinIdentify.headOf(m), sub: "", sampled: true, other: null }, issues: m.issues.concat(issue) };
    }
  }

  // Parse + validate + batch checks + chains + rows of a text for one tab; o: { fix(result, raw) (UI divider filter), member, fmt, lang, t }.
  function analyse(raw, tab, o = {}) {
    const result = (o.fix || (r => r))(FinBlocks.parse(raw), raw), msgs = result.messages;
    const chks = msgs.map(m => checkSafe(m, tab));
    if (typeof FinBatchCheck !== "undefined") FinBatchCheck.apply(msgs, chks);
    if (typeof FinValueCheck !== "undefined") FinValueCheck.apply(msgs, chks);
    const chains = FinChain.link(msgs);
    const rows = msgs.map((m, i) => Object.assign(row(m, chks[i], o), { mine: mine(m, o.member, msgs), chain: chains.chainOf[i] }));
    return { result, msgs, chks, chains, rows };
  }

  // Excel keeps wire values: long digit runs, leading zeros, decimal commas and dates are written as ="…"; = + - @ starts are defused.
  // Whole-value matches only: a value that merely starts like a date (":20C::SEME//12:34\",=1+1") must not become a formula.
  const excelExact = v => /^(\d{12,}|0\d+|\d+,\d*|\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?|\d{1,2}:\d{2}(:\d{2})?)$/.test(v);
  function cell(v) {
    v = String(v ?? "");
    if (excelExact(v)) return `"=""${v}"""`;
    const s = /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  const csv = (head, body) => String.fromCharCode(0xFEFF) + [head, ...body].map(r => r.map(cell).join(",")).join("\r\n");

  // Short JSON of a message: headers, fields (raw + decoded), sequence tree by field index, catalog type, issues; say(issue) ⇒ translated text.
  function toJson(m, chk, say = x => x.msg, lang = "vi") {
    const idx = new Map(m.fields.map((f, k) => [f, k]));
    const node = n => ({ seq: n.name, fields: n.fields.map(f => idx.get(f)), children: n.children.map(node) });
    const t = chk && chk.identity && chk.identity.type;
    return {
      n: m.index + 1, kind: m.kind, type: t ? { id: t.id, name: t.name[L(lang)], sampled: !!t.sampled } : null,
      b1: m.b1 ? m.b1.raw : null, b2: m.b2 ? m.b2.raw : null, b3: m.b3.map(s => ({ tag: s.tag, value: s.value })), b5: m.b5 ? m.b5.map(s => ({ tag: s.tag, value: s.value })) : null,
      ack: m.kind === "ack" && m.ack ? { status: m.ack.status, code: m.ack.code, reason: m.ack.reason, time: m.ack.time, echo: m.ack.echoIndex >= 0 ? m.ack.echoIndex + 1 : null } : undefined,
      fields: m.fields.map(f => ({ tag: f.tag, qual: f.qual || undefined, value: f.value, text: f.text !== f.value ? f.text : undefined, seq: f.seq || undefined, line: f.pos.line })),
      tree: m.tree ? m.tree.children.map(node) : [],
      issues: (chk ? chk.issues : m.issues).map(x => ({ level: x.level, line: x.line, col: x.col, ruleId: x.ruleId, message: say(x) })),
    };
  }

  return { row, typeOf, mine, count, csv, toJson, analyse };
})();
