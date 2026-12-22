// Meaning of headers, sequences and fields of a message (catalog type first, shared SWIFT dictionary as fallback) + a one-line business summary.
// Texts are [vi, en] pairs; lang = "vi" | "en" where a single string is returned.
const FinExplain = (() => {
  const L = lang => (lang === "en" ? 1 : 0);
  const decoded = it => VnTelex.decode(it.value).trim();
  const amount = s => s.replace(/,$/, "");
  const PRIORITY = { N: ["Thường", "Normal"], U: ["Khẩn", "Urgent"], S: ["Hệ thống", "System"] };
  const SERVICE = { "01": ["Điện nghiệp vụ", "Business message"], "21": ["ACK / NAK", "ACK / NAK"] };

  const enumsOf = (t, key) => (t && t.enums && t.enums[key] ? FinFormats.parseEnum(t.enums[key]) : FinFormats.enums(key));
  const meanOf = (t, key) => (t && t.mean && t.mean[key]) || FinFormats.mean(key);
  const fmtOf = (t, key) => (t && t.fmt && t.fmt[key]) || FinFormats.fmt(key);

  // One entry per block-4 field in order, 16R/16S included: {f, key, mean, fmt, code, seq}.
  function fields(msg, t) {
    const v = FinIdentify.view(msg), byField = new Map(v.items.map(it => [it.f, it]));
    return msg.fields.map(f => {
      if (f.tag === "16R" || f.tag === "16S") {
        const name = f.value.trim(), seq = FinFormats.seq(name);
        const open = f.tag === "16R";
        return { f, key: f.tag, mean: seq ? seq.map((s, i) => `${[open ? "Mở" : "Đóng", open ? "Start" : "End"][i]}: ${s}`) : null, fmt: "", code: null, seq };
      }
      const it = byField.get(f), key = it.key;
      return { f, key, mean: meanOf(t, key), fmt: fmtOf(t, key), code: enumsOf(t, key)[FinIdentify.codeOf(it.value)] || null, seq: null };
    });
  }

  // Block 1 / block 2 parts with labels: [{label:[vi,en], value, note?:[vi,en]}].
  function header(msg) {
    const out = [], add = (vi, en, value, note) => { if (value) out.push({ label: [vi, en], value, note: note || null }); };
    const b1 = msg.b1, b2 = msg.b2;
    if (b1) {
      add("Ứng dụng · dịch vụ", "Application · service", b1.appId + b1.service, SERVICE[b1.service]);
      add("Địa chỉ LT", "LT address", b1.ltAddress, [`BIC ${b1.bic8} · LT ${b1.lt} · chi nhánh ${b1.branch}`, `BIC ${b1.bic8} · LT ${b1.lt} · branch ${b1.branch}`]);
      add("Phiên · số thứ tự", "Session · sequence", b1.session && `${b1.session} · ${b1.sequence}`);
    }
    if (b2) {
      add("Chiều", "Direction", b2.io, b2.io === "I" ? ["Gửi đi (Input)", "Sent (input)"] : ["Nhận về (Output)", "Received (output)"]);
      add("Loại điện", "Message type", "MT" + b2.mt);
      add("Bên nhận", "Receiver", b2.receiver);
      add("Bên gửi (MIR)", "Sender (MIR)", b2.sender);
      add("Giờ nhập · MIR", "Input time · MIR", b2.inputTime && `${b2.inputTime} · ${b2.mir}`);
      add("Ngày · giờ nhận", "Output date · time", b2.outputDate && `${b2.outputDate} · ${b2.outputTime}`);
      add("Ưu tiên", "Priority", b2.priority, PRIORITY[b2.priority]);
    }
    return out;
  }

  // Facts for the summary, first matching field per row: [tag or key, label vi, label en, format].
  const FACTS = [
    ["25D", "trạng thái", "status", (it, t) => (enumsOf(t, it.key)[FinIdentify.codeOf(it.value)] || [decoded(it)])],
    ["22H::BUSE", "chiều", "side", (it, t) => (enumsOf(t, it.key)[FinIdentify.codeOf(it.value)] || [decoded(it)])],
    ["35B", "mã", "code", it => decoded(it).replace(/^ISIN /, "").replace(/^\/[A-Z]{2}\//, "")],
    ["36B", "SL", "qty", it => { const [unit, qty] = decoded(it).split("/"); return qty ? `${qty} ${unit}` : unit; }],
    ["32A", "tiền", "amount", it => decoded(it).replace(/^(\d{6})([A-Z]{3})(.*)$/, (_, d, c, a) => `${amount(a)} ${c} (${d})`)],
    ["32B", "tiền", "amount", it => decoded(it).replace(/^([A-Z]{3})(.*)$/, (_, c, a) => `${amount(a)} ${c}`)],
    ["19A", "giá trị", "amount", it => decoded(it).replace(/^(N?)([A-Z]{3})(.*)$/, (_, n, c, a) => `${n ? "-" : ""}${amount(a)} ${c}`)],
    ["97A", "TK", "acct", decoded],
    ["25", "TK", "acct", decoded],
    ["59", "TK nhận", "to acct", decoded],
    ["98A::SETT", "ngày TT", "settle", decoded],
    ["98A::ESET", "ngày hạch toán", "posted", decoded],
    ["70D::REAS", "lý do", "reason", decoded],
  ];

  function summary(msg, identity, lang) {
    const l = L(lang), t = identity && identity.type, v = FinIdentify.view(msg);
    if (msg.kind === "ack") {
      const a = msg.ack, nak = a.code ? FinFormats.nak(a.code) : null;
      if (a.status === "ACK") return [`ACK — đã tiếp nhận${a.time ? " lúc " + a.time : ""}`, `ACK — accepted${a.time ? " at " + a.time : ""}`][l];
      return [`NAK — bị từ chối`, `NAK — rejected`][l] + (a.code ? ` [${a.code}]` : "") + (nak ? " " + nak[l] : "") + (a.reason ? ": " + a.reason : "");
    }
    const facts = [];
    for (const [k, vi, en, fmt] of FACTS) {
      const it = k.includes("::") ? v.item(k) : v.items.find(x => x.f.tag === k);
      if (!it || !it.value.trim()) continue;
      const val = fmt(it, t);
      facts.push(`${[vi, en][l]} ${Array.isArray(val) ? val[l] || val[0] : val}`);
      if (facts.length === 5) break;
    }
    const ref = v.get("20") || v.get("20C::SEME") || v.get("20C::CORP");
    if (ref) facts.push(`ref ${ref.trim()}`);
    const head = identity ? identity.head + (identity.sub ? "." + identity.sub : "") : "";
    const name = t ? t.name[l] : [`Không rõ loại ${head}`, `Unknown type ${head}`][l];
    return facts.length ? `${name} — ${facts.join(" · ")}` : name;
  }

  // Catalog dev/bug entry behind a ruleId (issue.params.dev), for the "lệch spec" note.
  function dev(id) {
    const all = FinCatalog.profiles().flatMap(p => p.dev).concat(FinCatalog.types().flatMap(t => t.dev || []));
    return all.find(d => d.id === id) || null;
  }

  return { fields, header, summary, dev, nak: code => FinFormats.nak(code) };
})();
