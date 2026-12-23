// Embed & extract diagram source ({ tab, code, config }) inside exported SVG (<metadata>) and PNG (tEXt chunk) so images can be dropped back into the editor.
const DiagramMeta = (() => {
  const KEY = "diagram-editor-src", SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  const te = new TextEncoder(), td = new TextDecoder();
  const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

  const b64 = s => {
    const u8 = te.encode(s); let bin = "";
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const unb64 = s => td.decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));

  function embedInSvg(svgText, meta) {
    if (!meta || !meta.tab) return svgText;
    const tag = `<metadata data-diagram-src="${b64(JSON.stringify(meta))}"></metadata>`;
    return svgText.replace(/(<svg\b[^>]*>)/i, `$1${tag}`);
  }

  function extractFromSvg(svgText) {
    const m = /data-diagram-src="([A-Za-z0-9+/=]+)"/.exec(String(svgText || ""));
    if (!m) return null;
    try {
      const obj = JSON.parse(unb64(m[1]));
      return obj && typeof obj.tab === "string" && typeof obj.code === "string" ? obj : null;
    } catch { return null; }
  }

  const isPng = u8 => u8.length > 16 && SIG.every((v, i) => u8[i] === v);

  // Inserts a standard PNG tEXt chunk right after IHDR so every image viewer ignores it while our editor reads it back.
  function embedInPng(pngBytes, meta) {
    if (!meta || !meta.tab || !isPng(pngBytes)) return pngBytes;
    const v = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
    const ihdrEnd = 8 + 12 + v.getUint32(8, false);
    if (ihdrEnd > pngBytes.length) return pngBytes;
    const payload = te.encode(`${KEY}\0${b64(JSON.stringify(meta))}`);
    const type = te.encode("tEXt");
    const chunk = new Uint8Array(12 + payload.length), cv = new DataView(chunk.buffer);
    cv.setUint32(0, payload.length, false);
    chunk.set(type, 4);
    chunk.set(payload, 8);
    cv.setUint32(8 + payload.length, crc32(chunk.subarray(4, 8 + payload.length)), false);
    const out = new Uint8Array(pngBytes.length + chunk.length);
    out.set(pngBytes.subarray(0, ihdrEnd), 0);
    out.set(chunk, ihdrEnd);
    out.set(pngBytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
    return out;
  }

  function extractFromPng(pngBytes) {
    if (!isPng(pngBytes)) return null;
    const v = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
    let p = 8;
    while (p + 12 <= pngBytes.length) {
      const len = v.getUint32(p, false);
      const type = String.fromCharCode(pngBytes[p + 4], pngBytes[p + 5], pngBytes[p + 6], pngBytes[p + 7]);
      if (p + 12 + len > pngBytes.length) break;
      if (type === "tEXt") {
        const body = pngBytes.subarray(p + 8, p + 8 + len);
        const nul = body.indexOf(0);
        if (nul > 0 && td.decode(body.subarray(0, nul)) === KEY) {
          try {
            const obj = JSON.parse(unb64(td.decode(body.subarray(nul + 1))));
            if (obj && typeof obj.tab === "string" && typeof obj.code === "string") return obj;
          } catch { return null; }
        }
      }
      if (type === "IEND") break;
      p += 12 + len;
    }
    return null;
  }

  return { embedInSvg, extractFromSvg, embedInPng, extractFromPng };
})();
if (typeof module !== "undefined") module.exports = { DiagramMeta };
