// QR matrix (qrcode-generator, UTF-8 bytes) → crisp SVG markup or pixels on a 2D context; byte limits per error-correction level (version 40, byte mode). No DOM.
const QrSvg = (() => {
  const LIMIT = { L: 2953, M: 2331, Q: 1663, H: 1273 }, QUIET = 4;
  const bytes = s => new TextEncoder().encode(s).length;

  // lib: the qrcode(type, ecc) factory → { n, dark(r, c), version, ecc, bytes } or { tooLong, bytes, max } (never cut).
  function encode(lib, text, ecc = "M") {
    const b = bytes(text);
    if (b > LIMIT[ecc]) return { tooLong: true, bytes: b, max: LIMIT[ecc] };
    const q = lib(0, ecc);
    q.addData(text, "Byte");
    q.make();
    const n = q.getModuleCount();
    return { n, dark: (r, c) => q.isDark(r, c), version: (n - 17) / 4, ecc, bytes: b };
  }

  // One path: a horizontal run of dark modules per segment; white quiet zone of 4 modules.
  function svg(m) {
    const size = m.n + 2 * QUIET;
    let d = "";
    for (let r = 0; r < m.n; r++) {
      for (let c = 0; c < m.n;) {
        if (!m.dark(r, c)) { c++; continue; }
        let e = c;
        while (e < m.n && m.dark(r, e)) e++;
        d += "M" + (c + QUIET) + " " + (r + QUIET) + "h" + (e - c) + "v1h-" + (e - c) + "z";
        c = e;
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + " " + size + '" shape-rendering="crispEdges"><rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  // → canvas side in px; scale = px per module.
  function draw(ctx, m, scale) {
    const size = (m.n + 2 * QUIET) * scale;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000";
    for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) if (m.dark(r, c)) ctx.fillRect((c + QUIET) * scale, (r + QUIET) * scale, scale, scale);
    return size;
  }

  return { LIMIT, QUIET, bytes, encode, svg, draw };
})();
