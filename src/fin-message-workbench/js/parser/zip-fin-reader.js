// Minimal read-only ZIP extractor for .fin archives (Store + Deflate via DecompressionStream, zero dependencies, ZIP-bomb guards).
const FinZip = (() => {
  const MAX_FILES = 5000;
  const MAX_BYTES = 50 * 1024 * 1024;
  const FIN_ENTRY = /\.(?:fin|txt|ack|nak|out)(\.|$)/i;
  const FIN_CSV_ENTRY = /\.(?:fin|txt|ack|nak|out|csv)(\.|$)/i;
  const u16 = (v, o) => v.getUint16(o, true);
  const u32 = (v, o) => v.getUint32(o, true);

  function isZip(buf) {
    const b = new Uint8Array(buf);
    return b.length >= 22 && b[0] === 0x50 && b[1] === 0x4B && (b[2] === 0x03 || b[2] === 0x05);
  }

  function findEocd(bytes) {
    const min = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= min; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4B && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) return i;
    }
    return -1;
  }

  async function inflateRaw(data) {
    if (typeof DecompressionStream !== "undefined") {
      const ds = new DecompressionStream("deflate-raw");
      const w = ds.writable.getWriter();
      const writeP = w.write(data).then(() => w.close());
      const chunks = [];
      const r = ds.readable.getReader();
      let total = 0;
      for (;;) {
        const { value, done } = await r.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BYTES) throw new Error("ZIP exceeds size limit");
        chunks.push(value);
      }
      await writeP;
      const out = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) { out.set(c, at); at += c.byteLength; }
      return out;
    }
    throw new Error("DecompressionStream unavailable");
  }

  // Returns { files: [{name, bytes}], skipped, truncated, errors }.
  async function extract(buf, opts = {}) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const eocd = findEocd(bytes);
    if (eocd < 0) throw new Error("Invalid ZIP archive");

    const totalEntries = u16(view, eocd + 10);
    const cdOffset = u32(view, eocd + 16);
    const cdSize = u32(view, eocd + 12);
    if (cdOffset + cdSize > bytes.length) throw new Error("Truncated ZIP central directory");

    const decodeName = new TextDecoder("utf-8", { fatal: false });
    const inflate = opts.inflate || inflateRaw;
    const files = [];
    let skipped = 0, truncated = false, totalBytes = 0, pos = cdOffset;
    const errors = [];

    const entryRe = opts.includeCsv ? FIN_CSV_ENTRY : FIN_ENTRY;
    for (let k = 0; k < totalEntries && pos + 46 <= cdOffset + cdSize; k++) {
      if (u32(view, pos) !== 0x02014B50) break;
      const method = u16(view, pos + 10);
      const compSize = u32(view, pos + 20);
      const uncompSize = u32(view, pos + 24);
      const nameLen = u16(view, pos + 28);
      const extraLen = u16(view, pos + 30);
      const commentLen = u16(view, pos + 32);
      const localOff = u32(view, pos + 42);
      const name = decodeName.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;

      if (!name || name.endsWith("/") || name.includes("__MACOSX/")) { skipped++; continue; }
      if (!entryRe.test(name)) { skipped++; continue; }
      if (files.length >= MAX_FILES || totalBytes + uncompSize > MAX_BYTES) { truncated = true; break; }
      if (localOff + 30 > bytes.length || u32(view, localOff) !== 0x04034B50) { errors.push(name); continue; }

      const lName = u16(view, localOff + 26), lExtra = u16(view, localOff + 28);
      const dataStart = localOff + 30 + lName + lExtra;
      const comp = bytes.subarray(dataStart, dataStart + compSize);
      if (dataStart + compSize > bytes.length) { errors.push(name); continue; }

      try {
        let raw;
        if (method === 0) raw = comp;
        else if (method === 8) raw = await inflate(comp);
        else { errors.push(name); continue; }
        totalBytes += raw.byteLength;
        if (totalBytes > MAX_BYTES) { truncated = true; break; }
        files.push({ name, bytes: raw });
      } catch {
        errors.push(name);
      }
    }

    return { files, skipped, truncated, errors };
  }

  return { isZip, extract, MAX_FILES, MAX_BYTES };
})();
