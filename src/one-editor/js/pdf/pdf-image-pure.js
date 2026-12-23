// 📕 PDF 18e pure helpers (page + worker): which embedded pictures can be re-encoded / extracted, PNG predictors undone, samples → RGBA, size caps, a picture placed on a sheet.
const PdfImgPure = (() => {
  // i: { filters: [names], bpc, cs: { n (0 = unknown), lut? }, mask, decode, colorKey, predictor } → { use: "dct" | "pixels" | "other", n, indexed, reason ("" = can be decoded) }.
  function imgKind(i) {
    const f = i.filters.length > 1 ? "chain" : i.filters[0] || "none";
    const use = { DCTDecode: "dct", FlateDecode: "pixels", none: "pixels" }[f] || "other";
    const reason = i.mask ? "mask"
      : use === "other" ? { JPXDecode: "jpx", JBIG2Decode: "jbig2", CCITTFaxDecode: "ccitt" }[f] || "filter"
      : i.cs.n === 4 ? "cmyk" : !i.cs.n ? "colorspace" : (i.bpc ?? 8) !== 8 ? "bits" : i.decode ? "decode" : i.colorKey ? "colorkey"
      : use === "pixels" && i.predictor > 1 && i.predictor < 10 ? "predictor" : "";
    return { use, n: i.cs.n || 0, indexed: !!i.cs.lut, reason };
  }

  // PNG predictors (Predictor 10–15): every row starts with its filter byte (0 none, 1 sub, 2 up, 3 average, 4 Paeth).
  function unpredict(data, cols, colors, bpc, rows) {
    const bpp = Math.max(1, (colors * bpc) >> 3), row = (cols * colors * bpc + 7) >> 3, out = new Uint8Array(row * rows);
    let prev = new Uint8Array(row);
    for (let y = 0; y < rows; y++) {
      const at = y * (row + 1), type = data[at], cur = out.subarray(y * row, (y + 1) * row);
      for (let x = 0; x < row; x++) {
        const raw = data[at + 1 + x] ?? 0, a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
        let v = raw;
        if (type === 1) v = raw + a;
        else if (type === 2) v = raw + b;
        else if (type === 3) v = raw + ((a + b) >> 1);
        else if (type === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = raw + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
        cur[x] = v & 255;
      }
      prev = cur;
    }
    return out;
  }

  // 8-bit samples (n = 1 | 3, or palette indexes with lut { n, bytes }) + optional 8-bit alpha → RGBA.
  function toRgba(px, w, h, n, lut, alpha) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let k = 0; k < w * h; k++) {
      let r, g, b;
      if (lut) { const j = px[k] * lut.n; r = lut.bytes[j]; g = lut.n === 3 ? lut.bytes[j + 1] : r; b = lut.n === 3 ? lut.bytes[j + 2] : r; }
      else if (n === 3) { r = px[k * 3]; g = px[k * 3 + 1]; b = px[k * 3 + 2]; }
      else r = g = b = px[k];
      out[k * 4] = r;
      out[k * 4 + 1] = g;
      out[k * 4 + 2] = b;
      out[k * 4 + 3] = alpha ? alpha[k] : 255;
    }
    return out;
  }

  // Re-encode scale (≤ 1): a picture never needs more pixels than the largest page (long × short side, pt) at dpi.
  const imgCap = (w, h, long, short, dpi) => Math.min(1, ((long / 72) * dpi) / Math.max(w, h), ((short / 72) * dpi) / Math.min(w, h));
  // Render scale for a page w × h pt at dpi, kept under maxPx a side and 40 MP (canvas limits).
  const rasterScale = (w, h, dpi, maxPx = 10000) => Math.min(dpi / 72, maxPx / Math.max(w, h), Math.sqrt(40e6 / (w * h)));

  // A picture iw × ih px on a sheet: null = the picture's own size (96 dpi), else [w, h] pt (auto: turned to the picture's orientation); margin pt.
  function imgPlace(iw, ih, sheet, margin = 0, auto = true) {
    let W, H;
    if (!sheet) [W, H] = [iw * 0.75 + 2 * margin, ih * 0.75 + 2 * margin];
    else {
      [W, H] = sheet;
      if (auto && iw !== ih && iw > ih !== W > H) [W, H] = [H, W];
    }
    const s = Math.max(0, Math.min((W - 2 * margin) / iw, (H - 2 * margin) / ih)), w = iw * s, h = ih * s;
    return { W, H, x: (W - w) / 2, y: (H - h) / 2, w, h };
  }

  // JPEG bytes → EXIF orientation (1–8; 1 when absent): pdf-lib draws the stored pixels, browsers turn them.
  function jpegOrientation(b) {
    if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
    for (let at = 2; at + 4 < b.length; ) {
      if (b[at] !== 0xff) return 1;
      const m = b[at + 1], len = (b[at + 2] << 8) | b[at + 3];
      if (m === 0xda || m === 0xd9) return 1;
      if (m === 0xe1 && String.fromCharCode(...b.subarray(at + 4, at + 8)) === "Exif") {
        const t = at + 10, le = b[t] === 0x49, u16 = o => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
        const u32 = o => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 2 ** 24 : b[o] * 2 ** 24 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
        const ifd = t + u32(t + 4), n = u16(ifd);
        for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (e + 10 > b.length) return 1; if (u16(e) === 0x0112) return u16(e + 8) || 1; }
        return 1;
      }
      at += 2 + len;
    }
    return 1;
  }

  return { imgKind, unpredict, toRgba, imgCap, rasterScale, imgPlace, jpegOrientation };
})();
