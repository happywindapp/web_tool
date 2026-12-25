// My operations (pure): the header of a hand-written operation, the stored records { id, name, lang, args, code, ok }, import and merge. ok = the user has seen this code and agreed to run it; a file can never bring it.
const MyOpsPure = (() => {
  const MAX = 100, MAX_CODE = 200000, STEP = "my-op", ID = /^my-[a-z0-9]{6,20}$/, KEYS = ["name", "id", "lang", "args"];
  const HEAD = new RegExp("^\\s*//\\s*@(" + KEYS.join("|") + ")(?![\\w-])[ \\t]*(.*?)\\s*$");
  const isId = v => typeof v === "string" && ID.test(v);
  const line = (v, n) => typeof v === "string" ? v.replace(/\p{Cc}+/gu, " ").trim().slice(0, n) : "";
  const newId = (random = Math.random) => { let s = ""; while (s.length < 10) s += Math.floor(random() * 36).toString(36); return "my-" + s; };

  // The comment lines at the top of the code: [{ key, value, at (line index) }]. A userscript has @name too, it is not one of ours.
  function headLines(code) {
    const out = [];
    for (const [at, l] of code.slice(0, 4000).split("\n").slice(0, 40).entries()) {
      if (/==UserScript==/.test(l)) return [];
      const m = HEAD.exec(l);
      if (m) { if (!out.some(x => x.key === m[1])) out.push({ key: m[1], value: m[2], at }); } else if (l.trim() && !/^\s*(?:\/\/|#!)/.test(l)) break;
    }
    return out;
  }
  function head(code) {
    const h = Object.fromEntries(headLines(code).map(x => [x.key, x.value]));
    return { name: line(h.name, 80), id: isId(h.id) ? h.id : "", lang: line(h.lang, 40), args: line(h.args, 2000) };
  }
  const isCode = code => headLines(code).some(x => x.key === "name");

  // Writes @name / @id into the header, other lines stay.
  function withHead(code, { name, id }) {
    const lines = code.split("\n"), have = headLines(code);
    const put = (key, value, after) => { const at = have.find(x => x.key === key)?.at, text = "// @" + key.padEnd(5) + " " + value; if (at !== undefined) { if (have.find(x => x.key === key).value !== value) lines[at] = text; return at; } lines.splice(after, 0, text); have.forEach(x => { if (x.at >= after) x.at++; }); return after; };
    const at = put("name", name, /^#!/.test(lines[0]) ? 1 : 0);
    put("id", id, at + 1);
    return lines.join("\n");
  }

  // Stored or imported list → known fields only. trusted: read from this browser's own store, so ok is kept.
  function clean(list, trusted = false) {
    const out = [], ids = new Set(), names = new Set();
    for (const x of Array.isArray(list) ? list : []) {
      const name = line(x?.name, 80);
      if (!name || typeof x.code !== "string" || !x.code.trim() || x.code.length > MAX_CODE || out.length >= MAX) continue;
      const id = isId(x.id) && !ids.has(x.id) ? x.id : newId();
      ids.add(id);
      const own = unique(name, names);
      names.add(own);
      out.push({ id, name: own, lang: line(x.lang, 40), args: line(x.args, 2000), code: x.code, ok: trusted && x.ok === true });
    }
    return out;
  }
  function unique(name, taken) { let n = name; for (let i = 2; taken.has(n); i++) n = name.slice(0, 74) + ` (${i})`; return n; }
  const pack = list => clean(list).map(({ ok, ...x }) => x);

  const same = (a, b) => a.name === b.name && a.code === b.code;
  const hitOf = (list, it) => list.find(x => x.id === it.id) || list.find(x => x.name === it.name);
  const clashes = (old, inc) => inc.filter(it => !old.some(x => same(x, it)) && hitOf(old, it)).length;

  // → { list, ids: { id in the file: id here }, lost }. replace: the file's code takes over an operation with the same id or name, and has to be agreed to again; the id stays, so shortcuts and recipes keep working.
  function merge(old, inc, replace) {
    const list = old.map(x => ({ ...x })), ids = {}, done = new Set();
    let lost = 0;
    const free = (name, but) => unique(name, new Set(list.filter(x => x !== but).map(x => x.name)));
    for (const it of inc) {
      const twin = list.find(x => x.id === it.id && same(x, it)) || list.find(x => same(x, it));
      if (twin) { ids[it.id] = twin.id; done.add(twin.id); continue; }
      // One operation of the file takes over at most one here, else the second would erase the first.
      const hit = hitOf(list.filter(x => !done.has(x.id)), it);
      if (hit && replace) { Object.assign(hit, it, { id: hit.id, name: free(it.name, hit), ok: hit.ok && hit.code === it.code }); ids[it.id] = hit.id; done.add(hit.id); continue; }
      if (list.length >= MAX) { lost++; continue; }
      let id = it.id;
      while (list.some(x => x.id === id)) id = newId();
      ids[it.id] = id;
      done.add(id);
      list.push({ ...it, id, name: free(it.name), ok: false });
    }
    return { list, ids, lost };
  }
  // The whole list is replaced by the file's: code already agreed to here stays agreed to.
  const carry = (inc, old) => inc.map(it => ({ ...it, ok: old.some(x => x.ok && x.code === it.code) }));

  const remapSteps = (steps, ids) => (Array.isArray(steps) ? steps : []).map(s => s?.op === STEP && s.args && Object.hasOwn(ids, s.args.id) ? { ...s, args: { ...s.args, id: ids[s.args.id] } } : s);
  const command = (id, ids) => typeof id === "string" && id.startsWith("op-") && Object.hasOwn(ids, id.slice(3)) ? "op-" + ids[id.slice(3)] : id;
  const remapKeys = (keys, ids) => Object.fromEntries(Object.entries(keys || {}).map(([k, v]) => [command(k, ids), v]));
  const remapMacro = (steps, ids) => (Array.isArray(steps) ? steps : []).map(s => s?.c ? { ...s, c: command(s.c, ids) } : s);

  return { MAX, MAX_CODE, STEP, isId, newId, head, isCode, withHead, clean, pack, clashes, merge, carry, remapSteps, remapKeys, remapMacro };
})();
