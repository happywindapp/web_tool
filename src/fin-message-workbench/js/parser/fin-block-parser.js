// .fin text ⇒ messages with headers, ACK/NAK, block-4 fields and 16R/16S tree; every part keeps {line, col} of the original text.
// Hợp đồng đầu ra (phase 02b + 03 dùng đúng các kiểu này):
// @typedef {{line:number, col:number}} FinPos — 1-based trên văn bản gốc (chưa bỏ CR, chưa NFC); col tính theo UTF-16.
// @typedef {{level:"error"|"warn", line:number, col:number, msg:string, params:Object, ruleId:string}} FinIssue — msg là khoá I18n tiếng Việt, "{x}" thay bằng params.x.
// @typedef {{tag:string, value:string, pos:FinPos}} FinSubField — block 3, 5 và block 4 hệ thống của ACK/NAK.
// @typedef {{raw:string, appId:string, service:string, ltAddress:string, bic8:string, lt:string, branch:string, session:string, sequence:string, pos:FinPos}} FinBasicHeader
// @typedef {{raw:string, io:"I"|"O", mt:string, receiver:string, sender:string, priority:string, inputTime:string, mir:string, outputDate:string, outputTime:string, pos:FinPos}} FinAppHeader — trường không có ⇒ "".
// @typedef {{tag:string, qual:string, issuer:string, value:string, text:string, subfields:string[], seq:string, pos:FinPos, valuePos:FinPos, lines:{raw:string, pos:FinPos}[]}} FinField — value thô (telex), text đã giải mã + NFC; gồm cả 16R/16S.
// @typedef {{name:string, path:string, pos:FinPos|null, endPos:FinPos|null, fields:FinField[], children:FinSeqNode[]}} FinSeqNode — gốc có name "".
// @typedef {{status:"ACK"|"NAK"|"", code:string, reason:string, time:string, echoIndex:number}} FinAck — echoIndex = chỉ số điện gốc ngay sau (-1 nếu không có).
// @typedef {{index:number, kind:"msg"|"ack", raw:string, pos:FinPos, endPos:FinPos, b1:FinBasicHeader|null, b2:FinAppHeader|null, b3:FinSubField[], b5:FinSubField[]|null, system:FinSubField[], fields:FinField[], tree:FinSeqNode, ack:FinAck|null, ackIndex:number, issues:FinIssue[]}} FinMessage — ackIndex = ACK/NAK đứng trước (-1).
// @typedef {{messages:FinMessage[], issues:FinIssue[], eol:"LF"|"CRLF"|"mixed"|"none"}} FinParseResult — issues ngoài mọi điện (ký tự lạ giữa điện, EOL lẫn lộn).
const FinBlocks = (() => {
  const digits = s => s !== "" && [...s].every(c => c >= "0" && c <= "9");
  const isAlpha = c => c >= "A" && c <= "Z", isAlnum = c => isAlpha(c) || (c >= "0" && c <= "9");
  const at = (pos, i) => ({ line: pos.line, col: pos.col + i });
  // LT address = bank 4 letters · country 2 letters · location 2 · LT code 1 letter · branch 3 (A = letter, C = letter/digit).
  const LT_SHAPE = "AAAAAACCACCC";
  const LT_MSG = {
    b1: "Địa chỉ LT block 1 sai ở ký tự {n} \"{c}\" — chuẩn BIC8 (6 chữ in hoa + 2 chữ/số) + mã LT (chữ) + chi nhánh 3 ký tự",
    to: "Địa chỉ nhận block 2 sai ở ký tự {n} \"{c}\" — chuẩn BIC8 (6 chữ in hoa + 2 chữ/số) + mã LT (chữ) + chi nhánh 3 ký tự",
    from: "Địa chỉ gửi block 2 sai ở ký tự {n} \"{c}\" — chuẩn BIC8 (6 chữ in hoa + 2 chữ/số) + mã LT (chữ) + chi nhánh 3 ký tự",
  };
  function ltAddress(addr, offset, pos, add, ruleId, where) {
    for (let i = 0; i < addr.length && i < 12; i++) {
      if (LT_SHAPE[i] === "A" ? isAlpha(addr[i]) : isAlnum(addr[i])) continue;
      add("error", at(pos, offset + i), ruleId, LT_MSG[where], { n: i + 1, c: addr[i] });
      return;
    }
  }
  const hhmm = s => /^\d{4}$/.test(s) && +s.slice(0, 2) < 24 && +s.slice(2) < 60;
  const yymmdd = s => {
    if (!/^\d{6}$/.test(s)) return false;
    const y = 2000 + +s.slice(0, 2), mo = +s.slice(2, 4), d = +s.slice(4), dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  };
  function headerSpace(raw, pos, add, id) {
    const k = raw.search(/\s/);
    if (k >= 0) add("error", at(pos, k), "fin.header-space", "Block {id} chứa khoảng trắng/xuống dòng — header phải viết liền", { id });
    return k >= 0;
  }
  // Once a space shifts every position, position-based checks would only repeat it.
  const quiet = () => {};

  function basic(raw, pos, add) {
    const h = { raw, appId: raw[0] || "", service: raw.slice(1, 3), ltAddress: raw.slice(3, 15), bic8: raw.slice(3, 11), lt: raw.slice(11, 12), branch: raw.slice(12, 15), session: raw.slice(15, 19), sequence: raw.slice(19, 25), pos };
    if (raw.length < 15 || !"FAL".includes(h.appId) || !digits(h.service)) add("error", pos, "fin.b1-format", "Block 1 sai dạng (F01/F21 + địa chỉ 12 ký tự + session + sequence)");
    else if (raw.length !== 25) add("warn", pos, "fin.b1-length", "Block 1 dài {n} ký tự (chuẩn 25)", { n: raw.length });
    if (h.appId === "A" && h.service === "21") add("warn", pos, "fin.ack-a21", "ACK/NAK dạng A21 (ví dụ trong spec) — gateway thật gửi F21");
    else if (!["01", "21"].includes(h.service) && raw.length >= 15) add("warn", pos, "fin.b1-service", "Service id {s} lạ (01 = điện, 21 = ACK/NAK)", { s: h.service });
    const chk = headerSpace(raw, pos, add, "1") ? quiet : add;
    if (raw.length >= 25 && !digits(raw.slice(15, 25))) chk("warn", pos, "fin.b1-session", "Session/sequence block 1 phải là 10 chữ số");
    if (raw.length >= 15 && "FAL".includes(h.appId)) ltAddress(h.ltAddress, 3, pos, chk, "fin.b1-address", "b1");
    return h;
  }

  // Input "I598VSDSVN01XXXXN" (receiver 12 + priority) or dialect 11 + priority; output "O598" + HHMM + MIR 28 + YYMMDD + HHMM + priority.
  function app(raw, pos, add) {
    const h = { raw, io: raw[0] || "", mt: raw.slice(1, 4), receiver: "", sender: "", priority: "", inputTime: "", mir: "", outputDate: "", outputTime: "", pos };
    if (!"IO".includes(h.io) || raw.length < 4 || !digits(h.mt)) {
      add("error", pos, "fin.b2-format", "Block 2 phải bắt đầu bằng I/O + loại MT 3 số");
      return h;
    }
    const chk = headerSpace(raw, pos, add, "2") ? quiet : add;
    const rest = raw.slice(4);
    let tail = "", tailAt = 0;
    // Copies of sent messages returned by VSD keep "I" but carry input time + MIR like an output header (corpus 2026-12).
    const mirLayout = rest.length >= 42 && (h.io === "O" || digits(rest.slice(0, 10)));
    if (mirLayout && h.io === "I") add("warn", pos, "fin.b2-input-mir", "Block 2 dạng I + giờ nhập + MIR (bản sao điện đã gửi do VSD trả về) — dialect, không có địa chỉ nhận");
    if (!mirLayout && h.io === "I") {
      if (rest.length === 12 && "NUS".includes(rest[11])) {
        Object.assign(h, { receiver: rest.slice(0, 11), priority: rest[11] });
        add("warn", pos, "fin.b2-receiver-11", "Địa chỉ nhận 11 ký tự (chuẩn 12: BIC8 + LT + chi nhánh) — dialect hệ thống đang gửi");
      } else if (rest.length >= 12) {
        Object.assign(h, { receiver: rest.slice(0, 12), priority: rest[12] || "" });
        // Optional after priority: delivery monitoring 1–3, then obsolescence period 3 digits.
        if (!/^([123](\d{3})?)?$/.test(rest.slice(13))) { tail = rest.slice(13); tailAt = 17; }
      } else add("warn", pos, "fin.b2-length", "Block 2 dài {n} ký tự — không tách được địa chỉ", { n: raw.length });
      if (h.receiver) ltAddress(h.receiver, 4, pos, chk, "fin.b2-address", "to");
    } else if (mirLayout) {
      Object.assign(h, { inputTime: rest.slice(0, 4), mir: rest.slice(4, 32), sender: rest.slice(10, 22), outputDate: rest.slice(32, 38), outputTime: rest.slice(38, 42), priority: rest[42] || "" });
      ltAddress(h.sender, 14, pos, chk, "fin.b2-address", "from");
      for (const [v, i, fmt] of [[h.inputTime, 4, "HHMM"], [h.mir.slice(0, 6), 8, "YYMMDD"], [h.outputDate, 36, "YYMMDD"], [h.outputTime, 42, "HHMM"]]) {
        if (!(fmt === "HHMM" ? hhmm(v) : yymmdd(v))) chk("error", at(pos, i), "fin.b2-datetime", "Ngày/giờ block 2 \"{v}\" không hợp lệ ({fmt})", { v, fmt });
      }
      if (!digits(h.mir.slice(18))) chk("warn", at(pos, 26), "fin.b2-mir", "Session/ISN trong MIR block 2 phải là 10 chữ số");
      if (rest.length > 43) { tail = rest.slice(43); tailAt = 47; }
    } else if (rest.length === 12 || rest.length === 13) {
      Object.assign(h, { sender: rest.slice(0, 12), priority: rest[12] || "" });
      add("warn", pos, "fin.b2-output-short", "Block 2 output rút gọn (O + MT + địa chỉ) — thiếu giờ nhập/MIR/giờ nhận");
      ltAddress(h.sender, 4, pos, chk, "fin.b2-address", "from");
    } else add("warn", pos, "fin.b2-length", "Block 2 dài {n} ký tự — không tách được địa chỉ", { n: raw.length });
    if (h.priority && !"NUS".includes(h.priority)) chk("warn", at(pos, h.mir ? 46 : 4 + h.receiver.length), "fin.b2-priority", "Priority \"{p}\" lạ (N thường · U khẩn · S hệ thống)", { p: h.priority });
    if (tail) chk("warn", at(pos, tailAt), "fin.b2-trailing", "Ký tự thừa sau priority block 2: \"{s}\"", { s: tail });
    return h;
  }

  function ackOf(system, pos, add) {
    const get = tag => (system.find(s => s.tag === tag) || { value: "" }).value;
    const v451 = get("451"), v405 = get("405").trim(), time = get("177");
    const a = { status: v451 === "0" ? "ACK" : v451 === "1" ? "NAK" : "", code: "", reason: v405, time, echoIndex: -1 };
    if (!a.status) add("error", pos, "fin.ack-451", "ACK/NAK: tag 451 phải là 0 (ACK) hoặc 1 (NAK)");
    if (a.status === "NAK" && !v405) add("error", pos, "fin.nak-no-405", "NAK thiếu tag 405 (mã lỗi)");
    const open = v405.startsWith("[") ? 0 : v405.startsWith("NAK [") ? 4 : -1, close = open < 0 ? -1 : v405.indexOf("]", open);
    if (close > open) Object.assign(a, { code: v405.slice(open + 1, close), reason: v405.slice(close + 1).trim() });
    if (time && !/^\d{8} \d\d:\d\d:\d\d$/.test(time) && !/^\d{10}$/.test(time)) add("warn", pos, "fin.ack-177", "Tag 177 không theo YYYYMMDD HH:MM:SS hoặc YYMMDDHHMM");
    return a;
  }

  function build(text, idx, m, index) {
    const issues = [];
    const add = (level, pos, ruleId, msg, params) => issues.push(Object.assign({ level, ruleId, msg, params: params || {} }, pos));
    const blk = id => m.blocks.find(b => b.id === id);
    const body = b => text.slice(b.body, b.bodyEnd);
    const subs = b => {
      if (!b) return [];
      if (b.subs) return b.subs.map(s => ({ tag: s.tag, value: text.slice(s.valueStart, s.valueEnd), pos: idx.pos(s.start) }));
      if (!body(b).trim()) return [];
      add(b.id === "3" || b.id === "5" ? "error" : "warn", idx.pos(b.body), "fin.block-plain", "Block {id} không ở dạng {TAG:giá trị} — giữ nguyên văn bản (tag rỗng)", { id: b.id });
      return [{ tag: "", value: body(b), pos: idx.pos(b.body) }];
    };
    const b1 = blk("1"), b2 = blk("2"), b4 = blk("4"), b5 = blk("5");
    const out = { index, kind: "msg", raw: text.slice(m.start, m.end), pos: idx.pos(m.start), endPos: idx.pos(m.end), b1: null, b2: null, b3: subs(blk("3")), b5: b5 ? subs(b5) : null, system: [], fields: [], tree: FinTree.build([]).root, ack: null, ackIndex: -1, issues };
    for (const b of m.blocks) if (!["1", "2", "3", "4", "5"].includes(b.id)) add("warn", idx.pos(b.start), "fin.block-unknown", "Block {id} không thuộc chuẩn MT (1–5)", { id: b.id });
    if (b1) out.b1 = basic(body(b1), idx.pos(b1.body), add);
    else add("error", out.pos, "fin.b1-missing", "Thiếu block 1");
    if (out.b1 && out.b1.service === "21") out.kind = "ack";
    if (b2) out.b2 = app(body(b2), idx.pos(b2.body), add);
    else if (out.kind === "msg") add("error", out.pos, "fin.b2-missing", "Thiếu block 2");
    if (!b4) add("error", out.pos, "fin.b4-missing", "Thiếu block 4");
    else if (b4.text) {
      if (out.kind === "ack") add("error", idx.pos(b4.start), "fin.ack-b4", "ACK/NAK: block 4 phải gồm {177:…}{451:…}");
      const tk = FinFields.tokenize(text, b4.body, b4.bodyEnd, idx);
      const tr = FinTree.build(tk.fields);
      Object.assign(out, { fields: tk.fields, tree: tr.root });
      for (const x of tk.issues.concat(tr.issues)) issues.push(x);
      if (!tk.fields.length) add("error", idx.pos(b4.start), "fin.b4-empty", "Block 4 không có field nào");
    } else {
      out.system = subs(b4);
      if (out.kind === "msg") add("warn", idx.pos(b4.start), "fin.b4-system", "Block 4 dạng {tag:…} ở điện thường");
    }
    if (out.kind === "ack") out.ack = ackOf(out.system, out.pos, add);
    for (const [b, list] of [[blk("3"), out.b3], [b5, out.b5]]) if (b && (b.subs || !body(b).trim())) FinHeaderTrailer.check(b.id, list, idx.pos(b.body), add);
    if (out.b5 && out.b5.length && !out.b5.some(s => s.tag === "TNG")) add("warn", idx.pos(b5.start), "fin.b5-no-tng", "Block 5 thiếu {TNG:} (mẫu hệ thống đang gửi luôn có)");
    return out;
  }

  const byPos = (a, b) => a.line - b.line || a.col - b.col;

  // Char-level issues from the splitter go to the message that holds their offset, the rest stay file-level.
  function parse(text) {
    const src = text || "";
    const idx = FinSplit.lineIndex(src);
    const sp = FinSplit.split(src);
    const messages = sp.messages.map((m, k) => build(src, idx, m, k));
    const issues = [];
    const owner = offset => {
      let lo = 0, hi = sp.messages.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1, m = sp.messages[mid];
        if (offset < m.start) hi = mid - 1; else if (offset >= m.end) lo = mid + 1; else return mid;
      }
      return -1;
    };
    for (const x of sp.issues) {
      const k = x.file ? -1 : x.own >= 0 ? x.own : owner(x.offset);
      const issue = Object.assign({ level: x.level, ruleId: x.ruleId, msg: x.msg, params: x.params }, idx.pos(x.offset));
      (k >= 0 ? messages[k].issues : issues).push(issue);
    }
    messages.forEach((m, k) => {
      const next = messages[k + 1];
      if (m.kind === "ack" && next && next.kind === "msg") { m.ack.echoIndex = k + 1; next.ackIndex = k; }
      m.issues.sort(byPos);
    });
    issues.sort(byPos);
    return { messages, issues, eol: sp.eol };
  }

  return { parse };
})();
