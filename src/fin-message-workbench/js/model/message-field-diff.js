// Pure field-level diff of two SWIFT MT messages: pairs Block 1/2/3/5 by parsed component and Block 4 by sequence path + tag + qualifier + nth occurrence (order-independent within a sequence).
const FinDiff = (() => {
  const B1_PARTS = [
    ["appId", "Ứng dụng", "Application", false],
    ["service", "Dịch vụ", "Service", false],
    ["ltAddress", "Địa chỉ LT", "LT address", false],
    ["session", "Phiên", "Session", true],
    ["sequence", "Số thứ tự (ISN)", "Sequence (ISN)", true],
  ];
  const B2_PARTS = [
    ["io", "Chiều (I/O)", "Direction (I/O)", false, true],
    ["mt", "Loại MT", "MT type", false, true],
    ["receiver", "Bên nhận", "Receiver", false, false],
    ["sender", "Bên gửi (MIR)", "Sender (MIR)", false, false],
    ["priority", "Ưu tiên", "Priority", false, true],
    ["inputTime", "Giờ nhập", "Input time", true, false],
    ["mir", "MIR", "MIR", true, false],
    ["outputDate", "Ngày nhận", "Output date", true, false],
    ["outputTime", "Giờ nhận", "Output time", true, false],
  ];
  const PART_LABELS = Object.fromEntries([
    ...B1_PARTS.map(([k, vi, en]) => [`B1.${k}`, [vi, en]]),
    ...B2_PARTS.map(([k, vi, en]) => [`B2.${k}`, [vi, en]]),
  ]);

  const toMsg = (input, index = 0) => {
    if (!input) return null;
    if (typeof input === "string") {
      const list = FinBlocks.parse(input).messages;
      return list[index] || list[0] || null;
    }
    return input;
  };

  // Sent "I" vs VSD echo dialect "I + MIR" (fin.b2-input-mir): receiver is omitted by the echo format and sender comes from MIR.
  const isInputMir = b2 => !!(b2 && b2.io === "I" && b2.mir);
  const isInputMirPair = (mA, mB) => !!(mA && mB && mA.b2 && mB.b2 && mA.b2.io === "I" && mB.b2.io === "I" && isInputMir(mA.b2) !== isInputMir(mB.b2));

  function extractB1(m) {
    if (!m || !m.b1) return [];
    return B1_PARTS.map(([tag, , , tech]) => ({
      section: "B1", path: "B1", tag, qual: "", occ: 1, key: `B1|${tag}`, value: m.b1[tag] ?? "", text: "", tech,
    }));
  }

  function extractB2(m, mirPair) {
    if (!m || !m.b2) return [];
    const out = [];
    for (const [tag, , , baseTech, always] of B2_PARTS) {
      const val = m.b2[tag] ?? "";
      if (!always && val === "") continue;
      const tech = baseTech || (mirPair && (tag === "receiver" || tag === "sender"));
      out.push({ section: "B2", path: "B2", tag, qual: "", occ: 1, key: `B2|${tag}`, value: val, text: "", tech });
    }
    return out;
  }

  function extractSubs(list, section, tech) {
    if (!list || !list.length) return [];
    const seen = new Map();
    return list.map(s => {
      const tag = s.tag || "(raw)";
      const occ = (seen.get(tag) || 0) + 1;
      seen.set(tag, occ);
      return { section, path: section, tag, qual: "", occ, key: `${section}|${tag}|${occ}`, value: s.value ?? "", text: "", tech };
    });
  }

  function walkTree(node, seqPath, emit) {
    const items = [];
    for (const f of node.fields || []) if (f.tag !== "16R" && f.tag !== "16S") items.push({ kind: "f", pos: f.pos || { line: 0, col: 0 }, f });
    for (const c of node.children || []) items.push({ kind: "c", pos: c.pos || { line: 0, col: 0 }, c });
    items.sort((x, y) => x.pos.line - y.pos.line || x.pos.col - y.pos.col);

    const fieldCount = new Map(), childCount = new Map();
    for (const it of items) {
      if (it.kind === "f") {
        const f = it.f, qual = f.qual || "", fk = `${f.tag}|${qual}`;
        const occ = (fieldCount.get(fk) || 0) + 1;
        fieldCount.set(fk, occ);
        const value = f.issuer ? `${f.issuer}/${f.value}` : f.value;
        const text = f.text && f.text !== f.value ? (f.issuer ? `${f.issuer}/${f.text}` : f.text) : "";
        const tech = f.tag === "20" || (f.tag === "20C" && qual === "SEME");
        emit({ section: "B4", path: seqPath, tag: f.tag, qual, occ, key: `B4|${seqPath}|${f.tag}|${qual}|${occ}`, value, text, tech });
      } else {
        const name = it.c.name || "?";
        const n = (childCount.get(name) || 0) + 1;
        childCount.set(name, n);
        const seg = n > 1 ? `${name}[${n}]` : name;
        walkTree(it.c, seqPath ? `${seqPath}/${seg}` : seg, emit);
      }
    }
  }

  function extractB4(m) {
    if (!m) return [];
    const out = [];
    if (m.system && m.system.length) {
      const seen = new Map();
      for (const s of m.system) {
        const tag = s.tag || "(raw)";
        const occ = (seen.get(tag) || 0) + 1;
        seen.set(tag, occ);
        out.push({ section: "B4", path: "SYS", tag, qual: "", occ, key: `B4|SYS|${tag}|${occ}`, value: s.value ?? "", text: "", tech: tag === "177" });
      }
    }
    if (m.tree && ((m.tree.fields && m.tree.fields.length) || (m.tree.children && m.tree.children.length))) {
      walkTree(m.tree, "", item => out.push(item));
    }
    return out;
  }

  function makeRow(a, b) {
    const ref = a || b;
    const va = a !== null ? a.value : null;
    const vb = b !== null ? b.value : null;
    const state = a === null ? "onlyB" : b === null ? "onlyA" : va === vb ? "same" : "diff";
    return {
      section: ref.section,
      path: ref.path,
      tag: ref.tag,
      qual: ref.qual,
      occ: ref.occ,
      a: va,
      b: vb,
      textA: a ? a.text : "",
      textB: b ? b.text : "",
      state,
      tech: !!(a && a.tech) || !!(b && b.tech),
    };
  }

  // Keeps A's order and places onlyB rows right after their nearest matched predecessor in B so sequence grouping stays intact.
  function mergeSection(listA, listB) {
    const byKeyA = new Map(listA.map(x => [x.key, x]));
    const byKeyB = new Map(listB.map(x => [x.key, x]));
    const after = new Map();
    let anchor = "";
    for (const b of listB) {
      if (byKeyA.has(b.key)) { anchor = b.key; continue; }
      if (!after.has(anchor)) after.set(anchor, []);
      after.get(anchor).push(b);
    }
    const out = [];
    for (const b of after.get("") || []) out.push(makeRow(null, b));
    for (const a of listA) {
      out.push(makeRow(a, byKeyB.get(a.key) || null));
      for (const b of after.get(a.key) || []) out.push(makeRow(null, b));
    }
    return out;
  }

  function mtCode(m) {
    if (!m) return "";
    if (m.kind === "ack") return "F21";
    if (!m.b2 || !m.b2.mt) return "";
    const sub = m.b2.mt === "598" ? (m.fields.find(f => f.tag === "12")?.value || "").trim() : "";
    return `${m.b2.io}${m.b2.mt}${sub ? "." + sub : ""}`;
  }

  function label(row, lang = "vi") {
    const l = lang === "en" ? 1 : 0;
    const part = PART_LABELS[`${row.section}.${row.tag}`];
    if (part) return part[l];
    if (row.section === "B4" && row.path !== "SYS" && typeof FinFormats !== "undefined") {
      const key = row.qual ? `${row.tag}::${row.qual}` : row.tag;
      const mean = FinFormats.mean(key);
      if (mean) return mean[l] || mean[0];
    }
    return "";
  }

  function parseIgnoreKeys(input) {
    if (!input) return new Set();
    const arr = Array.isArray(input) ? input : String(input).split(/[,\s;]+/);
    return new Set(arr.map(s => String(s || "").trim().replace(/^:/, "").replace(/:$/, "").toUpperCase()).filter(Boolean));
  }

  function isIgnoredKey(row, ignoreSet) {
    if (!ignoreSet || !ignoreSet.size) return false;
    const sec = row.section.toUpperCase();
    const tag = row.tag.toUpperCase();
    const qual = (row.qual || "").toUpperCase();
    const path = (row.path || "").toUpperCase();
    const tq = qual ? `${tag}::${qual}` : tag;
    if (ignoreSet.has(sec) || ignoreSet.has(`${sec}.${tag}`) || ignoreSet.has(`${sec}:${tag}`)) return true;
    if (ignoreSet.has(tq) || ignoreSet.has(tag)) return true;
    if (path && path !== "SYS" && path !== sec) {
      if (ignoreSet.has(`${path}/${tq}`) || ignoreSet.has(`${path}/${tag}`)) return true;
      const lastSeg = path.split("/").pop().replace(/\[\d+\]$/, "");
      if (ignoreSet.has(`${lastSeg}/${tq}`) || ignoreSet.has(`${lastSeg}/${tag}`)) return true;
    }
    return false;
  }

  function compare(inputA, inputB, opts = {}) {
    const mA = toMsg(inputA, opts.indexA || 0);
    const mB = toMsg(inputB, opts.indexB || 0);
    const mirPair = isInputMirPair(mA, mB);
    const rawRows = [
      ...mergeSection(extractB1(mA), extractB1(mB)),
      ...mergeSection(extractB2(mA, mirPair), extractB2(mB, mirPair)),
      ...mergeSection(extractSubs(mA && mA.b3, "B3", false), extractSubs(mB && mB.b3, "B3", false)),
      ...mergeSection(extractB4(mA), extractB4(mB)),
      ...mergeSection(extractSubs(mA && mA.b5, "B5", true), extractSubs(mB && mB.b5, "B5", true)),
    ];

    const ignoreTech = !!opts.ignoreTech;
    const ignoreSet = parseIgnoreKeys(opts.ignoreKeys);
    let ignoredTech = 0, ignoredKeys = 0;
    const active = rawRows.filter(r => {
      if (ignoreTech && r.tech) { ignoredTech++; return false; }
      if (isIgnoredKey(r, ignoreSet)) { ignoredKeys++; return false; }
      return true;
    });
    const summary = { total: active.length, same: 0, diff: 0, onlyA: 0, onlyB: 0, changed: 0, ignoredTech, ignoredKeys };
    for (const r of active) {
      summary[r.state]++;
      if (r.state !== "same") summary.changed++;
    }
    const rows = opts.onlyDiff ? active.filter(r => r.state !== "same") : active;
    const mtA = mtCode(mA), mtB = mtCode(mB);
    const sameMt = !!(mA && mB && ((mA.kind === "ack" && mB.kind === "ack") || (mA.b2 && mB.b2 && mA.b2.mt === mB.b2.mt)));
    return { rows, summary, meta: { mtA, mtB, sameMt, hasA: !!mA, hasB: !!mB } };
  }

  return { compare, label, parseIgnoreKeys };
})();
