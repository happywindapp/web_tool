// Cutting a large file into whole lines, pure (node test; also runs inside the scan worker as "(" + bigLogChunkFactory + ")()"): line breaks as bytes in UTF-8 / UTF-16 / code pages, decoding with \n only.
function bigLogChunkFactory() {
  const wide = enc => enc === "utf-16le" || enc === "utf-16be";
  const unit = enc => wide(enc) ? 2 : 1;

  // Index just after the first "\n" at / after byte a (0 = none); in UTF-16 a break is the pair 0A 00 / 00 0A on an even byte.
  function firstBreak(b, enc, a = 0) {
    if (!wide(enc)) return b.indexOf(10, a) + 1;
    const lo = enc === "utf-16le" ? 0 : 1;
    for (let i = a; i + 1 < b.length; i += 2) if (b[i + lo] === 10 && !b[i + 1 - lo]) return i + 2;
    return 0;
  }
  // Index just after the last "\n" (0 = none).
  function lastBreak(b, enc) {
    if (!wide(enc)) return b.lastIndexOf(10) + 1;
    const lo = enc === "utf-16le" ? 0 : 1;
    for (let i = (b.length & ~1) - 2; i >= 0; i -= 2) if (b[i + lo] === 10 && !b[i + 1 - lo]) return i + 2;
    return 0;
  }

  // Whole UTF-16 units; "& ~1" would turn an offset over 2 GB negative.
  const even = n => n - n % 2;

  const decoders = {};
  function decode(bytes, enc) {
    const t = (decoders[enc] ??= new TextDecoder(enc)).decode(bytes);
    return t.includes("\r") ? t.replace(/\r\n?/g, "\n") : t;
  }

  const read = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
  // Line breaks in a decoded text.
  function breaks(text) { let n = 0; for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) n++; return n; }

  return { unit, firstBreak, lastBreak, decode, read, breaks, even };
}
const BigLogChunk = bigLogChunkFactory();
