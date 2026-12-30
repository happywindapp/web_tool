// Parses Structurizr DSL dynamic views (numbered interaction steps) and builds Graphviz DOT.
const StructurizrDynamic = (() => {
  const isUnder = (el, top) => { for (; el; el = el.parent) if (el === top) return true; return false; };

  function parseStepLine(s, words, view, seqRef, ctx) {
    let w = words, explicitOrder = null;
    if (w[0] && !s.toks[0].q && /^\d+(?:\.\d+)*:$/.test(w[0])) {
      explicitOrder = w[0].slice(0, -1);
      w = w.slice(1);
    }
    const arrow = w.indexOf("->"), byRel = arrow < 0;
    if (byRel ? !w[0] : arrow < 1 || !w[arrow + 1]) {
      ctx.warnOnce("Bỏ qua “{kw}”", { kw: words[0] }, s.line);
      return ctx.skip(s);
    }
    const order = explicitOrder ?? String(++seqRef.n);
    if (explicitOrder && /^\d+$/.test(explicitOrder)) seqRef.n = Math.max(seqRef.n, Number(explicitOrder));
    view.steps.push({
      line: s.line, order, ...(byRel ? { relRef: w[0] } : { fromRef: w[arrow - 1], toRef: w[arrow + 1] }),
      description: w[byRel ? 1 : arrow + 2] ?? "", technology: byRel ? "" : w[arrow + 3] ?? "",
      from: null, to: null, rel: null,
    });
    if (ctx.opens(s)) {
      ctx.warnOnce("Khối song song { } trong dynamic view — đánh số tiếp theo thứ tự", {}, s.line);
      ctx.block(x => parseEntry(x, view, seqRef, ctx), s.line);
    }
  }

  // "r1", "r1 \"text\"" or "3: r1": a step written with the identifier of the relationship.
  const isRelStep = (s, w, ctx) => {
    const at = /^\d+(?:\.\d+)*:$/.test(w[0]) ? 1 : 0;
    return !ctx.opens(s) && !s.toks[at]?.q && /^\w[\w.-]*$/.test(w[at] || "") && w.length <= at + 2 && !/^(?:default|properties|animation)$/i.test(w[at]);
  };

  function parseEntry(s, view, seqRef, ctx) {
    // Handle standalone or single-line parallel block `{ ... }` inside a dynamic view.
    if (!s.toks[0].q && s.toks[0].v === "{") {
      ctx.warnOnce("Khối song song { } trong dynamic view — đánh số tiếp theo thứ tự", {}, s.line);
      if (s.toks.length === 1) { ctx.block(x => parseEntry(x, view, seqRef, ctx), s.line); return; }
      parseEntry({ line: s.line, toks: s.toks.slice(1) }, view, seqRef, ctx);
      if (ctx.peekIsEnd?.()) ctx.block(() => {}, s.line);
      return;
    }
    const w = ctx.words(s), k = (w[0] || "").toLowerCase();
    if (k === "autolayout") view.direction = (w[1] || "tb").toLowerCase();
    else if (k === "title") view.title = w[1] ?? "";
    else if (k === "description") view.description = w[1] ?? "";
    else if (w.includes("->") || isRelStep(s, w, ctx)) parseStepLine(s, w, view, seqRef, ctx);
    else { ctx.warnOnce("Bỏ qua “{kw}”", { kw: w[0] }, s.line); ctx.skip(s); }
  }

  function parseView(s, ctx) {
    const w = ctx.words(s);
    if (!w[1]) {
      ctx.errors.push({ line: s.line, msg: "View dynamic cần phạm vi (*, softwareSystem hoặc container)", args: {} });
      return ctx.skip(s);
    }
    const isStar = w[1] === "*";
    const view = {
      kind: "dynamic", line: s.line, isStar, scopeRef: isStar ? null : w[1],
      key: w[2] ?? "", description: w[3] ?? "", title: "", steps: [], direction: "tb",
    };
    ctx.ws.views.push(view);
    const seqRef = { n: 0 };
    if (ctx.opens(s)) ctx.block(x => parseEntry(x, view, seqRef, ctx), s.line);
  }

  function findRelationship(ws, a, b) {
    const exact = ws.relationships.find(r => r.from === a && r.to === b);
    if (exact) return exact;
    if (a === b || isUnder(a, b) || isUnder(b, a)) return null;
    return ws.relationships.find(r => isUnder(r.from, a) && isUnder(r.to, b)) || null;
  }

  function finalize(ws, ctx) {
    for (const v of ws.views) {
      if (v.kind !== "dynamic") continue;
      if (!v.isStar && v.scopeRef) {
        v.scope = ctx.findElement(v.scopeRef, null);
        if (!v.scope) { ctx.errors.push({ line: v.line, msg: "Không tìm thấy phần tử “{id}”", args: { id: v.scopeRef } }); continue; }
      }
      for (const st of v.steps) {
        if (st.relRef) {
          const own = ws.relationships.find(r => r.id === st.relRef);
          if (!own) { ctx.errors.push({ line: st.line, msg: "Không tìm thấy phần tử “{id}”", args: { id: st.relRef } }); continue; }
          Object.assign(st, { from: own.from, to: own.to, rel: own, description: st.description || own.description, technology: own.technology });
          continue;
        }
        const a = ctx.findElement(st.fromRef, v.scope || null);
        const b = ctx.findElement(st.toRef, v.scope || null);
        if (!a || !b) {
          ctx.errors.push({ line: st.line, msg: "Không tìm thấy phần tử “{id}”", args: { id: a ? st.toRef : st.fromRef } });
          continue;
        }
        const direct = findRelationship(ws, a, b), rel = direct || findRelationship(ws, b, a);
        if (!rel) {
          ctx.errors.push({ line: st.line, msg: "Không có quan hệ từ “{from}” tới “{to}” trong model", args: { from: st.fromRef, to: st.toRef } });
          continue;
        }
        st.from = a; st.to = b; st.rel = rel;
        if (!st.description && direct) st.description = rel.description;
        if (!st.technology) st.technology = rel.technology;
      }
    }
  }

  function dot(ws, view, h) {
    const shown = new Set();
    const valid = view.steps.filter(s => s.from && s.to);
    for (const s of valid) { shown.add(s.from); shown.add(s.to); }
    const body = [...shown].map(e => "  " + h.nodeLine(e, ws, null));
    for (const s of valid) {
      const st = h.styleOf(s.rel?.tags || ["Relationship"], ws.styles.relationship);
      const c = h.color(st.color, "#707070");
      const head = s.description ? `${s.order}: ${s.description}` : `${s.order}`;
      const label = [...h.wrap(head, 30), ...(s.technology ? [`[${s.technology}]`] : [])].map(h.esc).join("<BR/>");
      const dashed = String(st.dashed ?? "true").toLowerCase() !== "false";
      body.push(`  ${s.from.uid} -> ${s.to.uid} [color="${c}", fontcolor="${c}", style=${dashed ? "dashed" : "solid"}, szrel="${view.steps.indexOf(s)}", label=<${label}>];`);
    }
    if (h.legend === "show") body.push(h.legendBlock());
    const dir = h.rankdir === "TB" || h.rankdir === "LR" ? h.rankdir : (h.RANK[view.direction] || "TB");
    return {
      warnings: [], count: shown.size,
      text: `digraph view {\n  graph [rankdir=${dir}, nodesep=0.7, ranksep=1, fontname="Arial", fontsize=12, labelloc=b, labeljust=l, label=<${h.esc(view.label)}>];\n  node [fontname="Arial"];\n  edge [fontname="Arial", fontsize=9, arrowsize=0.8];\n${body.join("\n")}\n}\n`,
    };
  }

  return { parseView, finalize, dot };
})();
if (typeof module !== "undefined") module.exports = { StructurizrDynamic };
