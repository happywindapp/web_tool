// Builds a script-free HTML print document for browser Save-as-PDF (vector output, 0 KB library overhead).
const DiagramPrint = (() => {
  const MAX_IN = 200;
  const PX_PER_IN = 96;
  const MM_PER_IN = 25.4;
  const FIXED_MARGIN_MM = 8;
  const TITLE_BAND_PX = 34;

  const PAPERS = {
    fit: { wMm: 0, hMm: 0 },
    "a4-l": { wMm: 297, hMm: 210 },
    "a4-p": { wMm: 210, hMm: 297 },
    "a3-l": { wMm: 420, hMm: 297 },
    "a3-p": { wMm: 297, hMm: 420 },
  };

  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const round2 = n => Math.round(n * 100) / 100;
  const round3 = n => Math.round(n * 1000) / 1000;
  const tr = (s, args) => typeof T === "function" ? T(s, args) : String(s).replace(/\{(\w+)\}/g, (_, k) => args?.[k] ?? `{${k}}`);

  function readSvgSize(svgText) {
    const vb = /viewBox="[\s,]*([-+]?[\d.]+)[\s,]+([-+]?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)"/i.exec(svgText);
    if (vb && +vb[3] > 0 && +vb[4] > 0) return { w: +vb[3], h: +vb[4] };
    const wm = /\bwidth="([\d.]+)(px|pt)?"/i.exec(svgText);
    const hm = /\bheight="([\d.]+)(px|pt)?"/i.exec(svgText);
    const k = u => u && u.toLowerCase() === "pt" ? 96 / 72 : 1;
    const w = wm ? +wm[1] * k(wm[2]) : 800;
    const h = hm ? +hm[1] * k(hm[2]) : 600;
    return { w: Math.max(1, w), h: Math.max(1, h) };
  }

  function computePageLayout(svgW, svgH, paperKey = "fit", showTitle = false) {
    const paper = PAPERS[paperKey] || PAPERS.fit;
    const padTitlePx = showTitle ? TITLE_BAND_PX : 0;
    if (paper.wMm > 0 && paper.hMm > 0) {
      const innerW = paper.wMm - FIXED_MARGIN_MM * 2;
      const titleMm = (padTitlePx / PX_PER_IN) * MM_PER_IN;
      const innerH = paper.hMm - FIXED_MARGIN_MM * 2 - titleMm;
      const svgWMm = (svgW / PX_PER_IN) * MM_PER_IN;
      const svgHMm = (svgH / PX_PER_IN) * MM_PER_IN;
      const scale = Math.min(innerW / Math.max(1, svgWMm), innerH / Math.max(1, svgHMm));
      return {
        unit: "mm",
        pageW: paper.wMm,
        pageH: paper.hMm,
        drawW: round2(svgWMm * scale),
        drawH: round2(svgHMm * scale),
        marginMm: FIXED_MARGIN_MM,
        titleMm: round2(titleMm),
        scale: round3(scale),
        clamped: false,
      };
    }
    const rawWIn = Math.max(1, svgW + 16) / PX_PER_IN;
    const rawHIn = Math.max(1, svgH + 16 + padTitlePx) / PX_PER_IN;
    const maxDim = Math.max(rawWIn, rawHIn);
    const scale = maxDim > MAX_IN ? MAX_IN / maxDim : 1;
    // Round page dimensions up slightly so sub-pixel rounding never creates a blank trailing page.
    const pageW = Math.min(MAX_IN, Math.ceil(rawWIn * scale * 100) / 100 + (maxDim > MAX_IN ? 0 : 0.04));
    const pageH = Math.min(MAX_IN, Math.ceil(rawHIn * scale * 100) / 100 + (maxDim > MAX_IN ? 0 : 0.04));
    const innerScale = scale * 0.996;
    return {
      unit: "in",
      pageW: round3(pageW),
      pageH: round3(pageH),
      drawW: round3((svgW / PX_PER_IN) * innerScale),
      drawH: round3((svgH / PX_PER_IN) * innerScale),
      marginMm: 0,
      titleMm: round2((padTitlePx / PX_PER_IN) * MM_PER_IN * innerScale),
      scale: round3(scale),
      clamped: maxDim > MAX_IN,
    };
  }

  // Strip drop-shadow / blur filters so Chromium/Skia keeps Mermaid ER and Graphviz output pure vector.
  function stripShadowFiltersInSvg(svgEl) {
    svgEl.querySelectorAll("filter").forEach(f => {
      if (f.querySelector("feDropShadow, feGaussianBlur, feOffset, feBlend")) f.remove();
    });
    for (const el of [svgEl, ...svgEl.querySelectorAll("[filter], [style]")]) {
      if (el.hasAttribute("filter")) el.removeAttribute("filter");
      const st = el.getAttribute("style");
      if (st && /filter\s*:|box-shadow\s*:/i.test(st)) {
        const cleaned = st.replace(/\b(?:filter|box-shadow)\s*:[^;]*;?/gi, "").trim();
        if (cleaned) el.setAttribute("style", cleaned);
        else el.removeAttribute("style");
      }
    }
  }

  function sanitizePrintSvg(rawSvg, { stripShadows = true } = {}) {
    const cleanText = String(rawSvg || "")
      .replace(/^\s*<\?xml[^>]*>/i, "")
      .replace(/^\s*<!DOCTYPE[^>]*>/i, "")
      .replace(/<!--[\s\S]*?-->/g, "");
    if (typeof SvgSanitizer !== "undefined" && typeof XMLSerializer !== "undefined") {
      const node = SvgSanitizer.clean(cleanText);
      node.querySelectorAll("metadata").forEach(m => m.remove());
      node.removeAttribute("data-diagram-src");
      if (stripShadows) stripShadowFiltersInSvg(node);
      const vb = node.viewBox?.baseVal;
      const w = vb && vb.width ? vb.width : readSvgSize(cleanText).w;
      const h = vb && vb.height ? vb.height : readSvgSize(cleanText).h;
      node.setAttribute("width", String(w));
      node.setAttribute("height", String(h));
      node.style.maxWidth = "none";
      return { svg: new XMLSerializer().serializeToString(node), w, h };
    }
    let out = cleanText.replace(/<metadata\b[\s\S]*?<\/metadata>/gi, "").replace(/\sdata-diagram-src="[^"]*"/gi, "");
    if (stripShadows) {
      out = out.replace(/<filter\b[\s\S]*?<\/filter>/gi, "")
        .replace(/\sfilter="[^"]*"/gi, "")
        .replace(/\b(?:filter|box-shadow)\s*:[^;"]*;?/gi, "");
    }
    const sz = readSvgSize(out);
    return { svg: out, w: sz.w, h: sz.h };
  }

  function buildPrintHtml(pages, { paper = "fit", title = "Diagram", stripShadows = true, bg = "#ffffff" } = {}) {
    const multi = pages.length > 1;
    const cssPages = [];
    const sections = [];
    let clampedCount = 0;
    let minScale = 1;

    pages.forEach((p, idx) => {
      const clean = sanitizePrintSvg(p.svg, { stripShadows });
      const showTitle = !!(p.title && (multi || p.showTitle));
      const lay = computePageLayout(clean.w, clean.h, paper, showTitle);
      if (lay.clamped) { clampedCount++; minScale = Math.min(minScale, lay.scale); }
      const pageBg = p.bg || bg || "#ffffff";
      cssPages.push(`@page p${idx} { size: ${lay.pageW}${lay.unit} ${lay.pageH}${lay.unit}; margin: 0; }`);
      const padCss = lay.unit === "mm" ? `${lay.marginMm}mm` : "0";
      const svgCss = `width:${lay.drawW}${lay.unit};height:${lay.drawH}${lay.unit};max-width:none;max-height:none;display:block;`;
      const svgOut = clean.svg.replace(/<svg\b[^>]*>/i, tag => {
        const noStyle = tag.replace(/\sstyle="[^"]*"/i, "");
        return noStyle.replace(/<svg\b/i, `<svg style="${svgCss}"`);
      });
      const heading = showTitle ? `<div class="pv-ttl">${esc(p.title)}</div>` : "";
      const pageCls = `page-${idx}`;
      cssPages.push(`.${pageCls} { page: p${idx}; width:${lay.pageW}${lay.unit}; height:${lay.pageH}${lay.unit}; padding:${padCss}; background:${esc(pageBg)}; }`);
      sections.push(`<section class="page ${pageCls}">${heading}<div class="pv-box">${svgOut}</div></section>`);
    });

    const shadowKill = stripShadows
      ? "svg, svg * { filter: none !important; box-shadow: none !important; }"
      : "";
    const html = [
      "<!doctype html>",
      "<html><head><meta charset=\"utf-8\">",
      `<title>${esc(title)}</title>`,
      "<style>",
      "* { box-sizing: border-box; }",
      "html, body { margin: 0; padding: 0; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }",
      ".page { overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; break-after: page; page-break-after: always; }",
      ".page:last-child { break-after: auto; page-break-after: auto; }",
      ".pv-ttl { width: 100%; font: 600 14px/1.3 system-ui, Arial, sans-serif; color: #0f172a; padding: 4px 10px 8px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      ".pv-box { flex: 1 1 0; width: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; }",
      shadowKill,
      ...cssPages,
      "</style></head><body>",
      ...sections,
      "</body></html>",
    ].join("\n");
    return { html, pageCount: pages.length, clamped: clampedCount > 0, minScale };
  }

  function printPages(pages, opts = {}) {
    const built = buildPrintHtml(pages, opts);
    return new Promise((resolve, reject) => {
      const iframe = document.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
      let done = false;
      const cleanup = () => { if (done) return; done = true; setTimeout(() => iframe.remove(), 1200); };
      iframe.onload = () => {
        const win = iframe.contentWindow;
        const run = () => {
          if (!win || typeof win.print !== "function") {
            cleanup();
            return reject(new Error(tr("Trình duyệt này chặn hộp In — hãy mở bằng Chrome hoặc Edge để xuất PDF.")));
          }
          try {
            win.onafterprint = cleanup;
            win.focus();
            win.print();
            resolve(built);
            setTimeout(cleanup, 60000);
          } catch {
            cleanup();
            reject(new Error(tr("Trình duyệt này chặn hộp In — hãy mở bằng Chrome hoặc Edge để xuất PDF.")));
          }
        };
        const waitFonts = win?.document?.fonts?.ready;
        if (waitFonts) waitFonts.then(() => setTimeout(run, 60), () => setTimeout(run, 60));
        else setTimeout(run, 80);
      };
      iframe.onerror = () => {
        cleanup();
        reject(new Error(tr("Trình duyệt này chặn hộp In — hãy mở bằng Chrome hoặc Edge để xuất PDF.")));
      };
      iframe.srcdoc = built.html;
      document.body.append(iframe);
    });
  }

  return { PAPERS, MAX_IN, readSvgSize, computePageLayout, sanitizePrintSvg, buildPrintHtml, printPages };
})();
if (typeof module !== "undefined") module.exports = { DiagramPrint };
