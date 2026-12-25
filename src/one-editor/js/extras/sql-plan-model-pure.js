// Execution plan of either database → one model: own time / cost and share of every node, flags, the most expensive nodes. An estimated plan gets no "estimate is off" flag.
const SqlPlan = (() => {
  const LIMITS = { off: 10, offRows: 100, loops: 1000, waste: 0.9, wasteRows: 1000 };
  const walk = (n, fn, depth = 0) => { fn(n, depth); n.children.forEach(c => walk(c, fn, depth + 1)); };

  // Batch-mode operators report only their own time, all others include what is below them.
  // SQL Server gives no counters for an operator it ran as part of another (Compute Scalar): the time below it still counts.
  const total = n => n.ms === null ? n.children.reduce((s, c) => { const t = total(c); return t === null ? s : (s || 0) + t; }, null) : n.ownMs ? n.children.reduce((s, c) => s + (total(c) || 0), n.ms) : n.ms;
  function selfTimes(root, pg) {
    const ctes = [], scans = new Map();
    walk(root, n => { const m = /^CTE (.+)$/.exec(n.name || ""); if (m) ctes.push({ n, name: m[1] }); });
    // A CTE runs while its scan reads it: its time is inside the CTE Scan, not inside the node it hangs on.
    for (const c of ctes) { const list = []; walk(root, n => { if (/CTE Scan/.test(n.op) && (n.object === c.name || n.object.startsWith(c.name + " "))) list.push(n); }); const sum = list.reduce((s, n) => s + (n.ms || 0), 0); for (const n of list) scans.set(n, (scans.get(n) || 0) + (sum ? (c.n.ms || 0) * (n.ms || 0) / sum : 0)); }
    const cte = new Set(ctes.map(c => c.n));
    // An InitPlan runs inside the node that first asks for its value, which may sit below the node it is written under.
    walk(root, n => {
      const id = /^InitPlan (\S+)(?: \(returns (\$\d+))?/.exec(n.name || "");
      if (!id || !n.ms) return;
      const uses = v => id[2] ? new RegExp("\\" + id[2] + "(?!\\d)").test(v) : v.includes(`(InitPlan ${id[1]})`);
      let at = null;
      walk(root, x => { if (!at && x !== n && !x.name && x.ms >= n.ms && x.preds.some(([, v]) => uses(v))) at = x; });
      if (at && !at.children.includes(n)) { cte.add(n); scans.set(at, (scans.get(at) || 0) + n.ms); }
    });
    if (pg) rescans(root);
    walk(root, n => {
      n.total = total(n);
      n.self = n.ms === null ? null : n.ownMs ? n.ms : Math.max(0, n.ms - n.children.reduce((s, c) => s + (cte.has(c) ? 0 : total(c) || 0), 0) - (scans.get(n) || 0));
      n.selfCost = n.cost === null ? 0 : Math.max(0, n.cost - n.children.reduce((s, c) => s + (c.cost || 0) * (c.times || 1) / (n.times || 1), 0)) * (n.times || 1);
    });
  }
  // PostgreSQL prints the inner side of a nested loop for one pass: times = how often its cost is paid, never more than the join has left.
  function rescans(root) {
    walk(root, n => {
      const [out, inner] = n.children.filter(c => !c.role), f = n.times || 1;
      n.children.forEach(c => { c.times = f; });
      if (!inner || !/Nested Loop/.test(n.op)) return;
      inner.estLoops = Math.max(1, out.estRows);
      if (inner.cost && !/^(?:Materialize|Memoize)/.test(inner.op)) inner.times = f * Math.max(1, Math.min(inner.estLoops, (n.cost - out.cost) / inner.cost));
    });
  }

  function flags(n, up, st) {
    const out = [], add = (id, level, x = {}) => out.push({ id, level, ...x }), ran = n.loops !== null && n.actRows !== null;
    if (ran && n.loops > 0) {
      // Rows per loop are rounded before PostgreSQL 18: the total nearest to the estimate is the one to judge.
      const est = Math.max(1, n.perLoop === undefined ? n.estRows : n.estRows * n.loops), round = n.perLoop !== undefined && n.loops > 1 && Number.isInteger(n.perLoop) ? n.loops / 2 : 0, act = Math.max(1, Math.min(n.actRows + round, Math.max(n.actRows - round, est))), x = Math.max(est / act, act / est);
      if (x >= LIMITS.off && Math.max(est, act) >= LIMITS.offRows) add("estimate", "warn", { times: x, est: Math.round(est), act: n.actRows });
      if (n.read !== null && n.read >= LIMITS.wasteRows && 1 - n.actRows / n.read >= LIMITS.waste) add("waste", "warn", { read: n.read, kept: n.actRows });
    }
    const loops = ran ? n.loops : n.estLoops;
    if (loops >= LIMITS.loops && (n.lookup || (up && /Nested Loop/.test(up.op) && up.children.filter(c => !c.role)[1] === n))) add("loops", "warn", { loops: Math.round(loops), guess: !ran });
    if (n.spill.length) add("spill", "bad", { text: n.spill.join("; ") });
    // SQL Server names the conversion once per statement: shown on the node whose condition holds it.
    const own = st.converts.filter(c => n.preds.some(([, v]) => v.includes(c)));
    own.forEach(c => st.placed.add(c));
    for (const c of [...new Set([...own, ...n.converts, ...(n.casts || [])])]) add("convert", "bad", { text: c });
    return out;
  }

  function build(plan) {
    plan.statements.forEach((st, i) => {
      st.index = i + 1;
      st.actual = false;
      walk(st.root, n => { if (n.loops !== null) st.actual = true; });
      selfTimes(st.root, plan.engine === "pg");
      st.nodes = [];
      walk(st.root, (n, depth) => { n.depth = depth; n.key = st.nodes.length; st.nodes.push(n); });
      // Clock noise between parent and child may add up to more than the whole: then the sum is the 100%.
      const timed = st.nodes.some(n => n.self > 0), part = n => timed ? n.self || 0 : n.selfCost, sum = st.nodes.reduce((s, n) => s + part(n), 0), whole = Math.max(sum, (timed ? st.root.total : st.root.cost) || 0);
      st.by = timed ? "time" : "cost";
      st.elapsed = st.totalMs ?? (st.actual ? st.root.total : null);
      st.placed = new Set();
      const ups = new Map();
      st.nodes.forEach(n => n.children.forEach(c => ups.set(c, n)));
      for (const n of st.nodes) { n.pct = whole ? 100 * part(n) / whole : 0; n.flags = flags(n, ups.get(n), st); }
      st.flags = st.nodes.flatMap(n => n.flags.map(f => ({ ...f, node: n.key })));
      for (const c of st.converts) if (!st.placed.has(c)) st.flags.push({ id: "convert", level: "bad", text: c, node: null });
      st.warns.filter(w => w.kind === "spill").forEach(w => { if (!st.flags.some(f => f.id === "spill")) st.flags.push({ id: "spill", level: "bad", text: w.text, node: null }); });
      if (st.missing.length) st.flags.push({ id: "index", level: "warn", n: st.missing.length, node: null });
      st.others = [...st.warns.filter(w => !["spill", "convert"].includes(w.kind)), ...st.nodes.flatMap(n => n.warns.filter(w => !["spill", "convert"].includes(w.kind)))].map(w => w.kind === "convert-card" ? `${w.issue}: ${w.text}` : w.text);
      st.flags.sort((a, b) => (a.level === "bad" ? 0 : 1) - (b.level === "bad" ? 0 : 1));
      st.top = [...st.nodes].filter(n => n.pct > 0).sort((a, b) => b.pct - a.pct).slice(0, 5);
      st.weight = st.actual && st.elapsed !== null ? st.elapsed : st.root.cost || 0;
    });
    return plan;
  }

  const q = s => "[" + String(s).replace(/]/g, "]]") + "]";
  function indexSql(m) {
    const name = ("IX_" + [m.table, ...m.keys].join("_")).replace(/[^\p{L}\p{N}_]+/gu, "_").slice(0, 120);
    return `CREATE NONCLUSTERED INDEX ${q(name)}\nON ${m.schema ? q(m.schema) + "." : ""}${q(m.table)} (${m.keys.map(q).join(", ")})${m.include.length ? `\nINCLUDE (${m.include.map(q).join(", ")})` : ""};`;
  }

  // SQL or a condition without its data: strings, numbers and comments go, names stay. Of a dotted name the last `keep` parts stay (no server, no database); dq: "…" may be a string.
  function mask(sql, { keep = 2, dq = false } = {}) {
    const s = String(sql ?? ""), k = SqlTokens.tokenize(s), dot = t => t?.t === "p" && /^\.+$/.test(t.v), name = t => t?.t === "w" || t?.t === "q", off = new Set();
    for (let i = 0; i < k.length; i++) if (name(k[i])) {
      const parts = [i];
      while (dot(k[i + 1])) { let j = i + 1; while (dot(k[j])) j++; if (!name(k[j])) break; parts.push(i = j); }
      if (parts.length > keep) for (let j = parts[0]; j < parts.at(-keep); j++) off.add(j);
      else if (/^USE$/i.test(k[parts[0] - 1]?.v)) off.add(parts[0]);
    }
    // Between two tokens there is only space, comments or COPY rows.
    const gap = t => /\S/.test(t) ? t.includes("\n") ? "\n" : " " : t;
    let out = "", at = 0;
    k.forEach((t, i) => { out += gap(s.slice(at, t.a)) + (off.has(i) ? "" : t.t === "s" || (dq && t.t === "q" && s[t.a] === '"') ? "'?'" : t.t === "n" ? "?" : s.slice(t.a, t.b)); at = t.b; });
    return out + gap(s.slice(at));
  }

  return { LIMITS, detect: PasteDetect.planOf, build, indexSql, mask, walk };
})();
if (typeof module !== "undefined") module.exports = { SqlPlan };
