// Run: node --test src/diagram-editor/tests/pdf-and-interactive-html.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

const ctx = vm.createContext({
  T: (s, a) => String(s).replace(/\{(\w+)\}/g, (_, k) => a?.[k] ?? `{${k}}`),
  TextEncoder, Uint32Array, Uint8Array, DataView, btoa, atob,
});
vm.runInContext(
  [
    read("js/core/diagram-print-page.js"),
    read("js/core/interactive-html-viewer.js"),
    read("js/core/interactive-html-export.js"),
  ].join("\n;\n") + "\n;Object.assign(globalThis, { DiagramPrint, InteractiveHtmlViewer, InteractiveHtmlExport });",
  ctx
);
const { DiagramPrint, InteractiveHtmlViewer, InteractiveHtmlExport } = ctx;

test("build guard: new JS files never contain literal script opening tag", () => {
  for (const f of [
    "js/core/diagram-print-page.js",
    "js/core/interactive-html-viewer.js",
    "js/core/interactive-html-export.js",
    "js/ui/pdf-html-export-dialog.js",
  ]) {
    assert.ok(!/<script/i.test(read(f)), `${f} contains literal '<script'`);
  }
});

test("diagram-print: fit, fixed paper sizes, 200-inch PDF clamp, multi-page, single style attr", () => {
  const fit = DiagramPrint.computePageLayout(960, 480, "fit", false);
  assert.equal(fit.unit, "in");
  assert.equal(fit.clamped, false);
  assert.ok(fit.pageW > fit.drawW && fit.pageH > fit.drawH);

  const a4l = DiagramPrint.computePageLayout(1920, 1080, "a4-l", false);
  assert.equal(a4l.unit, "mm");
  assert.equal(a4l.pageW, 297);
  assert.equal(a4l.pageH, 210);
  assert.ok(a4l.drawW <= 281.01 && a4l.drawH <= 194.01);

  const huge = DiagramPrint.computePageLayout(30000, 10000, "fit", false);
  assert.equal(huge.clamped, true);
  assert.ok(huge.pageW <= 200 && huge.pageH <= 200);
  assert.ok(huge.scale < 0.7);

  const built = DiagramPrint.buildPrintHtml([
    { title: "Context View", svg: '<svg viewBox="0 0 800 600" style="max-width:none"><!-- SECRET_COMMENT --><metadata data-diagram-src="YWJj"></metadata><defs><filter id="ds"><feDropShadow dx="2" dy="2"/></filter></defs><rect filter="url(#ds)" style="filter:drop-shadow(0 2px 4px #000);fill:#fff" width="100" height="100"/></svg>' },
    { title: "Container View", svg: '<svg viewBox="0 0 1000 500"><text x="10" y="20">Xin chào</text></svg>' },
  ], { paper: "fit", title: "Demo", stripShadows: true });
  assert.equal(built.pageCount, 2);
  assert.ok(built.html.includes("@page p0"));
  assert.ok(built.html.includes("@page p1"));
  assert.ok(built.html.includes("Context View"));
  assert.ok(built.html.includes("Container View"));
  assert.ok(!built.html.includes("SECRET_COMMENT"));
  assert.ok(!built.html.includes("data-diagram-src"));
  assert.ok(!built.html.includes("feDropShadow"));
  assert.ok(!built.html.includes("drop-shadow"));
  const svgTag = /<svg\b[^>]*>/i.exec(built.html)[0];
  assert.equal((svgTag.match(/\bstyle="/gi) || []).length, 1, `Duplicate style attribute in ${svgTag}`);
});

test("interactive-html: SHA-256 matches node:crypto and CSP header is exact", () => {
  for (const sample of ["", "abc", "Xin chào Việt Nam 123", InteractiveHtmlViewer.source()]) {
    const expected = crypto.createHash("sha256").update(sample, "utf8").digest("base64");
    assert.equal(InteractiveHtmlExport.sha256Base64(sample), expected);
  }
  const built = InteractiveHtmlExport.buildHtml({
    title: "Test Diagram",
    views: [{ id: "v1", label: "Main", svg: '<svg viewBox="0 0 100 100"><text x="10" y="20">OK</text></svg>' }],
    lang: "vi",
  });
  assert.ok(built.html.includes(`default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'sha256-${built.hash}'`));
  assert.ok(built.html.includes(`<script>${InteractiveHtmlViewer.source()}</script>`));
});

test("interactive-html: omits source by default and includes it only when requested", () => {
  const secretSrc = "Table users { id int [pk] } // INTERNAL_ONLY_NOTE_987";
  const without = InteractiveHtmlExport.buildHtml({
    title: "Shop",
    views: [{ id: "v1", label: "Shop", svg: '<svg viewBox="0 0 200 100"><!-- SVG_COMMENT_123 --><metadata data-diagram-src="abc"></metadata><text>users</text></svg>' }],
    source: secretSrc,
    includeSource: false,
  });
  assert.ok(!without.html.includes("INTERNAL_ONLY_NOTE_987"));
  assert.ok(!without.html.includes("SVG_COMMENT_123"));
  assert.ok(!without.html.includes("data-diagram-src"));

  const withSrc = InteractiveHtmlExport.buildHtml({
    title: "Shop",
    views: [{ id: "v1", label: "Shop", svg: '<svg viewBox="0 0 200 100"><text>users</text></svg>' }],
    source: secretSrc,
    includeSource: true,
  });
  assert.ok(withSrc.html.includes("INTERNAL_ONLY_NOTE_987"));
});

test("interactive-html: escapes HTML/XSS labels so <img onerror=...> renders as literal text", () => {
  const payloadTitle = '<img src=x onerror="alert(2)">';
  const built = InteractiveHtmlExport.buildHtml({
    title: payloadTitle,
    views: [{
      id: "v1",
      label: payloadTitle,
      svg: '<svg viewBox="0 0 300 100"><g class="node"><text x="10" y="30">&lt;img onerror=alert(1)&gt;</text></g></svg>',
    }],
  });
  assert.ok(!built.html.includes('<img src=x onerror="alert(2)">'));
  assert.ok(built.html.includes("&lt;img src=x onerror=&quot;alert(2)&quot;&gt;"));
  assert.ok(!built.html.includes("<img onerror=alert(1)>"));
  assert.equal((built.html.match(/<script\b/gi) || []).length, 1, "Only the single hashed viewer script tag should exist");
});
