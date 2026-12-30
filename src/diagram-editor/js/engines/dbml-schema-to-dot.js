// DBML schema JSON → Graphviz DOT. Node ids are generated, every label goes through esc(), colours are whitelisted: DOT stays safe with untrusted text.
const DbmlToDot = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const color = (c, d) => /^#[0-9a-f]{3,8}$/i.test(c || "") ? c : d;
  const keyOf = (schema, name) => `${schema || "public"}.${name}`;
  const titleOf = t => t.schemaName && t.schemaName !== "public" ? `${t.schemaName}.${t.name}` : t.name;
  const noteOf = x => { const v = x?.note?.value ?? (typeof x?.note === "string" ? x.note : ""); return String(v || "").replace(/\s+/g, " ").trim(); };

  const tr = s => typeof T === "function" ? T(s) : s;
  const plainSchema = s => /^(?:|dbo|public)$/i.test(s || "") ? "" : String(s).toLowerCase();
  const diffKey = (schema, name) => `${plainSchema(schema)}.${String(name).toLowerCase()}`;
  const diffEntryKey = name => {
    const idx = name.indexOf(".");
    return idx >= 0 ? diffKey(name.slice(0, idx), name.slice(idx + 1)) : diffKey("", name);
  };

  function diffColText(c, dCol) {
    if (!dCol || dCol.state !== "change") return esc(c.type?.type_name ?? "") + (c.not_null ? " NN" : "");
    const parts = [];
    for (const ch of dCol.changes || []) {
      if (ch.what === "type") parts.push(`${esc(ch.from)} → ${esc(ch.to)}`);
      else if (ch.what === "null") parts.push(`${esc(ch.from)} → ${esc(ch.to)}`);
      else if (ch.what === "default") parts.push(`def ${esc(ch.from)} → ${esc(ch.to)}`);
      else if (ch.what === "auto") parts.push(`auto ${esc(ch.from)} → ${esc(ch.to)}`);
      else parts.push(`${esc(ch.from)} → ${esc(ch.to)}`);
    }
    return parts.join("; ") || esc(c.type?.type_name ?? "");
  }

  function fieldRow(f, i, flags, dCol, rowBg) {
    const mark = dCol?.state === "add" ? "+ " : dCol?.state === "drop" ? "− " : dCol?.state === "change" ? "~ " : "";
    const tags = [f.pk && "PK", flags.has(f.name) && "FK", f.unique && !f.pk && "UQ"].filter(Boolean).join(" ");
    const name = f.pk ? `<B>${mark}${esc(f.name)}</B>` : `${mark}${esc(f.name)}`;
    const type = diffColText(f, dCol);
    const note = noteOf(f), tip = note ? ` TOOLTIP="${esc(note)}"` : "";
    const bg = rowBg ? ` BGCOLOR="${rowBg}"` : "";
    return `<TR><TD PORT="l${i}" ALIGN="LEFT"${bg}${tip}><FONT COLOR="#b45309" POINT-SIZE="9">${tags || " "}</FONT></TD>` +
      `<TD ALIGN="LEFT"${bg}${tip}>${name}</TD><TD PORT="r${i}" ALIGN="LEFT"${bg}${tip}><FONT COLOR="#475569">${type}</FONT></TD></TR>`;
  }

  const DIFF_HEAD = { add: "#15803d", drop: "#b91c1c", change: "#b45309" };
  const DIFF_ROW = { add: "#dcfce7", drop: "#fee2e2", change: "#fef3c7" };
  const DIFF_PREFIX = { add: "+ ", drop: "− ", change: "~ " };

  function tableNode(t, id, opts, fks, hidden, dTable) {
    const k = keyOf(t.schemaName, t.name), flags = fks.get(k) || new Set();
    const colDiff = new Map((dTable?.cols || []).map(c => [c.name.toLowerCase(), c]));
    const tblBg = dTable?.state === "add" ? DIFF_ROW.add : dTable?.state === "drop" ? DIFF_ROW.drop : "";
    const shown = t.fields.map((f, i) => [f, i]).filter(([f]) => opts.fields !== "keys" || f.pk || f.unique || flags.has(f.name) || colDiff.has(f.name.toLowerCase()));
    const rows = shown.map(([f, i]) => {
      const dc = colDiff.get(f.name.toLowerCase());
      return fieldRow(f, i, flags, dc, dc ? DIFF_ROW[dc.state] : tblBg);
    });
    // Columns the drawn schema does not have: dropped ones, or added ones when the comparison is turned round.
    if (dTable?.state === "change") {
      const own = new Set(t.fields.map(f => f.name.toLowerCase()));
      (dTable.cols || []).filter(c => c.state !== "change" && !own.has(c.name.toLowerCase())).forEach((c, idx) => {
        const side = c.a || c.b, fake = { name: c.name, pk: false, unique: false, not_null: !!side?.notNull, type: { type_name: side?.type || "" } };
        rows.push(fieldRow(fake, `d${idx}`, new Set(), c, DIFF_ROW[c.state]));
      });
    }
    const body = rows.join("") || `<TR><TD COLSPAN="3"> </TD></TR>`;
    const badge = hidden > 0 ? ` <FONT COLOR="#fef08a">+${hidden}</FONT>` : "";
    const headBg = dTable ? DIFF_HEAD[dTable.state] : color(t.headerColor, "#0e7490");
    const prefix = dTable ? DIFF_PREFIX[dTable.state] : "";
    const head = `<TR><TD COLSPAN="3" BGCOLOR="${headBg}"><FONT COLOR="#ffffff"><B>${prefix}${esc(titleOf(t))}</B>${badge}</FONT></TD></TR>`;
    const note = noteOf(t), tip = note ? `, tooltip="${esc(note)}"` : "";
    return `  ${id} [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="4" COLOR="#94a3b8" BGCOLOR="#ffffff">${head}${body}</TABLE>>${tip}];`;
  }

  function ghostTableNode(dt, id) {
    const t = dt.a || dt.b, line = DIFF_HEAD[dt.state], bg = dt.state === "add" ? "#f0fdf4" : "#fff5f5";
    const rows = (t.cols || []).map((c, i) => {
      const fake = { name: c.name, pk: false, unique: false, not_null: !!c.notNull, type: { type_name: c.type || "" } };
      return fieldRow(fake, i, new Set(), { state: dt.state }, DIFF_ROW[dt.state]);
    }).join("") || `<TR><TD COLSPAN="3"> </TD></TR>`;
    const name = plainSchema(t.schema) ? `${t.schema}.${t.name}` : t.name;
    const head = `<TR><TD COLSPAN="3" BGCOLOR="${line}"><FONT COLOR="#ffffff"><B>${DIFF_PREFIX[dt.state]}${esc(name)}</B></FONT></TD></TR>`;
    return `  ${id} [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="4" COLOR="${line}" BGCOLOR="${bg}">${head}${rows}</TABLE>>];`;
  }

  function diffLegend() {
    const title = esc(tr("Chú thích so sánh")), add = esc(tr("Thêm")), del = esc(tr("Xoá")), chg = esc(tr("Đổi"));
    return [
      "  subgraph cluster_diff_legend {",
      `    label=<<B>${title}</B>>; color="#94a3b8"; fontcolor="#475569"; style="rounded";`,
      `    diff_leg [label=<<TABLE BORDER="0" CELLBORDER="1" CELLSPACING="2" CELLPADDING="4" COLOR="#cbd5e1">` +
      `<TR><TD BGCOLOR="#dcfce7"><FONT COLOR="#15803d"><B>+ ${add}</B></FONT></TD>` +
      `<TD BGCOLOR="#fee2e2"><FONT COLOR="#b91c1c"><B>− ${del}</B></FONT></TD>` +
      `<TD BGCOLOR="#fef3c7"><FONT COLOR="#b45309"><B>~ ${chg}</B></FONT></TD></TR></TABLE>>];`,
      "  }",
    ];
  }

  function enumNode(e, id) {
    const rows = e.values.map(v => `<TR><TD ALIGN="LEFT">${esc(v.name)}</TD></TR>`).join("");
    return `  ${id} [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="4" COLOR="#94a3b8" BGCOLOR="#ffffff"><TR><TD BGCOLOR="#7c3aed"><FONT COLOR="#ffffff"><B>${esc(e.name)}</B> «enum»</FONT></TD></TR>${rows}</TABLE>>];`;
  }

  // The FK side is the "*" endpoint; one-to-one refs keep the declared order, DBML writes them left-to-right.
  const fkEnd = r => r.endpoints[0].relation === "*" || r.endpoints[1].relation !== "*" ? 0 : 1;

  function foreignKeys(db) {
    const fks = new Map();
    for (const r of db.refs) {
      const end = r.endpoints[fkEnd(r)], k = keyOf(end.schemaName, end.tableName);
      if (!fks.has(k)) fks.set(k, new Set());
      end.fieldNames.forEach(f => fks.get(k).add(f));
    }
    return fks;
  }

  const normKey = raw => {
    const s = String(raw || "").trim();
    const idx = s.indexOf(".");
    if (idx < 0) return `public.${s}`;
    const sc = s.slice(0, idx), nm = s.slice(idx + 1);
    return /^(?:|dbo|public)$/i.test(sc) ? `public.${nm}` : `${sc}.${nm}`;
  };

  function diffGraphExtras(db, diff) {
    const ghosts = new Map(), extraEdges = [];
    if (!diff) return { ghosts, extraEdges };
    const canon = new Map((db.tables || []).map(t => [diffKey(t.schemaName, t.name), keyOf(t.schemaName, t.name)]));
    const toKey = (schema, name) => canon.get(diffKey(schema, name)) || normKey(plainSchema(schema) ? `${schema}.${name}` : name);
    const drawn = new Set((db.refs || []).flatMap(r => { const [a, b] = r.endpoints.map(e => keyOf(e.schemaName, e.tableName)); return [`${a}>${b}`, `${b}>${a}`]; }));
    const link = (k, f) => { const to = toKey(f.toSchema, f.toTable); if (!drawn.has(`${k}>${to}`)) extraEdges.push([k, to]); };
    (diff.tables || []).forEach((dt, i) => {
      const side = dt.a || dt.b, k = toKey(side.schema, side.name);
      if (dt.state !== "change") {
        if (canon.has(diffKey(side.schema, side.name))) return;
        ghosts.set(k, { dt, i });
        (side.fks || []).forEach(f => link(k, f));
      } else for (const dk of dt.keys || []) if (dk.kind === "fk" && dk.state !== "change") link(k, dk.a || dk.b);
    });
    return { ghosts, extraEdges };
  }

  function parseNear(group) {
    const m = /^near:(\d+):(.+)$/.exec(String(group || ""));
    if (!m) return null;
    const hops = Math.min(9, Math.max(1, +m[1])), raw = m[2].trim();
    if (!raw) return null;
    return { hops, tableKey: normKey(raw), display: raw.replace(/^public\./, "") };
  }

  function hiddenCounts(db, allowed, diff = null) {
    const counts = new Map();
    if (!allowed) return counts;
    const bump = k => counts.set(k, (counts.get(k) || 0) + 1);
    const edges = [];
    for (const r of db.refs || []) {
      edges.push([keyOf(r.endpoints[0].schemaName, r.endpoints[0].tableName), keyOf(r.endpoints[1].schemaName, r.endpoints[1].tableName)]);
    }
    if (diff) edges.push(...diffGraphExtras(db, diff).extraEdges);
    for (const [ka, kb] of edges) {
      if (ka === kb) continue;
      if (allowed.has(ka) && !allowed.has(kb)) bump(ka);
      if (allowed.has(kb) && !allowed.has(ka)) bump(kb);
    }
    return counts;
  }

  function visibleTables(db, group, diff = null) {
    if (!group || group === "all") return null;
    const extras = diffGraphExtras(db, diff);
    const near = parseNear(group);
    if (near) {
      const exists = (db.tables || []).some(t => keyOf(t.schemaName, t.name) === near.tableKey) || extras.ghosts.has(near.tableKey);
      if (!exists) return null;
      const adj = new Map();
      const link = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b); };
      for (const r of db.refs || []) {
        const ka = keyOf(r.endpoints[0].schemaName, r.endpoints[0].tableName);
        const kb = keyOf(r.endpoints[1].schemaName, r.endpoints[1].tableName);
        if (ka !== kb) { link(ka, kb); link(kb, ka); }
      }
      for (const [ka, kb] of extras.extraEdges) {
        if (ka !== kb) { link(ka, kb); link(kb, ka); }
      }
      const seen = new Set([near.tableKey]), q = [[near.tableKey, 0]];
      for (let i = 0; i < q.length; i++) {
        const [cur, d] = q[i];
        if (d >= near.hops) continue;
        for (const nxt of adj.get(cur) || []) if (!seen.has(nxt)) { seen.add(nxt); q.push([nxt, d + 1]); }
      }
      return seen;
    }
    const only = group.startsWith("only:"), name = group.replace(/^(?:only|rel):/, "");
    const g = (db.tableGroups || []).find(x => x.name === name);
    if (!g) return null;
    const set = new Set(g.tables.map(t => keyOf(t.schemaName, t.name)));
    if (!only) {
      const base = new Set(set);
      for (const r of db.refs || []) {
        const ka = keyOf(r.endpoints[0].schemaName, r.endpoints[0].tableName);
        const kb = keyOf(r.endpoints[1].schemaName, r.endpoints[1].tableName);
        if (base.has(ka)) set.add(kb);
        if (base.has(kb)) set.add(ka);
      }
      for (const [ka, kb] of extras.extraEdges) {
        if (base.has(ka)) set.add(kb);
        if (base.has(kb)) set.add(ka);
      }
    }
    return set;
  }

  function build(db, { rankdir = "LR", fields = "all", enums = "show", group = "all", diff = null, diffOnly = false } = {}) {
    const allowed = visibleTables(db, group, diff), hidden = hiddenCounts(db, allowed, diff);
    const diffMap = diff ? new Map((diff.tables || []).map(dt => [diffEntryKey(dt.name), dt])) : null;
    const ids = new Map(), fks = foreignKeys(db), opts = { fields };
    db.tables.forEach((t, i) => {
      const k = keyOf(t.schemaName, t.name);
      if (diff && diffOnly && !diffMap.has(diffKey(t.schemaName, t.name))) return;
      if (!allowed || allowed.has(k)) ids.set(k, { id: `t${i}`, t, dt: diffMap?.get(diffKey(t.schemaName, t.name)) || null });
    });
    const nodes = new Set(), lines = [];
    const tableLine = key => { const x = ids.get(key); nodes.add(key); return tableNode(x.t, x.id, opts, fks, hidden.get(key) || 0, x.dt); };

    if (diff) lines.push(...diffLegend());

    (db.tableGroups || []).forEach((g, i) => {
      const inside = g.tables.map(t => keyOf(t.schemaName, t.name)).filter(k => ids.has(k) && !nodes.has(k));
      if (!inside.length) return;
      const c = color(g.color, "#64748b");
      lines.push(`  subgraph cluster_${i} {`, `    label=<<B>${esc(g.name)}</B>>; color="${c}"; fontcolor="${c}"; style="rounded,dashed";`, ...inside.map(k => "  " + tableLine(k)), "  }");
    });
    for (const k of ids.keys()) if (!nodes.has(k)) lines.push(tableLine(k));

    for (const [k, { dt, i }] of diffGraphExtras(db, diff).ghosts) if (!allowed || allowed.has(k)) lines.push(ghostTableNode(dt, `tghost${i}`));

    const enumIds = new Map();
    if (enums !== "hide") {
      const used = allowed ? new Set([...ids.values()].flatMap(x => x.t.fields.map(f => f.type?.type_name))) : null;
      (db.enums || []).forEach((e, i) => {
        if (used && !used.has(e.name)) return;
        enumIds.set(e.name, `e${i}`); lines.push(enumNode(e, `e${i}`));
      });
    }

    const port = (x, name, side) => {
      const i = x.t.fields.findIndex(f => f.name === name);
      const hidden = i < 0 || (fields === "keys" && !(x.t.fields[i].pk || x.t.fields[i].unique || fks.get(keyOf(x.t.schemaName, x.t.name))?.has(name)));
      return hidden ? x.id : `${x.id}:${side}${i}`;
    };
    for (const r of db.refs) {
      const from = fkEnd(r), a = r.endpoints[from], b = r.endpoints[1 - from];
      const ax = ids.get(keyOf(a.schemaName, a.tableName)), bx = ids.get(keyOf(b.schemaName, b.tableName));
      if (ax && bx) lines.push(`  ${port(ax, a.fieldNames[0], "r")} -> ${port(bx, b.fieldNames[0], "l")} [taillabel="${esc(a.relation)}", headlabel="${esc(b.relation)}"];`);
    }
    for (const x of ids.values()) x.t.fields.forEach((f, i) => {
      const e = enumIds.get(f.type?.type_name);
      if (e && (fields !== "keys" || f.pk)) lines.push(`  ${x.id}:r${i} -> ${e} [style=dashed, color="#7c3aed"];`);
    });

    const dir = rankdir === "TB" ? "TB" : "LR";
    return `digraph schema {\n  graph [rankdir=${dir}, nodesep=0.5, ranksep=1.1, fontname="Arial", fontsize=12];\n  node [shape=plain, fontname="Arial", fontsize=11];\n  edge [color="#475569", arrowsize=0.7, fontname="Arial", fontsize=10, fontcolor="#475569", labeldistance=1.6];\n${lines.join("\n")}\n}\n`;
  }

  return { build, visibleTables, parseNear, hiddenCounts, keyOf, titleOf };
})();
if (typeof module !== "undefined") module.exports = { DbmlToDot };
