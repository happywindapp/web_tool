// Builds a self-contained offline interactive HTML file with strict SHA-256 CSP and zero network access.
// Note: build forbids the literal opening script tag in included JS files, so tags are assembled at runtime.
const InteractiveHtmlExport = (() => {
  const S_OPEN = "<" + "script>";
  const S_CLOSE = "</" + "script>";
  const escHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tr = (s, args) => typeof T === "function" ? T(s, args) : String(s).replace(/\{(\w+)\}/g, (_, k) => args?.[k] ?? `{${k}}`);

  // Compact pure-JS SHA-256 (FIPS 180-4) so CSP hashing works on file:// without crypto.subtle.
  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  function sha256Base64(text) {
    const bytes = new TextEncoder().encode(text);
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < paddedLen; i += 64) {
      for (let j = 0; j < 16; j++) w[j] = dv.getUint32(i + j * 4, false);
      for (let j = 16; j < 64; j++) {
        const s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        const s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let j = 0; j < 64; j++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K256[j] + w[j]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, idx) => ov.setUint32(idx * 4, v, false));
    let bin = "";
    for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
    return btoa(bin);
  }

  function cleanSvgForHtml(rawSvg) {
    const noMeta = String(rawSvg || "")
      .replace(/^\s*<\?xml[^>]*>/i, "")
      .replace(/^\s*<!DOCTYPE[^>]*>/i, "")
      .replace(/<!--[\s\S]*?-->/g, "");
    if (typeof SvgSanitizer !== "undefined" && typeof XMLSerializer !== "undefined") {
      const node = SvgSanitizer.clean(noMeta);
      node.querySelectorAll("metadata").forEach(m => m.remove());
      node.removeAttribute("data-diagram-src");
      return new XMLSerializer().serializeToString(node);
    }
    return noMeta.replace(/<metadata\b[\s\S]*?<\/metadata>/gi, "").replace(/\sdata-diagram-src="[^"]*"/gi, "");
  }

  function defaultLabels() {
    return {
      findPlaceholder: tr("Tìm node / bảng trên sơ đồ…"),
      noHit: tr("0 khớp"),
      fit: tr("Vừa khung"),
      isolate: tr("◎ Cô lập"),
      back: tr("← View trước"),
      search: tr("🔍"),
      source: tr("Mã nguồn"),
      close: tr("Đóng (Esc)"),
    };
  }

  const VIEWER_CSS = [
    "*{box-sizing:border-box}",
    "html,body{height:100%;margin:0;font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a;background:#f1f5f9}",
    "body{display:grid;grid-template-rows:auto minmax(0,1fr)}",
    ".hdr{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;padding:8px 12px;background:#164e63;color:#ecfeff;border-bottom:1px solid #0e7490}",
    ".hdr h1{margin:0;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:44vw}",
    ".meta{font-size:11.5px;opacity:.85;white-space:nowrap}",
    ".sp{flex:1}",
    "button,select,input{font:inherit;color:inherit}",
    ".hdr button,.hdr select{background:#1f6b85;border:1px solid #4b93aa;border-radius:6px;padding:4px 8px;cursor:pointer;color:#ecfeff}",
    ".hdr button:hover,.hdr select:hover{background:#267c99}",
    ".hdr button.on{background:#c2410c;border-color:#fb923c}",
    ".seg{display:inline-flex}",
    ".seg button{border-radius:0;margin-left:-1px}",
    ".seg button:first-child{border-radius:6px 0 0 6px;margin-left:0}",
    ".seg button:last-child{border-radius:0 6px 6px 0}",
    "#view{position:relative;overflow:hidden;cursor:grab;user-select:none;touch-action:none;background:#fff;background-image:radial-gradient(rgba(100,116,139,.22) 1px,transparent 1px);background-size:18px 18px}",
    "#view.grab{cursor:grabbing}",
    "#stage{position:absolute;left:0;top:0;transform-origin:0 0}",
    "#stage svg{display:block}",
    "#stage .nav-hit{outline:3px solid #ea580c;outline-offset:3px;filter:drop-shadow(0 0 6px rgba(234,88,12,.55))}",
    "#stage svg.focus-on g.node,#stage svg.focus-on g.edge,#stage svg.focus-on g.cluster,#stage svg.focus-on g.statediagram-cluster,#stage svg.focus-on .edgePath,#stage svg.focus-on .edgeLabel,#stage svg.focus-on [data-edge]{opacity:.13;transition:opacity .15s}",
    "#stage svg.focus-on .keep,#stage svg.focus-on .keep .edgeLabel{opacity:1!important}",
    "#stage g.drillable{cursor:pointer}",
    "#stage g.drillable:hover{filter:brightness(1.06) drop-shadow(0 0 4px rgba(14,116,144,.5))}",
    ".sbar{position:absolute;top:8px;right:8px;z-index:6;display:flex;gap:4px;align-items:center;padding:6px 8px;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 6px 20px rgba(15,23,42,.18);max-width:calc(100% - 16px)}",
    ".sbar[hidden],.src-panel[hidden],.tip[hidden],button[hidden],select[hidden]{display:none}",
    ".sbar input{width:170px;min-width:0;padding:4px 6px;border:1px solid #cbd5e1;border-radius:5px;color:#0f172a;background:#fff}",
    ".sbar button{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:5px;padding:3px 7px;cursor:pointer;color:#0f172a}",
    ".tip{position:absolute;z-index:7;max-width:260px;padding:5px 8px;background:#0f172a;color:#f8fafc;border-radius:6px;font-size:12px;pointer-events:none;white-space:pre-wrap;word-break:break-word;box-shadow:0 4px 14px rgba(15,23,42,.25)}",
    ".src-panel{position:fixed;inset:10% 8%;z-index:10;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:10px;display:flex;flex-direction:column;box-shadow:0 16px 48px rgba(15,23,42,.3)}",
    ".src-head{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:1px solid #cbd5e1}",
    ".src-panel pre{margin:0;padding:12px;overflow:auto;flex:1;font:12px/1.45 Consolas,monospace;background:#f8fafc}",
    "@media (max-width:640px){.hdr{flex-wrap:nowrap;overflow-x:auto}.hdr>*{flex:none}.hdr h1{max-width:48vw}.hdr button,.hdr select{min-height:36px}.sbar input{font-size:16px;width:140px}.src-panel{inset:6% 3%}}",
  ].join("");

  function buildHtml({ title = "Diagram", date = new Date().toISOString().slice(0, 10), views = [], source = null, includeSource = false, lang = "vi", labels = null }) {
    const cleanViews = views.map((v, i) => ({
      id: String(v.id || `view-${i + 1}`),
      label: String(v.label || title),
      bg: String(v.bg || "#ffffff"),
      svg: cleanSvgForHtml(v.svg),
      drillMap: v.drillMap && typeof v.drillMap === "object" ? v.drillMap : {},
    }));
    const payload = {
      title: String(title),
      date: String(date),
      views: cleanViews,
      labels: labels || defaultLabels(),
    };
    if (includeSource && typeof source === "string" && source.length) payload.source = source;

    const viewerJs = InteractiveHtmlViewer.source();
    const hash = sha256Base64(viewerJs);
    const csp = `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'sha256-${hash}'`;
    const L = payload.labels;
    const htmlLang = lang === "en" ? "en" : "vi";
    const jsonEsc = escHtml(JSON.stringify(payload));

    const html = [
      "<!doctype html>",
      `<html lang="${htmlLang}">`,
      "<head>",
      '<meta charset="utf-8">',
      `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      `<title>${escHtml(title)}</title>`,
      `<style>${VIEWER_CSS}</style>`,
      "</head>",
      "<body>",
      '<header class="hdr">',
      `  <h1>${escHtml(title)}</h1>`,
      `  <span class="meta">${escHtml(date)}</span>`,
      `  <button id="btnBack" type="button" hidden>${escHtml(L.back)}</button>`,
      '  <select id="selView" hidden aria-label="View"></select>',
      '  <span class="sp"></span>',
      `  <button id="btnFind" type="button" title="${escHtml(L.findPlaceholder)}">${escHtml(L.search)}</button>`,
      `  <button id="btnIso" type="button" aria-pressed="false">${escHtml(L.isolate)}</button>`,
      '  <span class="seg"><button id="zOut" type="button">−</button><button id="zPct" type="button">100%</button><button id="zIn" type="button">+</button></span>',
      `  <button id="zFit" type="button">${escHtml(L.fit)}</button>`,
      `  <button id="btnSrc" type="button" hidden>${escHtml(L.source)}</button>`,
      "</header>",
      '<main id="view" tabindex="0">',
      '  <div id="stage"></div>',
      '  <div id="sBar" class="sbar" hidden>',
      `    <input id="sIn" type="text" placeholder="${escHtml(L.findPlaceholder)}">`,
      '    <span id="sCnt"></span>',
      '    <button id="sPrev" type="button">↑</button>',
      '    <button id="sNext" type="button">↓</button>',
      '    <button id="sClose" type="button">✕</button>',
      "  </div>",
      '  <div id="tip" class="tip" hidden></div>',
      "</main>",
      `<div id="srcPanel" class="src-panel" hidden><div class="src-head"><b>${escHtml(L.source)}</b><button id="srcClose" type="button" title="${escHtml(L.close)}">✕</button></div><pre id="srcPre"></pre></div>`,
      `<div id="dg-data" hidden>${jsonEsc}</div>`,
      S_OPEN + viewerJs + S_CLOSE,
      "</body>",
      "</html>",
    ].join("\n");
    return { html, hash, csp, viewCount: cleanViews.length };
  }

  return { buildHtml, sha256Base64, cleanSvgForHtml };
})();
if (typeof module !== "undefined") module.exports = { InteractiveHtmlExport };
