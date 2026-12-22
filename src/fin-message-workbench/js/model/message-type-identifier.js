// Parsed message ⇒ catalog type of the chosen tab; field keys come from FinCatalog.parseLine on the original line so catalog and message agree.
// @typedef {{f:FinField, key:string, value:string, line:string, single:boolean}} FinItem — key "22H::ACCT"; value raw after "QUAL//" (+ continuation lines, trailing blanks cut — the parser reports them); single = ":TAG:QUAL//" dialect.
// @typedef {{type:Object|null, profile:string, head:string, sub:string, sampled:boolean, other:string|null}} FinIdentity — head "I598"/"O518"/"F21"; other = tab suggested by the VSD BIC.
const FinIdentify = (() => {
  const views = new WeakMap();

  // First physical line of a field, cut from msg.raw by the field position (works when a message starts mid-line).
  function lineOf(lines, msg, f) {
    const k = f.pos.line - msg.pos.line;
    const from = k === 0 ? f.pos.col - msg.pos.col : f.pos.col - 1;
    return (lines[k] || "").slice(from).replace(/\r$/, "");
  }

  function itemOf(lines, msg, f) {
    const line = lineOf(lines, msg, f);
    const p = FinCatalog.parseLine(line);
    const key = p ? p.key : f.tag + (f.qual ? "::" + f.qual : "");
    const rest = f.lines.slice(1).map(l => l.raw);
    const value = (p ? [p.value].concat(rest).join("\n") : f.value).replace(/[ \t]+$/gm, "");
    return { f, key, value, line, single: !!f.qual && line.startsWith(`:${f.tag}:${f.qual}`) };
  }

  // Lookup helper over block-4 fields (16R/16S excluded), cached per message.
  function view(msg) {
    if (views.has(msg)) return views.get(msg);
    const lines = msg.raw.split("\n");
    const items = msg.fields.filter(f => f.tag !== "16R" && f.tag !== "16S").map(f => itemOf(lines, msg, f));
    const byKey = new Map();
    for (const it of items) {
      if (!byKey.has(it.key)) byKey.set(it.key, []);
      byKey.get(it.key).push(it);
    }
    const v = {
      items,
      all: key => byKey.get(key) || [],
      item: key => (byKey.get(key) || [])[0],
      get: key => { const it = (byKey.get(key) || [])[0]; return it ? it.value : undefined; },
      has: key => byKey.has(key),
    };
    views.set(msg, v);
    return v;
  }

  // Code part of a value: "TRADE", "MARGDEPO//BIC" ⇒ MARGDEPO, ":77E:PROC//TRADE" (single-colon 77E) ⇒ TRADE.
  const codeOf = value => value.replace(/^[A-Z0-9]{4}\/\/(?=[A-Z])/, "").split(/[/\n]/)[0].trim();
  const headOf = msg => (msg.kind === "ack" ? "F21" : msg.b2 && msg.b2.io && msg.b2.mt ? msg.b2.io + msg.b2.mt : "");
  const bicsOf = msg => [msg.b1 && msg.b1.bic8, msg.b2 && msg.b2.receiver.slice(0, 8), msg.b2 && msg.b2.sender.slice(0, 8)].filter(Boolean);

  // Tab whose primary VSD BIC appears in block 1/2 (VSDSVN02 is shared ⇒ no answer).
  function profileByBic(msg) {
    if (msg.kind === "ack") return null;
    const bics = bicsOf(msg);
    const p = FinCatalog.profiles().find(x => bics.includes(x.vsdBic));
    return p ? p.id : null;
  }

  function identify(msg, profileId) {
    const v = view(msg), head = headOf(msg);
    const type = head ? FinCatalog.find(profileId, { head, get: v.get }) : null;
    const sub = msg.b2 && msg.b2.mt === "598" ? (v.get("12") || "").trim() : "";
    let other = profileByBic(msg);
    const own = FinCatalog.profile(profileId);
    if (other === profileId || (own && bicsOf(msg).includes(own.vsdBic))) other = null;
    // A type of this tab that is sent to another VSD BIC on purpose (Carbon 540/542 dialect) is not a wrong tab.
    if (other && type && FinCatalog.header(type).b2.includes(FinCatalog.profile(other).vsdBic)) other = null;
    return { type, profile: profileId, head, sub, sampled: !!(type && type.sampled), other };
  }

  return { identify, view, profileByBic, headOf, codeOf };
})();
