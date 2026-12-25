// PostgreSQL EXPLAIN (text or JSON, with or without ANALYZE / BUFFERS) → the same statement / raw node shape as PlanMssql. Both forms go through one node(), so they give the same tree.
const PlanPg = (() => {
  const fail = (code, line, detail = "", col = 1) => Object.assign(new Error(code), { code, line, col, detail });
  const NODE = /^([\s|]*)(?:(->)\s+)?(\S.*?)\s+\((?:cost=([\d.]+)\.\.([\d.]+) rows=(\d+(?:\.\d+)?) width=(\d+))?\)?(?:\s*\(?(?:actual (?:time=([\d.]+)\.\.([\d.]+) )?rows=(\d+(?:\.\d+)?) loops=(\d+)|(never executed))\))?\s*$/;
  const num = v => v === undefined || v === null || v === "" || !Number.isFinite(+v) ? null : +v;

  // What the node is called in the text form: JSON spreads it over Strategy, Join Type, Partial Mode, Parallel Aware.
  function title(j) {
    let t = j["Node Type"];
    const type = j["Join Type"], agg = { Hashed: "HashAggregate", Sorted: "GroupAggregate", Mixed: "MixedAggregate", Plain: "Aggregate" };
    if (t === "Aggregate") t = agg[j.Strategy] || t;
    if (t === "SetOp" && j.Strategy === "Hashed") t = "HashSetOp";
    if (t === "SetOp" || t === "HashSetOp") t += j.Command ? " " + j.Command : "";
    if (t === "ModifyTable") t = j.Operation || t;
    if (type && type !== "Inner") t = t === "Nested Loop" ? `Nested Loop ${type} Join` : t.replace(/ Join$/, ` ${type} Join`);
    if (j["Partial Mode"] && j["Partial Mode"] !== "Simple") t = j["Partial Mode"] + " " + t;
    if (j["Async Capable"] === true) t = "Async " + t;
    if (j["Parallel Aware"] === true) t = "Parallel " + t;
    if (j["Scan Direction"] === "Backward") t += " Backward";
    return t;
  }
  const relation = j => (j.Schema ? j.Schema + "." : "") + (j["Relation Name"] || j["Function Name"] || j["CTE Name"] || j["Tuplestore Name"] || "");
  const target = j => { const rel = relation(j), alias = j.Alias && j.Alias !== (j["Relation Name"] || j["Function Name"] || j["CTE Name"]) ? j.Alias : ""; return [j["Index Name"], [rel, alias].filter(Boolean).join(" ")].filter(Boolean).join(" · "); };

  // Text title "Index Scan using i on public.t a" → { op, object }.
  function split(s) {
    let m = /^(.*? Scan(?: Backward)?) using (\S+|"[^"]*") on (.+)$/.exec(s);
    if (m) return { op: m[1], object: unq(m[2]) + " · " + unq(m[3]) };
    m = /^(Bitmap Index Scan) on (.+)$/.exec(s) || /^(.*? Scan|Insert|Update|Delete|Merge) on (.+)$/.exec(s);
    return m ? { op: m[1], object: unq(m[2]) } : { op: s, object: "" };
  }
  const unq = s => s.replace(/"((?:[^"]|"")*)"/g, (_, x) => x.replace(/""/g, '"'));

  const COST = new Set(["Node Type", "Plans", "Startup Cost", "Total Cost", "Plan Rows", "Actual Rows", "Actual Loops", "Actual Startup Time", "Actual Total Time", "Parallel Aware", "Async Capable", "Workers", "Alias", "Relation Name", "Schema", "Index Name", "Join Type", "Strategy", "Partial Mode", "Parent Relationship", "Subplan Name", "CTE Name", "Function Name", "Scan Direction", "Operation"]);
  const PRED = /(?:Cond|Filter|Key|Output|Recheck|Group|Presorted|Conflict|Function Call|Remote SQL|Order By|Sort Key|Hash Key)/;
  const show = v => Array.isArray(v) ? v.map(show).join(", ") : v && typeof v === "object" ? Object.entries(v).map(([k, x]) => k + "=" + show(x)).join(" ") : String(v);

  // raw: { op, object, cost, width, estRows, rows, ms, loops, p: [[key, value]], role, name, kids }.
  function node(r) {
    const get = k => r.p.find(x => x[0] === k)?.[1], n = k => num(get(k)), ran = r.loops !== null;
    const removed = ["Rows Removed by Filter", "Rows Removed by Index Recheck", "Rows Removed by Join Filter"].reduce((s, k) => s + (n(k) || 0), 0), spill = [];
    for (const s of [get("Sort Method"), ...r.workers.map(w => w["Sort Method"])]) if (/Disk: *\d/.test(s || "")) spill.push("Sort " + s);
    if (get("Sort Space Type") === "Disk") spill.push(`Sort ${get("Sort Method")} Disk: ${get("Sort Space Used")}kB`);
    for (const w of r.workers) if (w["Sort Space Type"] === "Disk") spill.push(`Sort ${w["Sort Method"]} Disk: ${w["Sort Space Used"]}kB`);
    if (n("Hash Batches") > 1) spill.push("Hash Batches: " + n("Hash Batches"));
    if (n("Disk Usage") > 0) spill.push("HashAgg Disk Usage: " + n("Disk Usage") + "kB");
    const filter = String(get("Filter") || ""), cast = /Seq Scan/.test(r.op) ? [...filter.matchAll(/\(\(?"?[\w.]+"?\)?::(?!text\b|character varying\b|bpchar\b)([a-z][\w ]*(?:\([\d,]+\))?)\)? *(?:=|<|>|~~)/g)].map(m => m[0].replace(/ *(?:=|<|>|~~)$/, "").replace(/^\((?=\([^)]*\)::)/, "")) : [];
    return {
      id: "", op: r.op, join: "", object: r.object, lookup: false, role: r.role, name: r.name,
      estRows: r.estRows, estLoops: 1, actRows: ran ? r.rows * r.loops : null, loops: r.loops, read: ran && removed ? (r.rows + removed) * r.loops : null, perLoop: r.rows, threads: 0,
      cost: r.cost, msEach: r.ms, ms: null, ownMs: false, spill: [...new Set(spill)], converts: [], casts: cast, warns: [], preds: r.p.filter(([k]) => PRED.test(k)).map(([k, v]) => [k, show(v)]),
      props: [...(r.loops !== null ? [["Loops", r.loops], ["Rows per loop", r.rows], ["Time per loop", r.ms === null ? null : r.ms + " ms"]] : []), ["Width", r.width], ...r.p.map(([k, v]) => [k, show(v), PRED.test(k)]), ...r.workers.map((w, i) => ["Worker " + (w["Worker Number"] ?? i), show(w)])].filter(x => x[1] !== null && x[1] !== undefined && x[1] !== "").map(([k, v, code]) => ({ k, v: String(v), code: !!code })),
      children: r.kids.map(node), at: r.at ?? 0,
    };
  }

  // Time below a Gather is per process: loops counts the workers too, so it is divided by how many processes ran the part.
  function times(n, share = 1) {
    n.ms = n.loops === null || n.msEach === null ? null : n.msEach * n.loops / share;
    n.workers = share > 1 ? share : 0;
    const gather = /^Gather/.test(n.op) && n.loops;
    for (const c of n.children) times(c, gather && !c.role ? Math.max(1, (c.loops || n.loops) / n.loops) : share);
    return n;
  }
  // A cut plan parses, but a join or a sort without its input gives it away.
  const NEEDS = [[/^(?:BitmapAnd|BitmapOr)\b|^(?:Parallel )?(?:Nested Loop|Hash .*Join|Merge .*Join|Hash Join|Merge Join)/, 2], [/^(?:Sort|Incremental Sort|Hash|Gather|Limit|Unique|WindowAgg|Materialize|Memoize|LockRows|Bitmap Heap Scan|Parallel Hash|Parallel Bitmap Heap Scan|(?:Partial |Finalize |Parallel )*(?:Hash|Group|Mixed)?Aggregate|Subquery Scan|Insert|Update|Delete|Merge|Group|(?:Hash)?SetOp|ProjectSet|(?:Parallel |Async )*Append)\b/, 1]];
  function complete(n, lineOf) {
    const want = NEEDS.find(([re]) => re.test(n.op))?.[1] || 0, have = n.children.filter(c => !c.role).length;
    if (have < want && !(/Append/.test(n.op) && n.props.some(p => p.k === "Subplans Removed"))) throw fail("cut", lineOf(n), n.op);
    n.children.forEach(c => complete(c, lineOf));
  }

  function fromJson(j, path = "Plan") {
    if (!j || typeof j !== "object" || typeof j["Node Type"] !== "string") throw fail("badnode", 1, path);
    const never = j["Actual Loops"] === 0, rel = j["Parent Relationship"], loops = num(j["Actual Loops"]);
    return {
      op: title(j), object: target(j), cost: num(j["Total Cost"]), width: num(j["Plan Width"]), estRows: num(j["Plan Rows"]) ?? 0, rows: num(j["Actual Rows"]) ?? 0, ms: never ? 0 : num(j["Actual Total Time"]), loops,
      p: Object.entries(j).filter(([k, v]) => !COST.has(k) && k !== "Plan Width" && !(v === 0 && / Blocks$|Rows Removed|I\/O/.test(k)) && v !== false), workers: Array.isArray(j.Workers) ? j.Workers : [],
      role: /^(?:InitPlan|SubPlan)$/.test(rel) ? rel : "", name: j["Subplan Name"] || "", kids: (j.Plans || []).map((c, i) => fromJson(c, path + ".Plans[" + i + "]")),
    };
  }
  // psql wraps JSON cells with "+", heads the column QUERY PLAN and counts rows; pgAdmin quotes every line.
  function strip(text) {
    const lines = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/), quoted = lines.filter(l => l.trim()).every(l => /^\s*"(?:[^"]|"")*"\s*$/.test(l) || /^\s*QUERY PLAN\s*$|^\s*"QUERY PLAN"\s*$/.test(l));
    return lines.map(l => {
      if (quoted) l = l.trim().replace(/^"([\s\S]*)"$/, "$1").replace(/""/g, '"');
      if (/^\s*\|.*\|\s*$/.test(l)) l = l.replace(/^\s*\|/, "").replace(/\|\s*$/, "");
      return /^\s*(?:"?QUERY PLAN"?|[-+]{3,}|\(\d+ rows?\))\s*$/.test(l) ? "" : l.replace(/\s*\+\s*$/, "").trimEnd();
    });
  }

  const finish = (n, x, lineOf) => { complete(n, lineOf); return { sql: x.sql || "", type: "", at: x.at || 0, root: times(n), missing: [], params: [], warns: [], converts: [], totalMs: x.exec, cpuMs: null, planMs: x.plan, dop: null, grantKb: null, usedKb: null, info: x.info, cut: x.cut, noEnd: !!x.noEnd }; };

  function readJson(lines) {
    const text = lines.join("\n");
    let v;
    try { v = JSON.parse(text); } catch (e) {
      let f = null;
      try { f = JsonTool.parse(text).fixes[0]; } catch (x) { f = { line: x.line, col: x.col, msg: x.message }; }
      throw fail("broken", f?.line || lines.length, (f?.msg || e.message).replace(/\s*→[\s\S]*$/, ""), f?.col || 1);
    }
    const all = [v].flat().flatMap(x => x?.["QUERY PLAN"] ?? [x]), list = all.filter(x => x && typeof x === "object" && x.Plan);
    if (!list.length) throw fail("empty", 1);
    const left = all.length - list.length;
    return { left, statements: list.map(x => finish(node(fromJson(x.Plan)), {
      sql: typeof x["Query Text"] === "string" ? x["Query Text"] : "", exec: num(x["Execution Time"]), plan: num(x["Planning Time"]),
      info: [...Object.entries(x.Settings || {}).map(([k, y]) => [k, String(y)]), ...(x.Triggers || []).map(t => ["Trigger " + t["Trigger Name"], `${t.Time ?? "?"} ms × ${t.Calls ?? "?"}`]), ...(x.JIT?.Timing ? [["JIT", show(x.JIT.Timing) + " ms"]] : [])],
    }, () => 1)) };
  }

  function attribute(n, line) {
    const m = /^\s*([A-Z][\w /-]*?(?: \d+)?): ?(.*)$/.exec(line);
    if (!m) { if (n.p.length && line.trim()) n.p.at(-1)[1] += " " + line.trim(); return; }
    const [, k, v] = m, w = /^Worker (\d+)$/.exec(k);
    if (w) { const at = n.workers.find(x => x["Worker Number"] === +w[1]) || (n.workers.push({ "Worker Number": +w[1] }), n.workers.at(-1)), s = /Sort Method: (.*)/.exec(v); if (s) at["Sort Method"] = s[1]; else at.Info = (at.Info ? at.Info + "; " : "") + v; return; }
    if (k === "Buckets") { n.p.push(["Buckets", v]); const b = /Batches: (\d+)/.exec(v); if (b) n.p.push(["Hash Batches", +b[1]]); return; }
    if (k === "Batches" || k === "Planned Partitions") { n.p.push([k, v]); const d = /Disk Usage: (\d+)kB/.exec(v); if (d) n.p.push(["Disk Usage", +d[1]]); return; }
    n.p.push([k, /^Rows Removed|^Heap Fetches$|^Workers (?:Planned|Launched)$/.test(k) ? +v : v]);
  }

  // Brackets and quotes of the last line, which a cut copy leaves open.
  const open = v => { const s = String(v).replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"/g, ""); return /['"]/.test(s) || (s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length; };
  function readText(lines, ended) {
    const out = [];
    let cur = null, stack = [], role = "", name = "", sql = [], inSql = false, foot = false;
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      const m = NODE.exec(line), has = m && (m[4] !== undefined || m[8] !== undefined || m[10] !== undefined || m[12]);
      if (has) {
        const col = m[1].length, root = !m[2];
        if (root && cur && col > cur.col) throw fail("broken", i + 1, line.trim().slice(0, 80));
        if (!root && !cur) throw fail("noroot", i + 1);
        const never = !!m[12], n = { ...split(m[3]), cost: num(m[5]), width: num(m[7]), estRows: num(m[6]) ?? 0, rows: num(m[10]) ?? 0, ms: never ? 0 : num(m[9]), loops: never ? 0 : num(m[11]), p: [], workers: [], role, name, kids: [], at: i + 1, col };
        role = name = "";
        if (root) { cur = { root: n, col, plan: null, exec: null, info: [], line: i + 1, sql: sql.join("\n").trim() }; sql = []; inSql = foot = false; out.push(cur); stack = [n]; return; }
        while (stack.length > 1 && stack.at(-1).col >= col) stack.pop();
        stack.at(-1).kids.push(n);
        stack.push(n);
        return;
      }
      if (/^\s*->/.test(line)) throw fail("broken", i + 1, line.trim().slice(0, 80));
      if (!cur || inSql) { const q = /Query Text:\s*(.*)$/.exec(line); if (q) { inSql = true; sql = [q[1]]; } else if (inSql) sql.push(line); return; }
      const col = /^\s*/.exec(line)[0].length, label = /^\s*(CTE \S.*|InitPlan \d+.*|SubPlan \d+.*|InitPlan .*|SubPlan .*)$/.exec(line);
      if (label && !/: /.test(line)) { while (stack.length > 1 && stack.at(-1).col >= col) stack.pop(); role = /^SubPlan/.test(label[1]) ? "SubPlan" : "InitPlan"; name = label[1]; return; }
      const time = /^\s*(Planning|Execution) [Tt]ime: ([\d.]+) ms/.exec(line) || /^\s*(Total) runtime: ([\d.]+) ms/.exec(line);
      if (time) { cur[time[1] === "Planning" ? "plan" : "exec"] = +time[2]; foot = true; return; }
      if (/Query Text:/.test(line)) { inSql = true; sql = [line.replace(/^.*Query Text:\s*/, "")]; return; }
      if (foot || col <= cur.col) { foot = true; const kv = /^\s*(Trigger [^:]+|[A-Z][\w ]*): ?(.*)$/.exec(line); if (kv && kv[2]) cur.info.push([kv[1], kv[2]]); else if (/\S/.test(line) && !kv) throw fail("broken", i + 1, line.trim().slice(0, 80)); return; }
      attribute(stack.at(-1), line);
    });
    if (!out.length) throw fail("empty", 1);
    const last = stack.at(-1);
    if (role || (!foot && last.p.length && open(last.p.at(-1)[1]))) throw fail("cut", lines.length, role ? name : last.op);
    return { left: 0, statements: out.map((x, i) => finish(node(x.root), { ...x, at: 0, cut: x.root.loops !== null && x.exec === null, noEnd: x.root.loops === null && !ended && i === out.length - 1 }, n => n.at)) };
  }

  function read(text) {
    const lines = strip(text), first = lines.find(l => l.trim()) || "";
    return { engine: "pg", ...(/^\s*[[{]/.test(first) ? readJson(lines) : readText(lines, /\(\d+ rows?\)\s*$/.test(text))) };
  }
  return { read };
})();
if (typeof module !== "undefined") module.exports = { PlanPg };
