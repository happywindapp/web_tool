// Phase 20 demo content (labels in demo-samples-phase-20.js); all fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  // Fills the Find in files form as a user would, searches the open tabs only, then opens the preview.
  const search = (q, repl, regex) => () => {
    $("sxQuery").value = q;
    $("sxReplace").value = repl;
    $("sxRegex").checked = regex;
    $("sxFolder").checked = false;
    SidePanels.show("search");
    let n = 0;
    const wait = setInterval(() => { if (!$("sxReplaceAll").disabled) $("sxReplaceAll").click(); if (!$("sxReplaceAll").disabled || ++n > 50) clearInterval(wait); }, 100);
  };
  const A = `const fee = calcFee(order);\nconst total = price + calcFee(order) - calcFee(refund);\n// calcFee is also named in this comment\n`;
  const B = `import { calcFee } from "./fees.js";\nexport const show = o => o.id + ": " + calcFee(o);\n`;
  const EMOJI = `ready 🚀\n🚀🚀 go\n\nlast line without a newline`;
  // The "disk" is a made-up copy in memory: the dialog is the real one.
  const BASE = `server:\n  host: demo.internal\n  port: 8080\n  timeout: 30\nlog:\n  level: info\n  file: app.log\n`;
  const merge = disk => () => {
    const d = Views.activeDoc();
    DiskBase.set(d, BASE);
    DiskMerge.open(d, async () => ({ file: { size: disk.length, lastModified: 1 }, text: disk }));
  };
  return {
    "workspace-templates": { payload: () => ({ v: 1, views: [[t("orders.log", "2026-11-20 09:30:02.000 ERROR order 1002 rejected\n"), t("orders.csv", "id,qty\n1,2\n")], []] }), after: () => Workspaces.manage() },
    "disk-merge": { payload: () => ({ v: 1, views: [[t("app.yaml", BASE.replace("8080", "9090"))], []] }), after: merge(BASE.replace("level: info", "level: debug") + "  keep: 7\n") },
    "disk-merge-conflict": { payload: () => ({ v: 1, views: [[t("app.yaml", BASE.replace("8080", "9090").replace("  file: app.log\n", ""))], []] }), after: merge(BASE.replace("8080", "7070").replace("app.log", "service.log").replace("host: demo", "host: demo2")) },
    "replace-preview": { payload: () => ({ v: 1, views: [[t("orders.js", A), t("view.js", B)], []] }), after: search("calcFee", "computeFee", false) },
    "replace-preview-empty-match": { payload: () => ({ v: 1, views: [[t("notes.txt", EMOJI)], []] }), after: search("^|(🚀)", "> $1", true) },
  };
})());
