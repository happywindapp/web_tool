// Semantic FIX message diff: matches fields by (repeating-group path + tag + occurrence) rather than raw position,
// with optional "ignore technical tags" (8/9/10/34/52/60/122/369/11/17) and CSV / Markdown export.
const FixDiff = (() => {
  const TECH_TAGS = new Set(["8", "9", "10", "34", "52", "60", "122", "369", "11", "17"]);

  // Assigns a stable semantic key per field using repeating-group depth/entry + tag + occurrence count.
  function indexFields(msg, dict) {
    const stack = [], occ = new Map(), list = [];
    for (const f of msg.fields) {
      if (f.tag === null) continue;
      while (stack.length > f.depth) stack.pop();
      if (f.depth > 0 && f.first) {
        if (stack.length === f.depth) stack[stack.length - 1] = `#${f.entry}`;
        else stack.push(`#${f.entry}`);
      }
      const prefix = stack.length ? stack.join("/") + "/" : "";
      const base = prefix + f.tag;
      const n = (occ.get(base) || 0) + 1;
      occ.set(base, n);
      const key = n > 1 ? `${base}[${n}]` : base;
      list.push({ key, tag: f.tag, groupPath: prefix.slice(0, -1), value: f.value, name: FixDict.name(dict, f.tag) || "", tech: TECH_TAGS.has(f.tag) });
    }
    return list;
  }

  // Accepts analysed msg objects (or raw FIX strings) + dict + { ignoreTech }.
  function compare(msgA, msgB, dict, opts = {}) {
    const aList = msgA ? indexFields(msgA, dict) : [];
    const bList = msgB ? indexFields(msgB, dict) : [];
    const mapA = new Map(aList.map(x => [x.key, x]));
    const mapB = new Map(bList.map(x => [x.key, x]));
    const order = [...aList.map(x => x.key), ...bList.map(x => x.key).filter(k => !mapA.has(k))];
    const rows = [];
    const counts = { same: 0, diff: 0, onlyA: 0, onlyB: 0, skippedTech: 0 };

    for (const key of order) {
      const fa = mapA.get(key) || null, fb = mapB.get(key) || null;
      const ref = fa || fb;
      if (opts.ignoreTech && ref.tech) { counts.skippedTech++; continue; }
      let status = "same";
      if (fa && !fb) status = "onlyA";
      else if (!fa && fb) status = "onlyB";
      else if (fa.value !== fb.value) status = "diff";
      counts[status]++;
      rows.push({ key, tag: ref.tag, name: ref.name, groupPath: ref.groupPath, a: fa ? fa.value : "", b: fb ? fb.value : "", status, tech: ref.tech });
    }
    return { rows, counts };
  }

  function toCsv(res) {
    const q = v => {
      const s = String(v ?? "");
      const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? "'" + s : s;
      return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const head = ["Status", "Group", "Tag", "Name", "A", "B"].map(q).join(",");
    return "﻿" + [head, ...res.rows.map(r => [r.status, r.groupPath, r.tag, r.name, r.a, r.b].map(q).join(","))].join("\r\n");
  }

  function toMarkdown(res, onlyDiff = false) {
    const esc = s => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
    const rows = onlyDiff ? res.rows.filter(r => r.status !== "same") : res.rows;
    const head = "| Status | Tag | Name | A | B |\n|---|---|---|---|---|";
    return [head, ...rows.map(r => `| ${r.status} | ${esc(r.groupPath ? r.groupPath + "/" + r.tag : r.tag)} | ${esc(r.name)} | \`${esc(r.a)}\` | \`${esc(r.b)}\` |`)].join("\n");
  }

  return { compare, toCsv, toMarkdown, TECH_TAGS };
})();
