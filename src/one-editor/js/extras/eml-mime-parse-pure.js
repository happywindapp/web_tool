// Pure (node test): .eml text (RFC 5322 + MIME) → headers (RFC 2047 words decoded), plain / HTML body, attachments and cid: images; base64 / quoted-printable, charset via TextDecoder (windows-1258…), RFC 2231 file names.
const EmlMime = (() => {
  const MAX_PARTS = 500, MAX_DEPTH = 20;
  const latin1 = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const utf8 = s => new TextEncoder().encode(s);
  // Charsets TextDecoder does not know (read as UTF-8) during the current parse, for a note.
  let unknownCs = new Set();
  function decode(bytes, cs) {
    const c = String(cs || "utf-8").trim().toLowerCase().replace(/^(?:us-)?ascii$/, "utf-8");
    try { return new TextDecoder(c).decode(bytes); } catch { unknownCs.add(c.slice(0, 40)); return new TextDecoder("utf-8").decode(bytes); }
  }
  // Damaged base64 (cut short, stray "=") ⇒ the bytes that still decode + broken flag, never silently empty.
  function b64(s) {
    const c = s.replace(/[^A-Za-z0-9+/=]/g, "").replace(/=+(?=[^=])/g, "");
    try { return { bytes: latin1(atob(c)) }; } catch {}
    const d = c.replace(/=/g, "");
    try { return { bytes: latin1(atob(d.slice(0, d.length - d.length % 4))), broken: true }; } catch { return { bytes: new Uint8Array(0), broken: true }; }
  }
  // Quoted-printable: "=XX" bytes, "=" at a line end joins lines; other characters as their UTF-8 bytes (the tab text is already decoded).
  function qp(s) {
    const out = [], t = s.replace(/=\r?\n/g, "");
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) { out.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; }
      else { const c = t.charCodeAt(i); if (c < 128) out.push(c); else out.push(...utf8(t[i])); }
    }
    return Uint8Array.from(out);
  }
  const toB64 = u => { let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };

  // RFC 2047 encoded words; spaces between 2 adjacent words are dropped.
  function words(v) {
    return String(v).replace(/(=\?[^?\s]+\?[BbQq]\?[^?\s]*\?=)\s+(?==\?[^?\s]+\?[BbQq]\?)/g, "$1").replace(/=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g, (m, cs, enc, txt) => {
      const b = enc.toUpperCase() === "B" && b64(txt), bytes = b ? (b.broken ? null : b.bytes) : qp(txt.replace(/_/g, " "));
      return bytes ? decode(bytes, cs.replace(/\*.*$/, "")) : m;
    });
  }

  // Header block → [[name, value]] (folded lines joined).
  function headers(block) {
    const out = [];
    for (const line of block.split("\n")) {
      if (/^[ \t]/.test(line) && out.length) out[out.length - 1][1] += " " + line.trim();
      else { const c = line.indexOf(":"); if (c > 0) out.push([line.slice(0, c).trim(), line.slice(c + 1).trim()]); }
    }
    return out;
  }
  const get = (hs, k) => (hs.find(h => h[0].toLowerCase() === k) || [])[1] || "";

  // "type/sub; a=b; name*=utf-8''x%20y; name*0=…" → { value, params } (RFC 2231 continuations + charset).
  function params(v) {
    const parts = [], re = /;\s*([^=;\s]+)\s*=\s*("(?:[^"\\]|\\.)*"|[^;]*)/g;
    const value = String(v).split(";")[0].trim().toLowerCase(), raw = {};
    let m;
    while ((m = re.exec(v))) parts.push([m[1].toLowerCase(), m[2].trim().replace(/^"([\s\S]*)"$/, "$1").replace(/\\(.)/g, "$1")]);
    const cont = {};
    for (const [k, x] of parts) {
      const c = /^([^*]+)\*(\d+)?(\*)?$/.exec(k);
      if (!c) { raw[k] = x; continue; }
      (cont[c[1]] ||= []).push({ i: +(c[2] || 0), x, enc: !!c[3] || (c[2] === undefined) });
    }
    for (const [k, list] of Object.entries(cont)) {
      list.sort((a, b) => a.i - b.i);
      let cs = "utf-8";
      const text = list.map((p, n) => {
        let s = p.x;
        if (p.enc && n === 0) { const q = /^([^']*)'[^']*'([\s\S]*)$/.exec(s); if (q) { cs = q[1] || cs; s = q[2]; } }
        if (!p.enc) return s;
        try { return decode(Uint8Array.from((s.match(/%[0-9A-Fa-f]{2}|[\s\S]/g) || []).flatMap(t => t[0] === "%" ? [parseInt(t.slice(1), 16)] : [...utf8(t)])), cs); } catch { return s; }
      }).join("");
      raw[k] = text;
    }
    for (const k of Object.keys(raw)) raw[k] = words(raw[k]);
    return { value, params: raw };
  }

  function split(text) {
    const t = text.replace(/\r\n?/g, "\n");
    // A part with no header lines (RFC 2046: text/plain by default) starts with the blank line.
    if (t.startsWith("\n")) return { head: "", body: t.slice(1) };
    const i = t.search(/\n\n/);
    return i < 0 ? { head: t, body: "" } : { head: t.slice(0, i), body: t.slice(i + 2) };
  }

  // One MIME entity → leaves [{ hs, type, params, disp, dispParams, bytes | text }].
  function walk(text, depth, leaves) {
    if (leaves.length >= MAX_PARTS) return;
    const { head, body } = split(text), hs = headers(head), ct = params(get(hs, "content-type") || "text/plain"), cte = get(hs, "content-transfer-encoding").toLowerCase();
    if (/^multipart\//.test(ct.value) && ct.params.boundary && depth < MAX_DEPTH) {
      const b = "--" + ct.params.boundary, chunks = body.split("\n");
      let cur = null;
      for (const line of chunks) {
        if (line.startsWith(b)) { if (cur) walk(cur.join("\n"), depth + 1, leaves); cur = line.slice(b.length).startsWith("--") ? null : []; if (line.slice(b.length).startsWith("--")) break; continue; }
        if (cur) cur.push(line);
      }
      if (cur && cur.length) walk(cur.join("\n"), depth + 1, leaves);
      return;
    }
    const d = params(get(hs, "content-disposition"));
    const leaf = { hs, type: ct.value || "text/plain", params: ct.params, disp: d.value, dispParams: d.params, cid: get(hs, "content-id").replace(/^<|>$/g, "").trim() };
    if (cte === "base64") { const r = b64(body); leaf.bytes = r.bytes; if (r.broken) leaf.broken = true; }
    else if (cte === "quoted-printable") leaf.bytes = qp(body);
    else leaf.text = body.replace(/\n$/, "");
    leaves.push(leaf);
  }

  const textOf = l => l.text != null ? l.text : decode(l.bytes, l.params.charset);
  const bytesOf = l => l.bytes || utf8(l.text);

  // .eml text → { headers, subject, from, to, cc, date, text, html, attachments: [{ name, mime, size, cid, inline, b64, text? }], notes }.
  function parse(text) {
    const { head } = split(text), hs = headers(head);
    if (!hs.length || !hs.some(([k]) => /^(?:from|to|subject|date|mime-version|received|message-id)$/i.test(k))) throw Object.assign(new Error("notEml"), { code: "notEml" });
    const leaves = [];
    unknownCs = new Set();
    walk(text, 0, leaves);
    let plain = null, html = null;
    const atts = [], notes = [];
    if (leaves.length >= MAX_PARTS) notes.push("partsCut");
    if (leaves.some(l => l.broken)) notes.push("badBase64");
    leaves.forEach((l, i) => {
      const name = l.dispParams.filename || l.params.name || "";
      const body = l.disp !== "attachment" && !name;
      if (body && l.type === "text/plain" && plain == null) { plain = textOf(l); return; }
      if (body && l.type === "text/html" && html == null) { html = textOf(l); return; }
      const bytes = bytesOf(l), isText = /^text\/|json|xml|csv|message\/rfc822|calendar/.test(l.type);
      atts.push({ i, name: name || (l.cid ? l.cid.split("@")[0] : "part-" + (i + 1)) + (name ? "" : ext(l.type)), mime: l.type, size: bytes.length, cid: l.cid, inline: l.disp === "inline" || (!!l.cid && l.disp !== "attachment"),
        b64: toB64(bytes), ...(isText ? { text: textOf(l) } : {}) });
    });
    const dec = k => words(get(hs, k));
    const out = { headers: hs.map(([k, v]) => [k, words(v)]), subject: dec("subject"), from: dec("from"), to: dec("to"), cc: dec("cc"), date: get(hs, "date"), text: plain, html, attachments: atts, notes };
    if (unknownCs.size) { notes.push("badCharset"); out.charsets = [...unknownCs]; }
    return out;
  }
  const EXT = { "image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp", "image/svg+xml": ".svg", "application/pdf": ".pdf", "text/plain": ".txt", "text/html": ".html", "text/calendar": ".ics", "message/rfc822": ".eml", "text/csv": ".csv", "application/json": ".json" };
  const ext = t => EXT[t] || "";

  // Head of a text looks like a mail: ≥ 2 header lines, one of them From / Received / MIME-Version / Message-ID.
  const looks = t => /^(?:[\w-]+:[^\n]*\r?\n(?:[ \t][^\n]*\r?\n)*){2,}/.test(t) && /^(?:from|received|mime-version|message-id|return-path):/im.test(t.slice(0, 8192).split(/\r?\n\r?\n/)[0]);

  return { parse, words, params, headers, qp, b64, decode, looks, toB64 };
})();
