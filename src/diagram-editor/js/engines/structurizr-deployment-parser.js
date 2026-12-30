// Parses Structurizr DSL deployment blocks/views and builds Graphviz DOT with nested deploymentNode clusters.
const StructurizrDeployment = (() => {
  const BASE_TAG = {
    deploymentNode: "Deployment Node",
    infrastructureNode: "Infrastructure Node",
    softwareSystemInstance: "Software System Instance",
    containerInstance: "Container Instance",
  };
  const SKIPPED = /^(?:properties|perspectives|url|healthcheck|docs|adrs)$/;

  function listEnvs(ws) { return ws.deployments || (ws.deployments = []); }

  function addDepEl(ws, env, kind, id, name, parent, line, ctx) {
    const el = {
      uid: ctx.nextUid(), kind, id, name, description: "", technology: "", instances: "",
      tags: ["Element", BASE_TAG[kind]], parent: parent || null, env, line, instanceOfRef: null, instanceOf: null,
    };
    const scoped = parent?.path ? `${parent.path}.${id}` : id;
    if (id) {
      el.path = scoped;
      if (!env.byId.has(id)) env.byId.set(id, el);
      env.byId.set(scoped, el);
    }
    env.elements.push(el);
    ws.deploymentElements ??= [];
    ws.deploymentElements.push(el);
    return el;
  }

  function findInEnv(env, ref, scope) {
    if (!env) return null;
    if (ref === "this") return scope;
    for (let p = scope; p; p = p.parent) {
      const hit = p.path && env.byId.get(`${p.path}.${ref}`);
      if (hit) return hit;
    }
    return env.byId.get(ref) || null;
  }

  function addDepRel(s, w, arrow, env, parent, ctx) {
    const rel = {
      line: s.line, from: arrow ? w[arrow - 1] : "this", to: w[arrow + 1],
      description: w[arrow + 2] ?? "", technology: w[arrow + 3] ?? "",
      tags: ["Relationship", ...ctx.tagList(w[arrow + 4])], scope: parent, env,
    };
    (ctx.pendingDepRels ??= []).push(rel);
    if (ctx.opens(s)) ctx.block(x => {
      const y = ctx.words(x), k = (y[0] || "").toLowerCase();
      if (k === "tags" || k === "tag") y.slice(1).forEach(t => rel.tags.push(...ctx.tagList(t)));
      else if (k === "description") rel.description = y[1] ?? "";
      else if (k === "technology") rel.technology = y[1] ?? "";
      else ctx.skip(x);
    }, s.line);
  }

  function parseBody(s, el, env, ctx) {
    const w = ctx.words(s), kw = (w[0] || "").toLowerCase();
    if (kw === "description") el.description = w[1] ?? "";
    else if (kw === "technology") el.technology = w[1] ?? "";
    else if (kw === "instances" && el.kind === "deploymentNode") el.instances = w[1] ?? "";
    else if (kw === "tags" || kw === "tag") w.slice(1).forEach(t => el.tags.push(...ctx.tagList(t)));
    else if (kw === "deploymentgroup") ctx.warnOnce("Bỏ qua “{kw}”", { kw: w[0] }, s.line), ctx.skip(s);
    else if (kw.startsWith("!") || SKIPPED.test(kw)) ctx.skip(s);
    else parseStatement(s, env, el, ctx);
  }

  function parseStatement(s, env, parent, ctx) {
    let w = ctx.words(s), id = null;
    if (w[1] === "=" && !s.toks[0].q) { id = w[0]; w = w.slice(2); }
    const kw = (w[0] || "").toLowerCase(), arrow = w.indexOf("->");
    if (w.includes("-/>")) { ctx.warnOnce("Bỏ qua cú pháp -/> (xoá quan hệ)", {}, s.line); return ctx.skip(s); }
    if (arrow >= 0) return addDepRel(s, w, arrow, env, parent, ctx);
    if (kw === "group") return ctx.opens(s) ? ctx.block(x => parseStatement(x, env, parent, ctx), s.line) : undefined;
    if (kw === "deploymentgroup") { ctx.warnOnce("Bỏ qua “{kw}”", { kw: w[0] }, s.line); return ctx.skip(s); }
    if (kw === "deploymentnode") {
      if (parent && parent.kind !== "deploymentNode") ctx.errors.push({ line: s.line, msg: "“{kw}” không được đặt ở đây", args: { kw: w[0] } });
      if (!w[1]) { ctx.errors.push({ line: s.line, msg: "“{kw}” thiếu tên", args: { kw: w[0] } }); return ctx.skip(s); }
      const el = addDepEl(ctx.ws, env, "deploymentNode", id, w[1], parent, s.line, ctx);
      el.description = w[2] ?? "";
      el.technology = w[3] ?? "";
      el.tags.push(...ctx.tagList(w[4]));
      if (w[5] !== undefined) el.instances = w[5];
      if (ctx.opens(s)) ctx.block(x => parseBody(x, el, env, ctx), s.line);
      return;
    }
    if (kw === "infrastructurenode") {
      if (!parent || parent.kind !== "deploymentNode") ctx.errors.push({ line: s.line, msg: "“{kw}” không được đặt ở đây", args: { kw: w[0] } });
      if (!w[1]) { ctx.errors.push({ line: s.line, msg: "“{kw}” thiếu tên", args: { kw: w[0] } }); return ctx.skip(s); }
      const el = addDepEl(ctx.ws, env, "infrastructureNode", id, w[1], parent, s.line, ctx);
      el.description = w[2] ?? "";
      el.technology = w[3] ?? "";
      el.tags.push(...ctx.tagList(w[4]));
      if (ctx.opens(s)) ctx.block(x => parseBody(x, el, env, ctx), s.line);
      return;
    }
    if (kw === "softwaresysteminstance" || kw === "containerinstance") {
      const kind = kw === "softwaresysteminstance" ? "softwareSystemInstance" : "containerInstance";
      if (!parent || parent.kind !== "deploymentNode") ctx.errors.push({ line: s.line, msg: "“{kw}” không được đặt ở đây", args: { kw: w[0] } });
      if (!w[1]) { ctx.errors.push({ line: s.line, msg: "“{kw}” thiếu tên", args: { kw: w[0] } }); return ctx.skip(s); }
      const el = addDepEl(ctx.ws, env, kind, id, w[1], parent, s.line, ctx);
      el.instanceOfRef = w[1];
      if (w[2]) ctx.warnOnce("Bỏ qua “{kw}”", { kw: "deploymentGroup" }, s.line);
      if (w[3]) el.tags.push(...ctx.tagList(w[3]));
      if (ctx.opens(s)) ctx.block(x => parseBody(x, el, env, ctx), s.line);
      return;
    }
    ctx.warnOnce("Bỏ qua “{kw}”", { kw: w[0] }, s.line);
    ctx.skip(s);
  }

  function parseModel(s, id, w, ctx) {
    const kw = (w[0] || "").toLowerCase();
    if (kw === "deploymentenvironment") {
      if (!w[1]) { ctx.errors.push({ line: s.line, msg: "“{kw}” thiếu tên", args: { kw: w[0] } }); return ctx.skip(s); }
      const env = { id: id || null, name: w[1], line: s.line, elements: [], byId: new Map() };
      listEnvs(ctx.ws).push(env);
      if (ctx.opens(s)) ctx.block(x => parseStatement(x, env, null, ctx), s.line);
      return;
    }
    if (kw === "deploymentgroup") { ctx.warnOnce("Bỏ qua “{kw}”", { kw: w[0] }, s.line); return ctx.skip(s); }
    ctx.warnOnce("Bỏ qua “{kw}”", { kw: w[0] }, s.line);
    ctx.skip(s);
  }

  function parseView(s, ctx) {
    const w = ctx.words(s);
    if (!w[1] || !w[2]) {
      ctx.errors.push({ line: s.line, msg: "View deployment cần phạm vi (* hoặc softwareSystem) và tên môi trường", args: {} });
      return ctx.skip(s);
    }
    const isStar = w[1] === "*";
    const view = {
      kind: "deployment", line: s.line, isStar, scopeRef: isStar ? null : w[1], envRef: w[2],
      key: w[3] ?? "", description: w[4] ?? "", title: "", include: [], exclude: [], direction: "tb",
    };
    ctx.ws.views.push(view);
    if (ctx.opens(s)) ctx.block(x => {
      const y = ctx.words(x), k = (y[0] || "").toLowerCase();
      if (k === "include") view.include.push(...y.slice(1).map(v => ({ v, line: x.line })));
      else if (k === "exclude") view.exclude.push(...y.slice(1).map(v => ({ v, line: x.line })));
      else if (k === "autolayout") view.direction = (y[1] || "tb").toLowerCase();
      else if (k === "title") view.title = y[1] ?? "";
      else if (k === "description") view.description = y[1] ?? "";
      else ctx.skip(x);
    }, s.line);
  }

  function finalize(ws, ctx) {
    const envs = listEnvs(ws);
    ws.deploymentRelationships = [];
    for (const env of envs) {
      for (const el of env.elements) {
        if (!el.instanceOfRef) continue;
        const target = ctx.findElement(el.instanceOfRef, null);
        const want = el.kind === "softwareSystemInstance" ? "softwareSystem" : "container";
        if (!target) { ctx.errors.push({ line: el.line, msg: "Không tìm thấy phần tử “{id}”", args: { id: el.instanceOfRef } }); continue; }
        if (target.kind !== want) { ctx.errors.push({ line: el.line, msg: "“{id}” không phải là {kind}", args: { id: el.instanceOfRef, kind: want } }); continue; }
        el.instanceOf = target;
        el.name = target.name;
        if (!el.description) el.description = target.description;
        if (!el.technology) el.technology = target.technology;
      }
    }
    for (const r of ctx.pendingDepRels || []) {
      const a = findInEnv(r.env, r.from, r.scope), b = findInEnv(r.env, r.to, r.scope);
      if (!a || !b) { ctx.errors.push({ line: r.line, msg: "Không tìm thấy phần tử “{id}”", args: { id: a ? r.to : r.from } }); continue; }
      ws.deploymentRelationships.push({ from: a, to: b, description: r.description, technology: r.technology, tags: r.tags, env: r.env, inferred: false });
    }
    // Infer relationships between instances inside the same environment from static model relationships.
    for (const env of envs) {
      const explicit = new Set(ws.deploymentRelationships.filter(r => r.env === env).map(r => `${r.from.uid}>${r.to.uid}`));
      const instances = env.elements.filter(e => e.instanceOf);
      const byTarget = new Map();
      for (const inst of instances) {
        if (!byTarget.has(inst.instanceOf)) byTarget.set(inst.instanceOf, []);
        byTarget.get(inst.instanceOf).push(inst);
      }
      for (const r of ws.relationships) {
        const srcs = byTarget.get(r.from), dsts = byTarget.get(r.to);
        if (!srcs || !dsts) continue;
        for (const a of srcs) for (const b of dsts) {
          if (a === b) continue;
          const k = `${a.uid}>${b.uid}`;
          if (explicit.has(k)) continue;
          explicit.add(k);
          ws.deploymentRelationships.push({ from: a, to: b, description: r.description, technology: r.technology, tags: r.tags, env, inferred: true });
        }
      }
    }
    for (const v of ws.views) {
      if (v.kind !== "deployment") continue;
      v.env = envs.find(e => e.name === v.envRef || (e.id && e.id === v.envRef)) || null;
      if (!v.env) ctx.errors.push({ line: v.line, msg: "Không tìm thấy môi trường triển khai “{id}”", args: { id: v.envRef } });
      if (!v.isStar && v.scopeRef) {
        v.scope = ctx.findElement(v.scopeRef, null);
        if (!v.scope) ctx.errors.push({ line: v.line, msg: "Không tìm thấy phần tử “{id}”", args: { id: v.scopeRef } });
      }
    }
  }

  const tagsOf = el => el.instanceOf ? [...el.instanceOf.tags, ...el.tags] : el.tags;
  const isInstanceOfScope = (el, scope) => {
    if (!el.instanceOf) return false;
    for (let p = el.instanceOf; p; p = p.parent) if (p === scope) return true;
    return false;
  };
  const addAncestors = (set, el) => { for (let p = el.parent; p; p = p.parent) set.add(p); };

  function resolve(ws, view, warnings) {
    const env = view.env, set = new Set();
    const envRels = (ws.deploymentRelationships || []).filter(r => r.env === env);
    const matchExpr = ({ v, line }) => {
      const tag = /^element\.tag(?:!=|==)(.+)$/.exec(v);
      if (tag) return env.elements.filter(e => tagsOf(e).includes(tag[1]) === v.includes("=="));
      const direct = findInEnv(env, v, null);
      if (direct) return [direct];
      const staticEl = ws.find(v);
      if (staticEl) {
        const hits = env.elements.filter(e => e.instanceOf === staticEl);
        if (hits.length) return hits;
      }
      warnings.push({ line, msg: "Bỏ qua biểu thức “{kw}”", args: { kw: v } });
      return [];
    };
    const inc = view.include.length ? view.include : [{ v: "*" }];
    for (const item of inc) {
      if (item.v === "*") {
        if (view.isStar) env.elements.forEach(e => set.add(e));
        else {
          for (const e of env.elements) if (isInstanceOfScope(e, view.scope)) set.add(e);
          const seed = new Set(set), near = e => { if (e.kind !== "containerInstance") set.add(e); };
          for (const r of envRels) {
            if (seed.has(r.from)) near(r.to);
            if (seed.has(r.to)) near(r.from);
          }
          for (const e of env.elements) if (e.kind === "infrastructureNode") set.add(e);
          for (const e of [...set]) addAncestors(set, e);
        }
      } else {
        for (const e of matchExpr(item)) { set.add(e); addAncestors(set, e); }
      }
    }
    for (const item of view.exclude) {
      for (const e of matchExpr(item)) {
        set.delete(e);
        for (const c of env.elements) for (let p = c.parent; p; p = p.parent) if (p === e) set.delete(c);
      }
    }
    return { set, envRels };
  }

  function dot(ws, view, h) {
    const warnings = [], { set: shown, envRels } = resolve(ws, view, warnings);
    const childrenOf = p => [...shown].filter(e => e.parent === p);
    const isCluster = el => el.kind === "deploymentNode" && childrenOf(el).length > 0;
    const proxyMap = new Map();

    function firstLeaf(el) {
      if (proxyMap.has(el.uid)) return proxyMap.get(el.uid);
      if (!isCluster(el)) { proxyMap.set(el.uid, el.uid); return el.uid; }
      for (const c of childrenOf(el)) {
        const hit = firstLeaf(c);
        if (hit) { proxyMap.set(el.uid, hit); return hit; }
      }
      return null;
    }

    function renderLeaf(el, indent) {
      if (el.kind === "softwareSystemInstance" || el.kind === "containerInstance") {
        const st = h.styleOf(tagsOf(el), ws.styles.element);
        const [bg, fg] = h.DEFAULTS[el.instanceOf.kind];
        const fill = h.color(st.background, bg), ink = h.color(st.color, fg);
        const kind = `[${h.KIND_LABEL[el.instanceOf.kind]}${el.technology ? `: ${h.esc(el.technology)}` : ""}]`;
        const font = t => `<FONT COLOR="${ink}" POINT-SIZE="${t}">`;
        const rows = [
          `<TR><TD>${font(13)}<B>${h.esc(el.name)}</B></FONT></TD></TR>`,
          `<TR><TD>${font(9)}${kind}</FONT></TD></TR>`,
          ...h.wrap(el.description).map(l => `<TR><TD>${font(10)}${h.esc(l)}</FONT></TD></TR>`),
        ];
        const shape = ({ cylinder: "cylinder", hexagon: "hexagon", ellipse: "ellipse", circle: "ellipse", folder: "folder", component: "component" })[(st.shape || "").toLowerCase()] || "box";
        return `${indent}${el.uid} [id="sz_${el.uid}", shape=${shape}, style="${shape === "box" ? "rounded,filled" : "filled"}", fillcolor="${fill}", color="${fill}", margin="0.18,0.12", label=<<TABLE BORDER="0" CELLBORDER="0" CELLSPACING="0" CELLPADDING="1">${rows.join("")}</TABLE>>];`;
      }
      const st = h.styleOf(el.tags, ws.styles.element);
      const isInfra = el.kind === "infrastructureNode";
      const fill = h.color(st.background, isInfra ? "#f1f5f9" : "#ffffff");
      const border = h.color(st.stroke, isInfra ? "#64748b" : "#94a3b8");
      const ink = h.color(st.color, "#0f172a");
      const badge = !isInfra && el.instances ? ` ×${el.instances}` : "";
      const kind = `[${isInfra ? "Infrastructure Node" : "Deployment Node"}${el.technology ? `: ${h.esc(el.technology)}` : ""}]`;
      const font = t => `<FONT COLOR="${ink}" POINT-SIZE="${t}">`;
      const rows = [
        `<TR><TD>${font(12)}<B>${h.esc(el.name + badge)}</B></FONT></TD></TR>`,
        `<TR><TD>${font(9)}${kind}</FONT></TD></TR>`,
        ...h.wrap(el.description).map(l => `<TR><TD>${font(10)}${h.esc(l)}</FONT></TD></TR>`),
      ];
      return `${indent}${el.uid} [id="sz_${el.uid}", shape=box3d, style="filled", fillcolor="${fill}", color="${border}", margin="0.18,0.12", label=<<TABLE BORDER="0" CELLBORDER="0" CELLSPACING="0" CELLPADDING="1">${rows.join("")}</TABLE>>];`;
    }

    function renderNode(el, indent) {
      if (!isCluster(el)) return [renderLeaf(el, indent)];
      const st = h.styleOf(el.tags, ws.styles.element);
      const fill = h.color(st.background, "#f8fafc");
      const border = h.color(st.stroke, "#94a3b8");
      const badge = el.instances ? ` ×${el.instances}` : "";
      const tech = el.technology ? ` [${h.esc(el.technology)}]` : "";
      const desc = el.description ? `<BR/><FONT POINT-SIZE="9" COLOR="#64748b">${h.esc(el.description)}</FONT>` : "";
      const lines = [
        `${indent}subgraph cluster_${el.uid} {`,
        `${indent}  label=<<B>${h.esc(el.name + badge)}</B>${tech}${desc}>; labeljust=l; labelloc=t; style="rounded,filled"; fillcolor="${fill}"; color="${border}"; fontcolor="#0f172a"; fontsize=11; margin=16;`,
      ];
      for (const c of childrenOf(el)) lines.push(...renderNode(c, indent + "  "));
      lines.push(`${indent}}`);
      return lines;
    }

    const body = [];
    for (const top of childrenOf(null)) body.push(...renderNode(top, "  "));

    let needCompound = false;
    const seen = new Set();
    for (const r of envRels) {
      if (!shown.has(r.from) || !shown.has(r.to)) continue;
      const k = `${r.from.uid}>${r.to.uid}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const fc = isCluster(r.from), tc = isCluster(r.to);
      if (fc || tc) needCompound = true;
      const fu = fc ? firstLeaf(r.from) : r.from.uid;
      const tu = tc ? firstLeaf(r.to) : r.to.uid;
      if (!fu || !tu) continue;
      const st = h.styleOf(r.tags, ws.styles.relationship), c = h.color(st.color, "#707070");
      const label = [...h.wrap(r.description, 28), ...(r.technology ? [`[${r.technology}]`] : [])].map(h.esc).join("<BR/>");
      const dashed = String(st.dashed ?? "true").toLowerCase() !== "false";
      const extra = `${fc ? `, ltail="cluster_${r.from.uid}"` : ""}${tc ? `, lhead="cluster_${r.to.uid}"` : ""}`;
      body.push(`  ${fu} -> ${tu} [color="${c}", fontcolor="${c}", style=${dashed ? "dashed" : "solid"}${label ? `, label=<${label}>` : ""}${extra}, szrel="${ws.deploymentRelationships.indexOf(r)}"];`);
    }
    if (h.legend === "show") body.push(h.legendBlock());
    const dir = h.rankdir === "TB" || h.rankdir === "LR" ? h.rankdir : (h.RANK[view.direction] || "TB");
    return {
      warnings, count: shown.size,
      text: `digraph view {\n  graph [rankdir=${dir}${needCompound ? ", compound=true" : ""}, nodesep=0.7, ranksep=1, fontname="Arial", fontsize=12, labelloc=b, labeljust=l, label=<${h.esc(view.label)}>];\n  node [fontname="Arial"];\n  edge [fontname="Arial", fontsize=9, arrowsize=0.8];\n${body.join("\n")}\n}\n`,
    };
  }

  return { parseModel, parseView, finalize, dot };
})();
if (typeof module !== "undefined") module.exports = { StructurizrDeployment };
