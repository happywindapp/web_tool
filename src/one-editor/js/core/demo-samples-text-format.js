// Demo sample for the contextual text / Markdown formatting bar & Markmap (English fake content).
(() => {
  const SAMPLE_MD = [
    "# Release Launch Plan",
    "",
    "Overview with **bold**, *italic*, <u>underline</u>, ~~deprecated~~, H<sub>2</sub>O / m<sup>2</sup>, <span style=\"color:#dc2626\">important alert</span>, and <mark style=\"background-color:#fef08a\">highlighted note</mark>[^1].",
    "",
    "<details>",
    "<summary>Expandable release checklist</summary>",
    "",
    "Click inside the table below and press Tab to jump cells or open ⊞ to add/move/sort rows & columns.",
    "</details>",
    "",
    "## 1. Engineering Checklist",
    "- [x] Finalize API schema & contract",
    "- [x] Run automated unit tests",
    "- [ ] Verify dark & light theme contrast",
    "- [ ] Export release notes (HTML / Word / PDF)",
    "",
    "## 2. Rollout Schedule",
    "| Stage | Owner | Target Date | Status |",
    "| --- | --- | --- | --- |",
    "| Staging | Alice | 2026-12-05 | Ready |",
    "| Canary | Bob | 2026-12-08 | Pending |",
    "| Production | Team | 2026-12-10 | Scheduled |",
    "",
    "## 3. Architecture Highlights",
    "- Client-side processing",
    "  - Zero backend dependencies",
    "  - Offline-first storage",
    "- Interactive visualization",
    "  - Live Markdown preview",
    "  - Collapsible Markmap mind map",
    "",
    "> [!TIP]",
    "> Select any text and use the formatting bar above — click 🗺 for an interactive Markmap or 🔊 to read aloud.",
    "",
    "```javascript",
    "export function greet(name) {",
    "  return `Hello, ${name}!`;",
    "}",
    "```",
    "",
    "[^1]: Footnotes render automatically at the bottom of Markdown Preview and HTML/Word exports.",
    "",
  ].join("\n");

  Object.assign(DEMOS, {
    "text-format": {
      label: "Soạn văn bản & Markmap: thanh công cụ .md / .txt, màu chữ, bảng, đọc to",
      payload: () => ({ v: 1, views: [[{ n: "release-plan.md", l: "Markdown", t: SAMPLE_MD }], []] }),
      after: () => {
        const doc = Views.activeDoc(0);
        if (doc) OutputLink.run(doc, "markmap");
        StatusBar.msg(T("Mẫu: thanh định dạng hiện ngay đầu View 1 — thử tô đậm, màu chữ, bảng, chèn ảnh, đọc to, Xuất hoặc bấm 🗺 Markmap / 👁 Preview."), "good");
      },
    },
  });
})();
