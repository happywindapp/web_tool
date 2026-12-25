// Pure rules of saving one tab record that several One Editor windows share (optimistic locking): each stored record carries rev (+1 per write) and by (the window of a plain write); a record changed elsewhere since this window last saw it is adopted, merged or kept beside this window's text, never overwritten.
const NoteSync = (() => {
  const MAX = 1000000, META = { name: "", lang: "", eol: "\n", bom: false, enc: "utf-8" };
  const revOf = r => r?.rev | 0;
  // Text that exists nowhere else: notes, unsaved files, edited temp / result tabs. The rest is re-read or rebuilt.
  const own = r => !!r && !r.stale && r.bigStart == null && (r.kind === "note" || !!r.dirty || !!r.edited);
  // Page edits live in the record's pdf part, not in its text: two versions are never compared or merged.
  const isPdf = r => r.kind === "pdf";
  const meta = r => Object.fromEntries(Object.entries(META).map(([k, def]) => [k, r[k] ?? def]));
  // What this window knows of the stored record; the text (merge base) only up to 1 MB and never of a password note.
  const known = r => ({ rev: revOf(r), at: r.updated, text: typeof r.text === "string" && !r.sealed && !r.stale && r.text.length <= MAX ? r.text : null, ct: r.sealed?.ct, meta: meta(r) });
  // A record without rev was written by an older One Editor: compared by its time.
  const same = (cur, k, me) => (!!cur.by && cur.by === me) || (!!k && revOf(cur) === k.rev && (k.rev > 0 || cur.updated === k.at));

  // cur + the name / language / line-end changes this window made.
  function withMeta(rec, cur, k) {
    const out = { ...cur }, mine = meta(rec), theirs = meta(cur), before = k ? k.meta : mine;
    let changed = false;
    for (const key of Object.keys(META)) if (mine[key] !== before[key] && mine[key] !== theirs[key]) { out[key] = mine[key]; changed = true; }
    const added = Object.keys(rec.refs || {}).filter(x => cur.refs?.[x] === undefined);
    if (added.length && !cur.sealed) { out.refs = { ...cur.refs, ...Object.fromEntries(added.map(x => [x, rec.refs[x]])) }; changed = true; }
    return { rec: out, changed };
  }

  function merged(rec, cur, k, diff) {
    if (rec.sealed || cur.sealed || rec.eolMixed || cur.eolMixed || !k || k.text === null || Math.max(rec.text.length, cur.text.length) > MAX) return null;
    const r = ThreeWayPure.merge(k.text, rec.text, cur.text, diff);
    return r.overflow || r.conflicts ? null : { hunks: r.hunks, text: ThreeWayPure.render(r.hunks) };
  }

  // c: { known, changed (text edited here since then), free (text not kept: always written), me, copyName(name), diff } → { act: "put" | "adopt" | "merge" | "copy", put?, copy?, rec? (what the tab shows), hunks? }.
  function resolve(rec, cur, c) {
    const k = c.known, rev = Math.max(revOf(cur), k ? k.rev : 0) + 1, put = { ...rec, rev, by: c.me };
    // Encrypting again changes the cipher text of the same words: unchanged text keeps the stored one, and a stored one still known here means nobody edited the text.
    if (rec.sealed && cur?.sealed && k?.ct === cur.sealed.ct) return { act: "put", put: c.changed ? put : { ...put, sealed: cur.sealed } };
    if (!cur || c.free || same(cur, k, c.me) || !(own(rec) || own(cur))) return { act: "put", put };
    if (!c.changed && k) {
      const m = withMeta(rec, cur, k), next = { ...m.rec, rev, by: "" };
      return m.changed ? { act: "adopt", put: next, rec: next } : { act: "adopt", rec: cur };
    }
    // Saved to disk / undone here meanwhile: nothing of this window is lost by taking the other one's unsaved work.
    if (!own(rec)) return { act: "adopt", rec: cur };
    if (!own(cur) || (!isPdf(rec) && !isPdf(cur) && !rec.sealed && !cur.sealed && rec.text === cur.text)) return { act: "put", put };
    const m = isPdf(rec) || isPdf(cur) ? null : merged(rec, cur, k, c.diff);
    if (m) {
      const next = { ...withMeta(rec, cur, k).rec, text: m.text, updated: Math.max(rec.updated || 0, cur.updated || 0), rev, by: "" };
      return { act: "merge", put: next, rec: next, hunks: m.hunks };
    }
    // The id repeats for the same clash, so two overlapping saves write one copy.
    const copy = { ...rec, id: `${rec.id}-${c.me}-${k ? k.rev : 0}`, name: c.copyName(rec.name), link: null, pinned: false, daily: undefined, rev: 1, by: c.me, ...(isPdf(rec) ? {} : { kind: "note", handle: null, remote: null, disk: null, dirty: false, edited: false }) };
    return { act: "copy", copy, rec: cur };
  }

  const mayDelete = (cur, k, me) => !own(cur) || same(cur, k, me);

  // Profile import: snap = the notes read when the plan was made; a note saved by another window since then is kept as a copy.
  function importer(snap, copyName, newId) {
    const seen = new Map(snap.map(r => [r.id, known(r)])), newer = cur => own(cur) && seen.has(cur.id) && !same(cur, seen.get(cur.id), "");
    return {
      put: (rec, cur) => ({ act: "put", put: { ...rec, rev: revOf(cur) + 1, by: "" }, ...(newer(cur) ? { copy: { ...cur, id: newId(cur.id), name: copyName(cur.name), daily: undefined, rev: 1, by: "" } } : {}) }),
      drop: (id, cur) => !newer(cur),
    };
  }

  return { MAX, own, known, same, resolve, mayDelete, importer };
})();
