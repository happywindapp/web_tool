// Symbols of the open tabs (live text) + the Explorer folder, kept in memory only: each scan lists the folder again but reads just the files whose size / date changed; extraction runs in a Blob Worker.
const SymbolIndex = (() => {
  const MAX = 200000, BATCH_FILES = 60, BATCH_CHARS = 3e6, FRESH = 3000, SHOWN = 180;
  // Languages without rules here: an open tab falls back to its outline (Symbols), a file on disk is not indexed.
  const OUTLINE = new Set(["Rust", "PHP", "Ruby", "Kotlin", "Swift", "Scala", "Groovy", "C", "C++", "Dart", "Lua", "Perl", "Shell", "PowerShell", "VB.NET"]);
  // rec: { key, name, path, lang, sig, doc | node, syms: [[name, kind, line, col]…] }.
  const EMPTY = () => ({ root: null, recs: new Map(), stats: FindSources.stats(), total: 0, capped: false, other: 0, docsKey: "", at: 0 });
  let cur = EMPTY(), running = null, worker = null;
  const heard = new Set();
  const w = () => worker ??= BlobWorker.create({ libs: [], code: () => "const S = (" + symbolExtractFactory + ")();\nconst HANDLERS = { extract: d => d.map(f => S.extract(f.text, f.lang, f.max)) };" });
  const docsKey = () => Docs.list().map(d => d.id).join(" ");

  // Path of an open file inside the folder ("" = elsewhere), for the list and the "same folder first" order.
  async function pathOf(doc, root) {
    const rel = root?.handle && doc.handle ? await root.handle.resolve(doc.handle).catch(() => null) : null;
    return rel?.length ? root.path + "/" + rel.join("/") : "";
  }

  async function scan(root) {
    const old = cur.root === root ? cur.recs : new Map(), next = Object.assign(EMPTY(), { root, docsKey: docsKey() });
    // Until this scan ends, files it has not reached yet answer from the previous one.
    cur = Object.assign(next, { recs: new Map(old) });
    const seen = new Set(), st = next.stats;
    let batch = [], chars = 0;
    const put = (rec, syms) => {
      const room = MAX - next.total;
      if (syms.length > room) { syms = syms.slice(0, room); next.capped = true; }
      next.total += syms.length;
      rec.syms = syms;
      next.recs.set(rec.key, rec);
      seen.add(rec.key);
    };
    const flush = async () => {
      const b = batch;
      batch = []; chars = 0;
      if (!b.length) return;
      const res = await w().call("extract", b.map(x => ({ text: x.text, lang: x.rec.lang, max: 20000 })), { timeout: 60000 });
      b.forEach((x, i) => put(x.rec, res[i]));
      heard.forEach(f => f());
    };
    const keep = (key, sig, more) => { const r = old.get(key); if (!r || r.sig !== sig) return false; put(Object.assign(r, more), r.syms); return true; };
    const sigOf = file => file.size + "/" + file.lastModified;
    const known = (node, file) => { const lang = LangDetect.byName(node.name); if (!SymbolExtract.supports(lang)) { if (OUTLINE.has(lang)) next.other++; return true; } return keep("fs:" + node.path, sigOf(file), { node }); };

    await FindCore.sliced(FindSources.items({ folder: true, heavy: false, known }, st), async it => {
      const doc = it.doc, lang = doc ? Docs.effectiveLang(doc) : LangDetect.byName(it.name), rules = SymbolExtract.supports(lang);
      if (doc?.kind === "output" || (!rules && !(doc && OUTLINE.has(lang)))) return;
      if (doc && it.text.length > FindCore.LIMITS.fileBytes) { st.size++; return; }
      const sig = doc ? doc.state?.doc || it.text : sigOf(it.file), path = doc ? await pathOf(doc, root) : it.path;
      if (doc && old.get(it.key)?.lang === lang && keep(it.key, sig, { name: it.name, path })) return;
      const rec = { key: it.key, name: it.name, path, lang, sig, doc, node: it.node };
      if (!rules) { put(rec, Symbols.list(doc.state || CM.state.EditorState.create({ doc: it.text })).map(s => [s.label, s.kind.toLowerCase(), s.line, 0])); return; }
      batch.push({ rec, text: it.text });
      chars += it.text.length;
      if (batch.length >= BATCH_FILES || chars >= BATCH_CHARS) await flush();
    }, { stop: () => next.capped || Explorer.root() !== root, progress: () => heard.forEach(f => f()) });
    await flush();
    for (const k of next.recs.keys()) if (!seen.has(k)) next.recs.delete(k);
    next.at = Date.now();
  }

  // Brings the index up to date (one scan at a time); onProgress: called whenever more symbols are in.
  async function update(onProgress) {
    if (onProgress) heard.add(onProgress);
    try {
      while (running) await running.catch(() => {});
      if (cur.root === Explorer.root() && Date.now() - cur.at < FRESH && cur.docsKey === docsKey() && ![...cur.recs.values()].some(r => r.doc && r.sig !== (r.doc.state?.doc || r.doc.text))) return;
      running = scan(Explorer.root());
      await running;
    } finally { running = null; heard.delete(onProgress); }
  }

  const entry = (r, s) => ({ name: s[0], kind: s[1], line: s[2], col: s[3], rec: r });
  const where = e => (e.rec.path || e.rec.name) + ":" + e.line;

  // A run of letters beats scattered ones; the whole name beats everything.
  function rate(q, name) {
    const at = name.toLowerCase().indexOf(q);
    if (at < 0) return Fuzzy.score(q, name);
    const start = at === 0 || /[^A-Za-z0-9]/.test(name[at - 1]) || (/[A-Z]/.test(name[at]) && /[a-z]/.test(name[at - 1]));
    return { score: q.length * 5 + 20 + (start ? 10 : 0) + (at === 0 ? 5 : 0) + (name.length === q.length ? 50 : 0) - name.length * 0.05, hits: Array.from({ length: q.length }, (_, i) => at + i) };
  }

  function search(query, max = SHOWN) {
    const q = query.toLowerCase().replace(/\s+/g, ""), out = [];
    for (const r of cur.recs.values()) for (const s of r.syms) {
      const m = q ? rate(q, s[0]) : { score: 0, hits: [] };
      if (m) out.push({ r, s, m });
      if (!q && out.length >= max) break;
    }
    return out.sort((a, b) => b.m.score - a.m.score || (a.r.path < b.r.path ? -1 : a.r.path > b.r.path ? 1 : a.s[2] - b.s[2])).slice(0, max).map(x => Object.assign(entry(x.r, x.s), { hits: x.m.hits }));
  }

  function byName(name, anyCase = false) {
    const out = [], low = name.toLowerCase();
    for (const r of cur.recs.values()) for (const s of r.syms) if (s[0] === name || (anyCase && r.lang === "SQL" && s[0].toLowerCase() === low)) out.push(entry(r, s));
    return out;
  }

  // What the index does not cover, as short sentences.
  function gaps() {
    const st = cur.stats, out = [], root = Explorer.root();
    if (!root) out.push(T("Chỉ có tab đang mở — mở folder ở Explorer để tìm cả folder"));
    if (cur.capped) out.push(T("chưa đủ: dừng ở {n} symbol", { n: I18n.num(MAX) }));
    if (st.capped) out.push(T("chưa đủ: dừng ở {n} file", { n: I18n.num(FindCore.LIMITS.files) }));
    if (st.cut) out.push(T("chưa đủ: {n} folder quá nhiều mục", { n: st.cut }));
    if (st.size) out.push(T("bỏ {n} file > 5 MB", { n: st.size }));
    if (cur.other) out.push(T("bỏ {n} file ngôn ngữ chưa hỗ trợ (chỉ tìm khi mở thành tab)", { n: I18n.num(cur.other) }));
    if (st.denied.length) out.push(T("{n} tab chưa được phép đọc file", { n: st.denied.length }));
    if (st.errors.length) out.push(T("không đọc được {n} mục ({first})", { n: st.errors.length, first: st.errors[0] }));
    return out;
  }

  function pickItems(q) {
    const n = { n: I18n.num([...cur.recs.values()].reduce((a, r) => a + r.syms.length, 0)), files: I18n.num(cur.recs.size) }, miss = gaps();
    const head = (running ? T("Đang quét… {n} symbol trong {files} file", n) : T("{n} symbol trong {files} file (khớp theo tên)", n)) + (miss.length ? " · ⚠ " + miss.join(" · ") : "");
    return [{ head: true, label: head }, ...search(q).map(toItem)];
  }
  const toItem = e => ({ key: e.rec.key + ":" + e.line + ":" + e.name, label: e.name, hits: e.hits, detail: e.kind + " · " + where(e), run: () => GoToDef.jump(e) });

  return { update, search, byName, pickItems, toItem, gaps, get running() { return !!running; } };
})();
