// Recipe operations (CyberChef style): each takes text or bytes (Uint8Array) and returns text or bytes; reuses LineOps / StrTools / Jwt / DevNum. No eval.
const RecipeOps = (() => {
  const MAX_OUT = 50 * 1024 * 1024;
  const enc = new TextEncoder();
  const bytes = v => typeof v === "string" ? enc.encode(v) : v;
  function text(v) {
    if (typeof v === "string") return v;
    try { return new TextDecoder("utf-8", { fatal: true }).decode(v); } catch { throw new Error(T("Dữ liệu nhị phân, không phải văn bản UTF-8 — thêm bước “Gunzip” / “Sang Hex” trước.")); }
  }
  const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  function unb64(t) {
    const s = t.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.replace(/=+$/, "").length % 4 === 1) throw new Error(T("Không phải Base64 hợp lệ."));
    const bin = atob(s.padEnd(s.length + (4 - s.length % 4) % 4, "="));
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  }
  function unhex(t) {
    const s = t.replace(/0x|\\x|[\s:,-]/gi, "");
    if (!/^(?:[0-9a-f]{2})*$/i.test(s)) throw new Error(T("Không phải chuỗi hex hợp lệ (cần số chẵn ký tự 0-9 a-f)."));
    return Uint8Array.from(s.match(/../g) || [], h => parseInt(h, 16));
  }

  // Through CompressionStream / DecompressionStream, stopping past 50 MB (zip bomb).
  async function stream(v, fmt, inflate) {
    const s = new Blob([bytes(v)]).stream().pipeThrough(inflate ? new DecompressionStream(fmt) : new CompressionStream(fmt)), r = s.getReader(), parts = [];
    let n = 0;
    try {
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        n += value.length;
        if (n > MAX_OUT) { r.cancel().catch(() => {}); throw Object.assign(new Error(T("Kết quả vượt {mb} MB — dừng (chống zip bomb).", { mb: MAX_OUT / 1048576 })), { mine: true }); }
        parts.push(value);
      }
    } catch (e) { if (e.mine) throw e; throw new Error(T("Không giải nén được ({fmt}): dữ liệu không đúng định dạng.", { fmt })); }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  const HEX = Array.from({ length: 256 }, (x, i) => i.toString(16).padStart(2, "0"));
  function toHex(u, sep) {
    if (u.length > MAX_OUT / 3) throw new Error(T("Quá lớn để đổi sang hex (> {mb} MB).", { mb: Math.floor(MAX_OUT / 3 / 1048576) }));
    const out = new Array(u.length);
    for (let i = 0; i < u.length; i++) out[i] = HEX[u[i]];
    return out.join(sep);
  }
  async function hash(v, alg) {
    const d = await crypto.subtle.digest(alg, bytes(v));
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  const lines = (v, fn) => { const t = text(v), nl = t.endsWith("\n"); return fn(t.replace(/\n$/, "").split("\n")).join("\n") + (nl ? "\n" : ""); };
  const unesc = s => s.replace(/\\(n|t|\\)/g, (a, c) => c === "n" ? "\n" : c === "t" ? "\t" : "\\");
  function regex(src, flags) { try { return new RegExp(src, flags); } catch (e) { throw new Error(T("Regex lỗi: {msg}", { msg: e.message })); } }
  // The tolerant reader guesses: its repairs are counted for the pane, and refused in a batch (env.strict).
  function ast(v, env) {
    const r = JsonTool.parse(text(v)), bad = env?.strict ? r.fixes : r.fixes.filter(f => f.line > 0);
    if (!r.ast) throw new Error(T("Chưa có JSON."));
    if (bad.length && env?.strict && !bad[0].line) throw new Error(T("JSON có khoá trùng tên trong một object."));
    if (bad.length && env?.strict) throw new Error(T("JSON lỗi ở dòng {line}: {msg}", { line: bad[0].line, msg: String(bad[0].msg).replace(/ → [^→]*$/, "") }));
    if (env) env.fixes = (env.fixes || 0) + bad.length;
    return r.ast;
  }
  const json = (v, indent, env) => JsonTool.stringify(ast(v, env), indent) + (indent ? "\n" : "");
  const names = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
  const need = list => { if (!list.length) throw new Error(T("Chưa ghi tên trường nào.")); return list; };
  // A key as written wins over a dotted path through nested objects.
  function at(n, path) {
    if (n?.t !== "obj") return undefined;
    const own = n.items.find(it => it.k === path);
    if (own) return own.v;
    for (let i = path.indexOf("."); i > 0; i = path.indexOf(".", i + 1)) { const head = n.items.find(it => it.k === path.slice(0, i)), v = head && at(head.v, path.slice(i + 1)); if (v) return v; }
    return undefined;
  }
  function pick(v, fields, env) {
    const root = ast(v, env), list = need(names(fields)), one = n => ({ t: "obj", items: list.map(k => ({ k, v: at(n, k) })).filter(it => it.v) });
    const out = root.t === "arr" ? { t: "arr", items: root.items.map(one) } : one(root);
    if (!(out.t === "arr" ? out.items.some(x => x.items.length) || !out.items.length : out.items.length)) throw new Error(T("Không thấy trường nào trong: {list}.", { list: list.join(", ") }));
    return JsonTool.stringify(out, "  ") + "\n";
  }
  // Masks the named fields at any depth; a name found nowhere is an error, never a silent pass.
  function maskFields(v, a, env) {
    const root = ast(v, env), list = need(names(a.fields)), low = new Set(list.map(k => k.toLowerCase())), left = new Map(list.map(k => [k.toLowerCase(), k])), keep = Math.max(0, Math.min(8, parseInt(a.keep, 10) || 0));
    const star = n => { const s = n.t === "str" ? n.v : n.t === "num" ? n.raw : null; return { t: "str", v: "***" + (s !== null && keep && s.length > keep * 2 ? s.slice(-keep) : "") }; };
    const walk = n => { if (n.t === "arr") n.items.forEach(walk); else if (n.t === "obj") for (const it of n.items) if (low.has(it.k.toLowerCase())) { left.delete(it.k.toLowerCase()); if (!(it.v.t === "lit" && it.v.v === "null")) it.v = star(it.v); } else walk(it.v); };
    walk(root);
    if (left.size) throw new Error(T("Không thấy trường để che: {list}.", { list: [...left.values()].join(", ") }));
    return JsonTool.stringify(root, "  ") + "\n";
  }
  function csv(v, a, env) {
    const root = ast(v, env), items = root.t === "arr" ? root.items : [root], cols = [];
    if (items.some(n => n.t !== "obj")) throw new Error(T("JSON phải là mảng các object (mỗi object 1 dòng)."));
    const seen = new Set();
    for (const n of items) for (const it of n.items) if (!seen.has(it.k)) { seen.add(it.k); cols.push(it.k); }
    const val = n => !n || (n.t === "lit" && n.v === "null") ? null : n.t === "str" ? n.v : n.t === "num" ? n.raw : n.t === "lit" ? n.v : JsonTool.stringify(n, "");
    return CsvSafe.row(cols, a.guard) + items.map(n => { const m = new Map(n.items.map(it => [it.k, it.v])); return CsvSafe.row(cols.map(c => val(m.get(c))), a.guard); }).join("");
  }

  // args: [{ k, label, type: "text" | "check" | "select", def, options? }].
  const OPS = {
    b64dec: { label: "Từ Base64", group: "Mã hoá", run: v => unb64(text(v)) },
    b64enc: { label: "Sang Base64", group: "Mã hoá", run: v => b64(bytes(v)) },
    b64url: { label: "Sang Base64URL", group: "Mã hoá", run: v => b64(bytes(v)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") },
    hexdec: { label: "Từ Hex", group: "Mã hoá", run: v => unhex(text(v)) },
    hexenc: { label: "Sang Hex", group: "Mã hoá", args: [{ k: "sep", label: "Ngăn cách", type: "text", def: " " }], run: (v, a) => toHex(bytes(v), a.sep ?? "") },
    urldec: { label: "URL decode", group: "Mã hoá", run: v => LineOps.text("urlDec", text(v)) },
    urlenc: { label: "URL encode", group: "Mã hoá", run: v => LineOps.text("urlEnc", text(v)) },
    htmldec: { label: "HTML entity decode", group: "Mã hoá", run: v => LineOps.text("htmlDec", text(v)) },
    htmlenc: { label: "HTML entity encode", group: "Mã hoá", run: v => LineOps.text("htmlEnc", text(v)) },
    b32enc: { label: "Sang Base32", group: "Mã hoá", run: v => EncPlus.b32enc(bytes(v)) },
    b32dec: { label: "Từ Base32", group: "Mã hoá", run: v => EncPlus.b32dec(text(v)) },
    b58enc: { label: "Sang Base58 (Bitcoin)", group: "Mã hoá", run: v => EncPlus.b58enc(bytes(v)) },
    b58dec: { label: "Từ Base58 (Bitcoin)", group: "Mã hoá", run: v => EncPlus.b58dec(text(v)) },
    a85enc: { label: "Sang Ascii85", group: "Mã hoá", run: v => EncPlus.a85enc(bytes(v)) },
    a85dec: { label: "Từ Ascii85", group: "Mã hoá", run: v => EncPlus.a85dec(text(v)) },
    z85enc: { label: "Sang Z85", group: "Mã hoá", run: v => EncPlus.a85enc(bytes(v), true) },
    z85dec: { label: "Từ Z85", group: "Mã hoá", run: v => EncPlus.a85dec(text(v), true) },
    hmac: { label: "HMAC", group: "Mã hoá", args: [{ k: "alg", label: "Thuật toán", type: "select", def: "SHA-256", options: ["SHA-1", "SHA-256", "SHA-512"] }, { k: "key", label: "Khoá (không lưu)", type: "secret", def: "" },
      { k: "keyFmt", label: "Dạng khoá", type: "select", def: "text", options: ["text", "hex", "base64"] }, { k: "out", label: "Kết quả", type: "select", def: "hex", options: ["hex", "base64"] }],
      run: (v, a) => EncPlus.hmac(bytes(v), a.key, a) },
    idTime: { label: "UUID v7 / ULID → thời điểm", group: "Dữ liệu", run: v => lines(v, l => l.map(s => { const r = s.trim() && EncPlus.idTime(s); return r ? s.trim() + "\t" + r.kind + "\t" + DevNum.iso(r.ms) : s; })) },
    cidr: { label: "CIDR → dải địa chỉ", group: "Dữ liệu", run: v => lines(v, l => l.filter(s => s.trim()).map(s => EncPlus.cidrText(s))) },
    chmod: { label: "chmod octal ⇄ rwx", group: "Dữ liệu", run: v => lines(v, l => l.map(s => { if (!s.trim()) return s; const r = EncPlus.chmod(s); return s.trim() + "\t" + (/^\d/.test(s.trim()) ? r.symbolic : r.octal); })) },
    gunzip: { label: "Gunzip", group: "Nén", run: v => stream(v, "gzip", true) },
    inflate: { label: "Inflate (zlib)", group: "Nén", run: v => stream(v, "deflate", true) },
    inflateRaw: { label: "Inflate (raw deflate)", group: "Nén", run: v => stream(v, "deflate-raw", true) },
    gzip: { label: "Gzip", group: "Nén", run: v => stream(v, "gzip", false) },
    deflate: { label: "Deflate (zlib)", group: "Nén", run: v => stream(v, "deflate", false) },
    json: { label: "JSON format", group: "Dữ liệu", run: (v, a, env) => json(v, "  ", env) },
    jsonMin: { label: "JSON gọn 1 dòng", group: "Dữ liệu", run: (v, a, env) => json(v, "", env) },
    jsonPick: { label: "JSON: chỉ giữ trường", group: "Dữ liệu", args: [{ k: "fields", label: "Trường (a, b.c)", type: "text", def: "" }], run: (v, a, env) => pick(v, a.fields, env) },
    jsonMask: { masking: true, label: "JSON: che trường", group: "Dữ liệu", args: [{ k: "fields", label: "Trường cần che (mọi cấp)", type: "text", def: "" }, { k: "keep", label: "Giữ n ký tự cuối", type: "text", def: "0" }], run: maskFields },
    csv: { label: "JSON → CSV", group: "Dữ liệu", args: [{ k: "guard", label: "Chặn công thức bảng tính", type: "check", def: true }], run: csv },
    anon: { masking: true, label: "Che dữ liệu nhạy cảm (email, SĐT, tài khoản, token)", group: "Văn bản", run: v => SmartAnonPure.anonymize(text(v)).text },
    jsonEsc: { label: "JSON escape", group: "Dữ liệu", run: v => StrTools.jsonEscape(text(v)) },
    jsonUnesc: { label: "JSON unescape", group: "Dữ liệu", run: v => StrTools.jsonUnescape(text(v)) },
    jwt: { label: "JWT decode (không kiểm chữ ký)", group: "Dữ liệu", run: v => DevReport.jwt(text(v)).text },
    x509: { label: "Chứng chỉ X.509 → chi tiết", group: "Dữ liệu", run: v => X509Op.recipe(v) },
    protobuf: { label: "Protobuf thô → cây field", group: "Dữ liệu", run: v => ProtoOp.recipe(v) },
    epoch: { label: "Epoch → ISO (UTC)", group: "Dữ liệu", run: v => text(v).replace(/\b\d{10}(?:\d{3})?\b/g, m => { const ms = DevNum.epochMs(m); return ms ? DevNum.iso(ms) : m; }) },
    hash: { label: "Hash", group: "Dữ liệu", args: [{ k: "alg", label: "Thuật toán", type: "select", def: "SHA-256", options: ["SHA-1", "SHA-256", "SHA-384", "SHA-512"] }], run: (v, a) => hash(v, a.alg) },
    replace: { label: "Thay (regex)", group: "Văn bản", args: [{ k: "find", label: "Tìm", type: "text", def: "" }, { k: "repl", label: "Thay bằng", type: "text", def: "" }, { k: "flags", label: "Cờ", type: "text", def: "g" }],
      run: (v, a) => a.find ? text(v).replace(regex(a.find, a.flags || ""), unesc(a.repl || "")) : text(v) },
    filter: { label: "Lọc dòng (regex)", group: "Văn bản", args: [{ k: "find", label: "Regex", type: "text", def: "" }, { k: "invert", label: "Loại", type: "check", def: false }],
      run: (v, a) => { const re = regex(a.find || "", "i"); return lines(v, l => l.filter(s => re.test(s) !== !!a.invert)); } },
    sort: { label: "Sắp xếp dòng", group: "Văn bản", run: v => lines(v, l => LineOps.lines("sortAsc", l)) },
    unique: { label: "Bỏ dòng trùng", group: "Văn bản", run: v => lines(v, l => LineOps.lines("unique", l)) },
    upper: { label: "CHỮ HOA", group: "Văn bản", run: v => text(v).toLocaleUpperCase() },
    lower: { label: "chữ thường", group: "Văn bản", run: v => text(v).toLocaleLowerCase() },
    // Listed by name in the pane; runs in the sandbox, so never inside the batch worker (RecipeBatchRun splits there).
    "my-op": { label: "Phép của tôi", group: "Phép của tôi", args: [{ k: "id", label: "Phép", type: "myop", def: "" }, { k: "name", type: "hidden", def: "" }, { k: "args", label: "ctx.args (trống = theo @args)", type: "text", def: "" }], run: (v, a, env) => MyOpsUse.step(text(v), a, env) },
    trim: { label: "Bỏ khoảng trắng đầu / cuối", group: "Văn bản", run: v => text(v).trim() },
  };

  return { OPS, text, bytes, MAX_OUT };
})();
