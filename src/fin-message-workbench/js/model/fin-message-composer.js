// Catalog type + raw field values ⇒ .fin text shaped like the system output (header, EOL, placeholder block 5); never rewrites a given value.
// values: {[fieldIndex]: raw FIN value} — index into FinCatalog.fields(type); use encodeText() to turn typed Unicode into raw telex first.
const FinCompose = (() => {
  // Body lines with field i's value swapped (null ⇒ field left out, and a sequence emptied that way too); walks the body like FinCatalog.fields so indexes line up.
  function body(t, values, memberBic) {
    const member = v => (memberBic ? v.replaceAll("VSDDEMXX", memberBic) : v);
    const out = [], seqs = [];
    let index = -1, skipping = false;
    for (const raw of t.body.split("\n")) {
      const p = FinCatalog.parseLine(raw);
      if (!p) {
        if (!skipping) out.push(member(raw));
        continue;
      }
      skipping = false;
      if (p.tag === "16R") { seqs.push({ at: out.length, kept: 0, dropped: 0 }); out.push(raw); continue; }
      if (p.tag === "16S") {
        const s = seqs.pop() || { kept: 1 };
        if (!s.kept && s.dropped) out.length = s.at;
        else { out.push(raw); if (seqs.length) seqs[seqs.length - 1].kept++; }
        continue;
      }
      index++;
      const top = seqs[seqs.length - 1], v = values[index];
      if (v === null) { if (top) top.dropped++; skipping = true; continue; }
      if (top) top.kept++;
      if (v === undefined) { out.push(member(raw)); continue; }
      out.push(...(raw.slice(0, raw.length - p.value.length) + v).split("\n"));
      skipping = true;
    }
    return out;
  }

  // ACK/NAK block 4 "{177:…}{451:…}" with values by field index (null ⇒ left out).
  const ackBody = (src, values) => {
    let i = -1;
    return src.replace(/\{(\d{3}):([^}]*)\}/g, (m, tag, v) => { i++; const x = values[i]; return x === null ? "" : `{${tag}:${x === undefined ? v : x}}`; });
  };

  // head {session, seq, date: YYMMDD, time: HHMM} ⇒ block 1 session/ISN; full VSD output block 2 gets date (MIR + output) and time (input + output). Values go in verbatim.
  function withHead(h, head) {
    if (!head) return h;
    const pick = (k, cur) => (head[k] === undefined ? cur : head[k]);
    const b1 = h.b1.slice(0, 15) + pick("session", h.b1.slice(15, 19)) + pick("seq", h.b1.slice(19, 25)) + h.b1.slice(25);
    const m = /^(O\d{3})(\d{4})(\d{6})([A-Z0-9]{22})(\d{6})(\d{4})(.*)$/.exec(h.b2 || "");
    const b2 = m ? m[1] + pick("time", m[2]) + pick("date", m[3]) + m[4] + pick("date", m[5]) + pick("time", m[6]) + m[7] : h.b2;
    return { ...h, b1, b2 };
  }

  // ACK/NAK: {1:F21…}{4:{177:…}{451:…}[{405:…}]} followed by the echoed original (optional). opts: {values, memberBic, nak, echo, eol, head}.
  function compose(typeId, opts = {}) {
    const t = FinCatalog.type(typeId);
    if (!t) throw new Error("Unknown message type: " + typeId);
    const p = FinCatalog.profile(t.profile), h = withHead(FinCatalog.header(t, opts.memberBic), opts.head), values = opts.values || {};
    if (t.ack) return `{1:${h.b1}}{4:${ackBody(opts.nak ? t.nak : t.body, values)}}` + (opts.echo || "");
    const eol = opts.eol || p.eol[t.dir];
    const lines = body(t, values, opts.memberBic);
    return `{1:${h.b1}}{2:${h.b2}}{4:${eol}${lines.join(eol)}${eol}-}${h.b5}`;
  }

  // Typed text ⇒ raw value; "/" stays a separator unless freeText (VSD escapes "/" in narrative as ?_?).
  function encodeText(text, freeText) {
    if (freeText) return VnTelex.encode(text);
    let at = 0;
    const parts = String(text ?? "").split("/").map(s => {
      const r = VnTelex.encode(s);
      const bad = r.bad.map(b => ({ index: b.index + at, char: b.char }));
      at += s.length + 1;
      return { text: r.text, bad };
    });
    return { text: parts.map(x => x.text).join("/"), bad: parts.flatMap(x => x.bad) };
  }

  // "Nhân bản": next reference with the trailing digit run incremented, width kept (DEM0000000009 → DEM0000000010).
  function nextRef(ref) {
    const m = /^(.*?)(\d+)$/.exec(ref || "");
    if (!m) return (ref || "") + "1";
    const n = String(BigInt(m[2]) + 1n);
    return m[1] + (n.length > m[2].length ? n : n.padStart(m[2].length, "0"));
  }

  // Suggested file name from the profile convention (VSDC send folder: unix ms; CCP: I<MT>_<:20:>); now = Date.now() by default.
  function fileName(typeId, text, now) {
    const t = FinCatalog.type(typeId), ms = String(now ?? Date.now());
    const ref = (/^:20:(.*)$/m.exec(text || "") || /^:20C::(?:SEME|CORP)\/\/(.*)$/m.exec(text || "") || [])[1] || ms;
    const safe = ref.trim().replace(/[^A-Za-z0-9-]/g, "_");
    if (t.ack) return t.profile === "ccp" ? `F21_${safe}.fin` : `${ms}.fin`;
    if (t.dir === "in") return `O${t.mt}_${safe}.fin`;
    return t.profile === "ccp" ? `I${t.mt}_${safe}.fin` : `${ms}.fin`;
  }

  return { compose, encodeText, nextRef, fileName };
})();
