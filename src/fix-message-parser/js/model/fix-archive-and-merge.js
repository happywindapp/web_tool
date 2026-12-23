// Multi-file, ZIP (Store + Deflate) & GZIP reader (zero dependencies, ZIP-bomb guards) + chronological log merger by tag 52 (SendingTime).
const FixArchive = (() => {
  const MAX_FILES = 5000;
  const MAX_BYTES = 50 * 1024 * 1024;
  const LOG_ENTRY = /\.(?:log|txt|fix|out|messages|csv)(\.|$)/i;
  const u16 = (v, o) => v.getUint16(o, true);
  const u32 = (v, o) => v.getUint32(o, true);

  function isZip(buf) {
    const b = new Uint8Array(buf);
    return b.length >= 22 && b[0] === 0x50 && b[1] === 0x4B && (b[2] === 0x03 || b[2] === 0x05);
  }
  function isGzip(buf) {
    const b = new Uint8Array(buf);
    return b.length >= 10 && b[0] === 0x1F && b[1] === 0x8B;
  }

  async function decompress(data, format) {
    if (typeof DecompressionStream === "undefined") throw new Error("DecompressionStream unavailable");
    const ds = new DecompressionStream(format);
    const w = ds.writable.getWriter();
    const wp = w.write(data).then(() => w.close());
    const r = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { value, done } = await r.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) throw new Error("Archive exceeds size limit");
      chunks.push(value);
    }
    await wp;
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.byteLength; }
    return out;
  }

  function findEocd(bytes) {
    const min = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= min; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4B && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) return i;
    }
    return -1;
  }

  async function extractZip(buf, opts = {}) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const eocd = findEocd(bytes);
    if (eocd < 0) throw new Error("Invalid ZIP archive");
    const totalEntries = u16(view, eocd + 10), cdOffset = u32(view, eocd + 16), cdSize = u32(view, eocd + 12);
    if (cdOffset + cdSize > bytes.length) throw new Error("Truncated ZIP central directory");

    const decodeName = new TextDecoder("utf-8", { fatal: false });
    const inflate = opts.inflate || (d => decompress(d, "deflate-raw"));
    const files = [], errors = [];
    let skipped = 0, truncated = false, totalBytes = 0, pos = cdOffset;

    for (let k = 0; k < totalEntries && pos + 46 <= cdOffset + cdSize; k++) {
      if (u32(view, pos) !== 0x02014B50) break;
      const method = u16(view, pos + 10), compSize = u32(view, pos + 20), uncompSize = u32(view, pos + 24);
      const nameLen = u16(view, pos + 28), extraLen = u16(view, pos + 30), commentLen = u16(view, pos + 32);
      const localOff = u32(view, pos + 42);
      const name = decodeName.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;
      if (!name || name.endsWith("/") || name.includes("__MACOSX/")) { skipped++; continue; }
      if (!LOG_ENTRY.test(name)) { skipped++; continue; }
      if (files.length >= MAX_FILES || totalBytes + uncompSize > MAX_BYTES) { truncated = true; break; }
      if (localOff + 30 > bytes.length || u32(view, localOff) !== 0x04034B50) { errors.push(name); continue; }
      const dataStart = localOff + 30 + u16(view, localOff + 26) + u16(view, localOff + 28);
      if (dataStart + compSize > bytes.length) { errors.push(name); continue; }
      const comp = bytes.subarray(dataStart, dataStart + compSize);
      try {
        const raw = method === 0 ? comp : method === 8 ? await inflate(comp) : null;
        if (!raw) { errors.push(name); continue; }
        totalBytes += raw.byteLength;
        if (totalBytes > MAX_BYTES) { truncated = true; break; }
        files.push({ name, bytes: raw });
      } catch { errors.push(name); }
    }
    return { files, skipped, truncated, errors };
  }

  // Reads an array of File/Blob objects (plain logs, .zip, .gz) → { text, fileCount, skipped, truncated, errors }.
  async function readFiles(fileList) {
    const dec = new TextDecoder("utf-8", { fatal: false });
    const parts = [], errors = [];
    let fileCount = 0, skipped = 0, truncated = false;
    for (const f of [...fileList]) {
      const buf = await f.arrayBuffer();
      if (isZip(buf) || /\.zip$/i.test(f.name)) {
        const z = await extractZip(buf);
        skipped += z.skipped; truncated = truncated || z.truncated; errors.push(...z.errors);
        for (const entry of z.files) {
          parts.push({ name: `${f.name}/${entry.name}`, text: dec.decode(entry.bytes).replace(/^﻿/, "") });
          fileCount++;
        }
      } else if (isGzip(buf) || /\.gz$/i.test(f.name)) {
        try {
          const raw = await decompress(new Uint8Array(buf), "gzip");
          parts.push({ name: f.name.replace(/\.gz$/i, ""), text: dec.decode(raw).replace(/^﻿/, "") });
          fileCount++;
        } catch { errors.push(f.name); }
      } else {
        parts.push({ name: f.name, text: dec.decode(buf).replace(/^﻿/, "") });
        fileCount++;
      }
    }
    const text = parts.length === 1 ? parts[0].text : parts.map(p => `// ${p.name}\n${p.text.replace(/\s+$/, "")}`).join("\n");
    return { text, fileCount, skipped, truncated, errors };
  }

  // Sorts extracted FIX messages chronologically by SendingTime (52), keeping non-FIX comments dropped or preserved cleanly.
  function sortBySendingTime(text) {
    const ex = FixLog.extract(text);
    if (ex.items.length < 2) return { text, moved: false };
    const decorated = ex.items.map((it, idx) => {
      const fields = it.delim ? FixCodec.split(it.raw, it.delim) : [];
      const f52 = fields.find(f => f.tag === "52");
      const ms = f52 ? FixTime.ms(f52.value) : null;
      return { it, idx, ms };
    });
    const sorted = [...decorated].sort((a, b) => {
      if (a.ms !== null && b.ms !== null && a.ms !== b.ms) return a.ms - b.ms;
      if (a.ms !== null && b.ms === null) return -1;
      if (a.ms === null && b.ms !== null) return 1;
      return a.idx - b.idx;
    });
    const moved = sorted.some((x, i) => x.idx !== i);
    const out = sorted.map(x => (x.it.prefix ? x.it.prefix + " " : "") + x.it.raw).join("\n");
    return { text: out, moved };
  }

  return { isZip, isGzip, extractZip, readFiles, sortBySendingTime, MAX_FILES, MAX_BYTES };
})();
