/** Profile {id, name:[vi,en], vsdBic, vsdBics[], memberBic, out/in/ack:{b1,b2?}, trailer, eol:{out,in}, tails[], fileName:{out,in}:[vi,en], dev[]} · Type {id, mt, sub, dir:"out"|"in", ack?, sampled, name/desc/step:[vi,en], key[cond], ref, b1?, b2?, b5?, body, nak?, opt?[], empty?[], fmt?{key:fmt}, mean?{key:[vi,en]}, enums?{key:"CODE=vi~en;…"}, links?[[field, typeId|typeId[], toField]], flow?{after:typeId|typeId[], by:string, optional?:boolean, closes?:boolean, when?:{key:string, value:string}}, reply?[{to:typeId, map:{[dstKey]:srcKey}, ref:string, when?:{key:string, value:string}}], dev?[{id, ref, spec, code, note:[vi,en]}]} — cond: "I598" | "F21" | ":12:222|208" | ":13A::LINK//518" | ":20C::PREV//*" (non-empty); dev spec/code starting ":" or "{" is a FIN fragment, other text is description only. */
const FinCatalog = (() => {
  const profiles = new Map(), types = new Map();

  const defineProfile = p => { profiles.set(p.id, p); };
  const add = (profileId, list) => {
    for (const t of list) {
      if (types.has(t.id)) throw new Error("Duplicate message type id: " + t.id);
      types.set(t.id, { ...t, profile: profileId });
    }
  };

  // ":22H::ACCT//X" and the single-colon dialect ":22H:ACCT//X" both give key "22H::ACCT".
  const parseLine = line => {
    const m = /^:(\d\d[A-Za-z]?):(.*)$/.exec(line);
    if (!m) return null;
    const tag = m[1].toUpperCase(), rest = m[2];
    const q = /^:?([A-Z0-9]{4})\/\/?(.*)$/.exec(rest);
    if (q && (rest[0] === ":" || FinFormats.qualified.has(tag))) return { tag, qual: q[1], key: `${tag}::${q[1]}`, value: q[2] };
    return { tag, qual: "", key: tag, value: rest };
  };

  const isOpt = (t, path, key) => {
    const seqs = path ? path.split("/") : [];
    return (t.opt || []).some(e => e === key || e === `${seqs[seqs.length - 1]}/${key}` || (e.endsWith("/") && seqs.includes(e.slice(0, -1))));
  };
  const fieldInfo = (t, stack, f) => {
    const path = stack.join("/");
    return {
      ...f, path, mo: isOpt(t, path, f.key) ? "O" : "M",
      fmt: t.fmt?.[f.key] ?? FinFormats.fmt(f.key),
      mean: t.mean?.[f.key] ?? FinFormats.mean(f.key),
      enums: t.enums?.[f.key] ? FinFormats.parseEnum(t.enums[f.key]) : FinFormats.enums(f.key),
      mayBeEmpty: (t.empty || []).includes(f.key),
    };
  };

  // Body → flat field list with sequence path; continuation lines join the previous field with "\n".
  const fields = t => {
    const out = [], stack = [];
    for (const raw of t.body.split("\n")) {
      if (raw.startsWith("{")) {
        for (const m of raw.matchAll(/\{(\d{3}):([^}]*)\}/g)) out.push(fieldInfo(t, stack, { tag: m[1], qual: "", key: m[1], value: m[2] }));
        continue;
      }
      const f = parseLine(raw);
      if (!f) { if (out.length) out[out.length - 1].value += "\n" + raw; continue; }
      if (f.tag === "16R") { stack.push(f.value); continue; }
      if (f.tag === "16S") { stack.pop(); continue; }
      out.push(fieldInfo(t, stack, f));
    }
    return out;
  };

  const head = v => (v ?? "").split(/[/\n]/)[0];
  // probe = {head: "I598" | "O518" | "F21", get(key) → first value or undefined}
  const matches = (t, probe) => t.key.every(c => {
    if (c[0] !== ":") return c === probe.head;
    const f = parseLine(c), v = probe.get(f.key);
    return f.value.split("|").some(a => (a === "*" ? head(v) !== "" : a === head(v)));
  });
  const find = (profileId, probe) => {
    let best = null;
    for (const t of types.values()) if (t.profile === profileId && matches(t, probe) && (!best || t.key.length > best.key.length)) best = t;
    return best;
  };

  const header = (t, memberBic) => {
    const p = profiles.get(t.profile), fill = s => s.replaceAll("{MEMBER}", memberBic || p.memberBic).replaceAll("{MT}", t.mt);
    if (t.ack) return { b1: fill(t.b1 ?? p.ack.b1), b2: "", b5: "" };
    return { b1: fill(t.b1 ?? p[t.dir].b1), b2: fill(t.b2 ?? p[t.dir].b2), b5: t.b5 ?? p.trailer };
  };

  return {
    defineProfile, add, parseLine, fields, find, matches, header,
    profile: id => profiles.get(id) ?? null,
    profiles: () => [...profiles.values()],
    type: id => types.get(id) ?? null,
    types: profileId => [...types.values()].filter(t => !profileId || t.profile === profileId),
  };
})();
