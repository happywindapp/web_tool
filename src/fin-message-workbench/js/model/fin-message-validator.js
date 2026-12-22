// Checks one parsed message against its tab: header BICs, catalog shape (M fields, unexpected fields), formats, enums, charset, spec deviations.
// check() merges parser issues with its own and drops parser warnings the catalog explains (field allowed empty, dialect covered by a dev entry).
const FinValidate = (() => {
  const CCP_ACCOUNT_TYPES = ["PM", "CM", "CS", "PS", "FS", "R"];
  const DATE_TAGS = { "98A": 8, "98C": 8, "32A": 6 };
  const TIME_TAGS = new Set(["98C", "98E"]);
  // SWIFT network rule for references: no leading/trailing "/" and no "//".
  const REF_TAGS = new Set(["20", "20C", "21"]);
  const ROOT_CAUSE = new Set(["fin.qual-format", "fin.bad-tag-line"]);
  const FOLLOW_ON = new Set(["fin.format", "fin.field-unexpected", "fin.field-seq", "fin.field-order", "fin.enum",
    "fin.x-settle-before-trade", "fin.x-amount", "fin.x-currency", "fin.x-party-side", "fin.isin-check", "fin.lei-check"]);
  // Own references must fit 16x (CCP renderer rejects longer); VSD ACKs longer copies of its own refs and longer narratives (corpus 2026-12).
  const HARD_LENGTH = new Set(["20", "20C::SEME"]);
  const NON_ASCII = /[^\x00-\x7f]/;
  const byPos = (a, b) => a.line - b.line || a.col - b.col;

  function issueAt(out, level, at, ruleId, msg, params, extra) {
    out.push(Object.assign({ level, ruleId, msg, params: params || {} }, { line: at.line, col: at.col }, extra || {}));
  }

  const shapes = new WeakMap();
  let catalogKeys = null;
  // A qualifier stands in for another only when it is a real one (SELL for BUYR), not a typo (PRPE for PREP).
  const knownKey = key => FinFormats.has(key) || (catalogKeys || (catalogKeys = new Set(FinCatalog.types().flatMap(t => shapeOf(t).fields.map(f => f.key))))).has(key);

  // Catalog shape of a type (cached): expected fields with path, keys allowed anywhere (opt + dev fragments), equivalent keys from dev spec ⇔ code.
  function shapeOf(t) {
    if (shapes.has(t)) return shapes.get(t);
    const fields = FinCatalog.fields(t);
    const anywhere = new Set((t.opt || []).filter(e => !e.endsWith("/")).map(e => e.split("/").pop()));
    const alt = new Map();
    for (const d of t.dev || []) {
      const spec = FinDevRules.fragmentKeys(d.spec), code = FinDevRules.fragmentKeys(d.code);
      for (const k of spec.concat(code)) anywhere.add(k);
      for (const [a, b] of [[spec, code], [code, spec]]) for (const k of a) alt.set(k, (alt.get(k) || []).concat(b));
    }
    const shape = { fields, anywhere, alt, info: new Map(fields.map(f => [f.key, f])) };
    shapes.set(t, shape);
    return shape;
  }

  function checkShape(msg, t, v, out) {
    const { fields, anywhere, alt } = shapeOf(t);
    const at = (key, path) => fields.some(f => f.key === key && f.path === path);
    const tagAt = (tag, path) => fields.some(f => f.tag === tag && f.path === path);
    for (const f of fields) {
      if (f.mo !== "M" || v.all(f.key).some(it => it.f.seq === f.path)) continue;
      if ((alt.get(f.key) || []).some(k => v.has(k))) continue;
      // Same tag with another qualifier in the same sequence (seller 95R::SELL instead of buyer 95R::BUYR).
      if (v.items.some(it => it.f.tag === f.tag && it.f.seq === f.path && !at(it.key, f.path) && knownKey(it.key))) continue;
      issueAt(out, "error", msg.b2 ? msg.b2.pos : msg.pos, "fin.field-missing", "Thiếu field bắt buộc :{key}: trong sequence {seq}", { key: f.key, seq: f.path || "—" });
    }
    for (const it of v.items) {
      const path = it.f.seq;
      if (at(it.key, path) || anywhere.has(it.key) || (tagAt(it.f.tag, path) && it.key !== it.f.tag && knownKey(it.key))) continue;
      const want = fields.find(f => f.key === it.key);
      if (want) issueAt(out, "warn", it.f.pos, "fin.field-seq", "Field :{key}: nằm trong {seq}, mẫu loại điện đặt ở {want}", { key: it.key, seq: path || "—", want: want.path || "—" });
      else issueAt(out, "warn", it.f.pos, "fin.field-unexpected", "Field :{key}: không có trong mẫu loại điện này (sequence {seq})", { key: it.key, seq: path || "—" });
    }
  }

  // Per sequence instance (two LINK blocks are checked apart): a field repeated beyond the type's layout, then fields out of its order.
  function checkLayout(msg, t, v, out) {
    const { fields } = shapeOf(t), keyOf = new Map(v.items.map(it => [it.f, it.key]));
    const walk = node => {
      const want = fields.filter(f => f.path === node.path).map(f => f.key), seen = new Map();
      let last = -1, prev = "";
      for (const f of node.fields) {
        const key = keyOf.get(f), slots = want.reduce((a, k, i) => (k === key ? a.concat(i) : a), []);
        if (!slots.length) continue;
        const n = (seen.get(key) || 0) + 1;
        seen.set(key, n);
        if (n > slots.length) { issueAt(out, "error", f.pos, "fin.field-repeat", "Field :{key}: lặp {n} lần trong {seq} — loại điện này chỉ cho {max}", { key, n, max: slots.length, seq: node.path || "—" }); continue; }
        if (slots[n - 1] < last) issueAt(out, "warn", f.pos, "fin.field-order", "Field :{key}: phải đứng trước :{prev}: (thứ tự của loại điện)", { key, prev });
        else { last = slots[n - 1]; prev = key; }
      }
      node.children.forEach(walk);
    };
    walk(msg.tree);
  }

  function checkValues(msg, t, profile, v, out) {
    const info = t ? shapeOf(t).info : new Map();
    // Charset and length only bind the sender: VSD does not reject what VSD itself produced.
    const sending = !!msg.b2 && msg.b2.io === "I";
    for (const it of v.items) {
      const ci = info.get(it.key), value = it.value;
      if (value.trim() === "") continue;
      const bad = FinFormatCheck.badChar(value);
      if (bad && sending) issueAt(out, "warn", it.f.valuePos, "fin.charset", "Ký tự \"{c}\" ngoài bộ ký tự SWIFT X — VSD có thể từ chối (mã hoá telex, vd @ → (at))", { c: bad });
      const fmt = ci ? ci.fmt : FinFormats.fmt(it.key);
      let r = bad || NON_ASCII.test(value) ? null : FinFormatCheck.check(fmt, value);
      if (r && it.f.issuer) r = FinFormatCheck.check(fmt, it.f.value);
      if (r && r.rule !== "format" && !sending) r = null;
      if (r && r.rule === "length") issueAt(out, HARD_LENGTH.has(it.key) ? "error" : "warn", it.f.valuePos, "fin.length", "Field :{key}: vượt độ dài {fmt} (tính sau mã hoá telex)", { key: it.key, fmt: r.fmt });
      else if (r && r.rule === "line") issueAt(out, "warn", it.f.valuePos, "fin.line-length", "Field :{key}: có dòng dài hơn {fmt} cho phép, tổng vẫn trong giới hạn", { key: it.key, fmt: r.fmt });
      else if (r) issueAt(out, "warn", it.f.valuePos, "fin.format", "Field :{key}: không đúng định dạng {fmt}", { key: it.key, fmt: r.fmt });
      const n = DATE_TAGS[it.f.tag], head = FinIdentify.codeOf(value);
      if (n && /^\d+/.test(value) && !FinFormatCheck.validDate(value.slice(0, n))) issueAt(out, "error", it.f.valuePos, "fin.date", "Ngày {value} không hợp lệ ({fmt})", { value: value.slice(0, n), fmt: n === 8 ? "YYYYMMDD" : "YYMMDD" });
      else if (TIME_TAGS.has(it.f.tag) && /^\d{14}/.test(value) && !FinFormatCheck.validTime(value.slice(8, 14))) issueAt(out, "error", it.f.valuePos, "fin.time", "Giờ {value} không hợp lệ (HHMMSS)", { value: value.slice(8, 14) });
      if (REF_TAGS.has(it.f.tag) && (value[0] === "/" || value.endsWith("/") || value.includes("//"))) issueAt(out, "error", it.f.valuePos, "fin.ref-slash", "Tham chiếu :{key}: không được bắt đầu/kết thúc bằng / hoặc chứa //", { key: it.key });
      const enums = ci ? ci.enums : FinFormats.enums(it.key);
      // Enum applies only when the type's own sample value is a code of it (77E "CACODE:…" is a parameter list).
      const coded = !ci || FinIdentify.codeOf(ci.value) in enums;
      if (head && coded && Object.keys(enums).length && !(head in enums)) issueAt(out, "warn", it.f.valuePos, "fin.enum", "Giá trị {value} của :{key}: không có trong danh sách mã", { value: head, key: it.key });
      if (profile.id === "ccp" && ["25", "50K", "59"].includes(it.f.tag)) {
        const type = value.split("\n")[0].split(".")[1];
        if (type && !CCP_ACCOUNT_TYPES.includes(type)) issueAt(out, "warn", it.f.valuePos, "ccp.account-type", "Loại tài khoản {type} lạ (CCP dùng {list})", { type, list: CCP_ACCOUNT_TYPES.join(", ") });
      }
    }
  }

  function checkHeader(msg, profile, idr, out) {
    if (idr.other) {
      issueAt(out, "warn", msg.pos, "fin.profile-other", "Điện có BIC VSD của tab {other} — kiểm theo tab đang chọn ({profile})", { other: idr.other, profile: profile.id });
      return;
    }
    if (!msg.b2 || msg.kind === "ack") return;
    const bics = msg.b2.io === "I" ? [msg.b2.receiver.slice(0, 8)] : [msg.b1 && msg.b1.bic8, msg.b2.sender.slice(0, 8)];
    if (bics.every(Boolean) && !bics.some(b => profile.vsdBics.includes(b))) {
      issueAt(out, "warn", msg.b2.pos, "fin.vsd-bic", "Không thấy BIC VSD của tab ({list}) ở block 1/2", { list: profile.vsdBics.join(", ") });
    }
  }

  // Own issues only (no parser issues).
  function validate(msg, profileId, idr) {
    const out = [], profile = FinCatalog.profile(profileId), v = FinIdentify.view(msg), t = idr.type;
    checkHeader(msg, profile, idr, out);
    if (msg.kind === "ack") return out;
    if (!t && idr.head) issueAt(out, "warn", msg.b2 ? msg.b2.pos : msg.pos, "fin.type-unknown", "Không rõ loại điện {head}{sub} trong tab {profile}", { head: idr.head, sub: idr.sub ? "." + idr.sub : "", profile: profileId });
    if (t) { checkShape(msg, t, v, out); checkLayout(msg, t, v, out); }
    checkValues(msg, t, profile, v, out);
    out.push(...FinCrossRules.check(msg));
    for (const h of FinDevRules.detect(msg, profile, t, v)) {
      const d = h.dev, pos = h.at.length ? h.at[0].f.pos : msg.b2 ? msg.b2.pos : msg.pos;
      const msgKey = d.id.includes(".bug.") ? "Lỗi hệ thống đã biết — dạng đang gửi: {code} · đúng spec: {spec} ({ref})" : "Lệch spec VSDC — dạng hệ thống: {code} · spec: {spec} ({ref})";
      issueAt(out, "warn", pos, d.id, msgKey, { dev: d.id, code: d.code, spec: d.spec, ref: d.ref }, { covers: h.covers, coversLines: h.at.map(it => it.f.pos.line) });
    }
    return out;
  }

  // Parser issues + own issues, minus warnings explained by the catalog; sorted by position.
  function check(msg, profileId) {
    const idr = FinIdentify.identify(msg, profileId);
    const own = validate(msg, profileId, idr);
    const v = FinIdentify.view(msg);
    const empty = new Set(idr.type ? idr.type.empty || [] : []);
    const emptyLines = new Set(v.items.filter(it => empty.has(it.key)).map(it => it.f.pos.line));
    const covered = new Set(own.flatMap(x => (x.covers || []).flatMap(r => (x.coversLines.length ? x.coversLines : [x.line]).map(l => r + "@" + l))));
    // A line the parser already flags as a broken tag/qualifier gets no follow-on shape/format noise.
    const broken = new Set(msg.issues.filter(x => ROOT_CAUSE.has(x.ruleId)).map(x => x.line));
    const keep = x => !covered.has(x.ruleId + "@" + x.line) && !(x.ruleId === "fin.empty-field" && emptyLines.has(x.line))
      && !(FOLLOW_ON.has(x.ruleId) && broken.has(x.line));
    const issues = msg.issues.concat(own).filter(keep).sort(byPos);
    return { identity: idr, issues };
  }

  return { check, validate, shapeOf };
})();
