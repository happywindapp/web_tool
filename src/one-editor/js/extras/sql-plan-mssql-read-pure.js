// SQL Server ShowPlan XML (.sqlplan) → { engine, statements: [{ sql, type, root, missing, params, warnings, … }] } of raw nodes for SqlPlan. Needs MarkupTool; a file that MarkupTool has to repair is refused with its place.
const PlanMssql = (() => {
  const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
  const decode = s => String(s ?? "").replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => h || d ? String.fromCodePoint(Math.min(0x10ffff, h ? parseInt(h, 16) : +d)) : ENT[n] ?? m);
  const attrs = n => Object.fromEntries((n?.attrs || []).map(a => [a.n, decode(a.v)]));
  const local = n => (n.name || "").replace(/^.*:/, "");
  const kids = (n, name) => (n?.children || []).filter(c => c.name && (!name || local(c) === name));
  const kid = (n, name) => kids(n, name)[0];
  const num = v => v === undefined || v === "" || !Number.isFinite(+v) ? null : +v;
  const bare = s => String(s || "").replace(/^\[([\s\S]*)\]$/, "$1").replace(/]]/g, "]");

  // Elements below n with one of these names; does not enter the names in stop.
  function below(n, names, stop = []) {
    const out = [], todo = [...kids(n)].reverse();
    while (todo.length) {
      const x = todo.pop(), name = local(x);
      if (names.includes(name)) out.push(x);
      if (!stop.includes(name)) todo.push(...kids(x).reverse());
    }
    return out;
  }
  const objectName = a => [a.Schema, a.Table, a.Index].map(bare).filter(Boolean).join(".") + (a.Alias && bare(a.Alias) !== bare(a.Table) ? " " + bare(a.Alias) : "");

  // Run-time counters: rows and reads add up over the threads, elapsed time is that of the slowest thread.
  function runtime(rel) {
    const list = kids(kid(rel, "RunTimeInformation"), "RunTimeCountersPerThread").map(attrs);
    if (!list.length) return null;
    const sum = k => list.some(t => t[k] !== undefined) ? list.reduce((s, t) => s + (num(t[k]) || 0), 0) : null, max = k => list.some(t => t[k] !== undefined) ? Math.max(...list.map(t => num(t[k]) || 0)) : null;
    return { rows: sum("ActualRows") ?? 0, read: sum("ActualRowsRead"), execs: sum("ActualExecutions") ?? 0, ms: max("ActualElapsedms"), cpu: sum("ActualCPUms"), logical: sum("ActualLogicalReads"), physical: sum("ActualPhysicalReads"), batch: list.some(t => t.ActualExecutionMode === "Batch"), threads: list.filter(t => num(t.ActualExecutions) > 0 || num(t.ActualRows) > 0).length };
  }

  function warningsOf(el) {
    const out = [], a = attrs(el);
    if (/^(?:1|true)$/.test(a.NoJoinPredicate)) out.push({ kind: "nojoin", text: "NoJoinPredicate" });
    for (const w of kids(el)) {
      const x = attrs(w), name = local(w);
      if (name === "SpillToTempDb" || /SpillDetails$/.test(name) || name === "SpillOccurred") out.push({ kind: "spill", text: name + Object.entries(x).map(([k, v]) => " " + k + "=" + v).join("") });
      else if (name === "PlanAffectingConvert") out.push({ kind: x.ConvertIssue === "Seek Plan" ? "convert" : "convert-card", text: x.Expression || "", issue: x.ConvertIssue || "" });
      else out.push({ kind: "other", text: name + Object.entries(x).map(([k, v]) => " " + k + "=" + v).join("") + below(w, ["ColumnReference"]).map(c => " " + bare(attrs(c).Column)).join("") });
    }
    return out;
  }

  const SHOWN = new Set(["NodeId", "PhysicalOp", "LogicalOp", "EstimateRows", "EstimatedTotalSubtreeCost"]);
  function node(rel) {
    const a = attrs(rel), rt = runtime(rel), body = kids(rel).filter(x => !["OutputList", "Warnings", "RunTimeInformation", "MemoryFractions", "RunTimePartitionSummary", "InternalInfo", "RelOp"].includes(local(x)));
    const own = body.map(attrs), obj = body.flatMap(b => below(b, ["Object"], ["RelOp"]))[0], preds = [];
    for (const b of body) for (const p of below(b, ["Predicate", "SeekPredicates", "SeekPredicate", "HashKeysProbe", "ProbeResidual", "Residual", "PassThru", "OrderBy", "GroupBy"], ["RelOp", "Predicate", "SeekPredicates", "OrderBy", "GroupBy"])) {
      const strings = below(p, ["ScalarOperator"], ["ScalarOperator", "RelOp"]).map(s => attrs(s).ScalarString).filter(Boolean), cols = strings.length ? strings : below(p, ["ColumnReference"], ["RelOp"]).map(c => bare(attrs(c).Column));
      if (cols.length) preds.push([local(p), cols.join(", ")]);
    }
    const lookup = own.some(x => /^(?:1|true)$/.test(x.Lookup)), warns = kids(rel, "Warnings").flatMap(warningsOf);
    const ordered = own.some(x => x.ScanDirection === "BACKWARD") ? " (BACKWARD)" : "";
    const estExecs = 1 + (num(a.EstimateRebinds) || 0) + (num(a.EstimateRewinds) || 0), est = num(a.EstimateRows) || 0;
    const props = [["LogicalOp", a.LogicalOp], ...Object.entries(a).filter(([k]) => !SHOWN.has(k)), ...own.flatMap(Object.entries), ...(rt ? [["ActualExecutions", rt.execs], ["ActualRowsRead", rt.read], ["ActualElapsedms", rt.ms], ["ActualCPUms", rt.cpu], ["ActualLogicalReads", rt.logical], ["ActualPhysicalReads", rt.physical], ["Threads", rt.threads > 1 ? rt.threads : null]] : []), ...preds.map(([k, v]) => [k, v, true]), ...warns.map(w => ["⚠", w.text, true])].filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v, code]) => ({ k, v: String(v), code: !!code }));
    // RelOps right below this one, whatever elements stand in between.
    const children = body.flatMap(b => below(b, ["RelOp"], ["RelOp"])).concat(kids(rel, "RelOp")).map(node);
    return {
      id: a.NodeId || "", op: (lookup ? "Key Lookup" : a.PhysicalOp || "?") + ordered, join: /Join|Loops/.test(a.PhysicalOp || "") ? a.LogicalOp || "" : "", object: obj ? objectName(attrs(obj)) : "", lookup,
      estRows: est * estExecs, estLoops: estExecs, actRows: rt ? rt.rows : null, loops: rt ? rt.execs : null, read: rt?.read ?? null, threads: rt?.threads || 0,
      cost: num(a.EstimatedTotalSubtreeCost), ms: rt ? rt.ms : null, ownMs: !!rt?.batch, spill: warns.filter(w => w.kind === "spill").map(w => w.text), converts: warns.filter(w => w.kind === "convert").map(w => w.text), warns, preds, props, children, at: rel.at,
    };
  }

  function missing(plan) {
    return below(plan, ["MissingIndexGroup"]).flatMap(g => kids(g, "MissingIndex").map(m => {
      const a = attrs(m), cols = u => kids(m, "ColumnGroup").filter(c => attrs(c).Usage === u).flatMap(c => kids(c, "Column").map(x => attrs(x).Name));
      return { impact: num(attrs(g).Impact) || 0, schema: bare(a.Schema), table: bare(a.Table), keys: [...cols("EQUALITY"), ...cols("INEQUALITY")].map(bare), include: cols("INCLUDE").map(bare) };
    }));
  }

  function read(text) {
    const src = String(text ?? "").replace(/^\uFEFF/, ""), { root, fixes } = MarkupTool.build(src, false);
    if (fixes.length) { const f = fixes[0]; throw Object.assign(new Error("broken"), { code: "broken", line: f.line, col: f.col, detail: f.msg.replace(/\s*→[\s\S]*$/, "") }); }
    const top = kids(root)[0];
    if (!top || local(top) !== "ShowPlanXML") throw Object.assign(new Error("notplan"), { code: "notplan", line: 1 });
    let left = 0;
    const statements = below(top, ["StmtSimple", "StmtCursor", "StmtCond", "StmtReceive"]).flatMap(s => {
      const a = attrs(s), plans = below(s, ["QueryPlan"], ["StmtSimple", "StmtCursor", "StmtCond", "StmtReceive"]).filter(p => kid(p, "RelOp"));
      if (!plans.length) left++;
      return plans.map(p => {
        const q = attrs(p), time = attrs(kid(p, "QueryTimeStats")), warns = kids(p, "Warnings").flatMap(warningsOf), mem = attrs(kid(p, "MemoryGrantInfo"));
        return {
          sql: a.StatementText || "", type: a.StatementType || "", at: s.at, root: node(kid(p, "RelOp")), missing: missing(p), warns, converts: warns.filter(w => w.kind === "convert").map(w => w.text),
          params: kids(kid(p, "ParameterList"), "ColumnReference").map(attrs).map(c => ({ name: c.Column || "", type: c.ParameterDataType || "", compiled: c.ParameterCompiledValue, runtime: c.ParameterRuntimeValue })),
          totalMs: num(time.ElapsedTime), cpuMs: num(time.CpuTime), planMs: num(q.CompileTime), dop: num(q.DegreeOfParallelism), grantKb: num(q.MemoryGrant) ?? num(mem.GrantedMemory), usedKb: num(mem.MaxUsedMemory),
          info: [["Version", attrs(top).Build], ["CardinalityEstimationModelVersion", a.CardinalityEstimationModelVersion], ["StatementOptmEarlyAbortReason", a.StatementOptmEarlyAbortReason], ["NonParallelPlanReason", q.NonParallelPlanReason]].filter(x => x[1]),
        };
      });
    });
    if (!statements.length) throw Object.assign(new Error("empty"), { code: "empty", line: 1 });
    return { engine: "mssql", statements, left };
  }
  return { read, bare };
})();
if (typeof module !== "undefined") module.exports = { PlanMssql };
