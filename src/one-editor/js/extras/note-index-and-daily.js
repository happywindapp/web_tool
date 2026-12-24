// Index of the notes, RAM only and rebuilt from the notes themselves: each update parses just the notes whose text changed. A locked note leaves it at once; an unlocked password note is searchable but flagged `secret` (never in the graph or an export).
const NoteIndex = (() => {
  const LINKED = new Set(["Markdown", "Plain Text"]), NONE = { aliases: [], tags: [], links: [], tasks: [], cut: false };
  let recs = new Map(), running = null;
  // Only a language someone chose (or a code file name) makes a note code; a guess from its text does not.
  const isCode = d => d.lang ? !LINKED.has(d.lang) : d.detected.by === "ext" && !LINKED.has(d.detected.id);
  const sigOf = d => d.state ? d.state.doc : d.text;
  const pause = () => new Promise(r => setTimeout(r, 0));

  Docs.on((type, d) => { if (type === "remove" || d.sealed) recs.delete(d.id); });

  async function scan() {
    let t = performance.now();
    const next = new Map();
    for (const d of Docs.notes()) {
      if (d.sealed) continue;
      const sig = sigOf(d), code = isCode(d), old = recs.get(d.id);
      next.set(d.id, old && old.sig === sig && old.code === code ? old : { sig, code, info: code ? NONE : NoteScan.parse(Docs.text(d)) });
      if (performance.now() - t > 12) { await pause(); t = performance.now(); }
    }
    // Locked or deleted while this scan waited.
    for (const id of next.keys()) if (!Docs.get(id) || Docs.get(id).sealed) next.delete(id);
    recs = next;
  }
  async function update() { while (running) await running; running = scan(); try { await running; } finally { running = null; } }

  // [{ id, name, refs, info, secret }] of the notes that are not locked right now.
  const list = () => [...recs].map(([id, r]) => { const d = Docs.get(id); return d && !d.sealed && d.kind === "note" ? { id, name: d.name, refs: d.refs, info: r.info, secret: !!d.crypt } : null; }).filter(Boolean);
  const open = () => list().filter(n => !n.secret);

  return { update, list, open, isCode, get size() { return recs.size; } };
})();

// Daily notes: one per local calendar day; the same day opens the same note even after a rename.
const DailyNote = (() => {
  const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x, i) => String(x).padStart(i ? 2 : 4, "0")).join("-");
  function open(date = new Date()) {
    const day = iso(date), have = Docs.notes().find(d => d.daily === day) || Docs.notes().find(d => NoteRefs.key(d.name) === day);
    const doc = have || Docs.create({ kind: "note", name: day, lang: "Markdown", daily: day, text: "# " + day + "\n\n- [ ] " });
    NoteLinks.open(doc);
    if (!have) { const v = Views.activeView(); v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); }
    return doc;
  }
  return { open, iso };
})();
