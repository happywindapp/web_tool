// 📕 PDF tab document-level edits beside the page list: bookmarks (read by pdf.js, edited in the ☰ pane, part of undo), form values (☰ pane), pictures of placed signatures;
// what a write needs (PdfBuild extra) and their hot exit form. Bookmark node: { id, title, s, i (page of source s, -1 = none), k? (page key when added here), kids }.
const PdfDocState = (() => {
  let seq = 0;
  const nid = () => "b" + (++seq).toString(36);

  async function readOutline(pdf, s = 0) {
    async function walk(items, depth) {
      const out = [];
      for (const it of items || []) {
        let i = -1;
        try {
          const d = typeof it.dest === "string" ? await pdf.getDestination(it.dest) : it.dest;
          if (Array.isArray(d)) i = typeof d[0] === "number" ? d[0] : await pdf.getPageIndex(d[0]);
        } catch (e) { console.warn("One Editor PDF bookmark:", e); }
        out.push({ id: nid(), title: String(it.title ?? ""), s, i, kids: depth < 32 ? await walk(it.items, depth + 1) : [] });
      }
      return out;
    }
    let err = "";
    const tree = await walk(await pdf.getOutline().catch(e => { console.warn("One Editor PDF bookmark:", e); err = e.message; return null; }), 1);
    return Object.assign(tree, { err });
  }

  // pdf.js field objects → [{ name, type, value, options: [[export, label]], multiline, readOnly, page, ids, on }] (one entry per field; radio = one entry, its widgets' export values as options).
  async function readFields(pdf) {
    let all = null, err = "";
    try { all = await pdf.getFieldObjects(); } catch (e) { console.warn("One Editor PDF form:", e); err = e.message; }
    const out = [];
    // pdf.js 6 hands a Map over (older builds a plain object).
    for (const [name, list] of all instanceof Map ? all : Object.entries(all || {})) {
      const ws = (list || []).filter(w => w.type && w.page >= 0);
      if (!ws.length) continue;
      const w = ws[0], type = { text: "text", checkbox: "checkbox", radiobutton: "radio", combobox: "choice", listbox: "choice", signature: "signature" }[w.type];
      if (!type) continue;
      const f = { name, type, page: w.page, ids: ws.map(x => x.id), readOnly: ws.every(x => x.editable === false), multiline: !!w.multiline };
      if (type === "checkbox") { f.on = String(w.exportValues || "Yes"); f.value = ws.some(x => x.value && x.value !== "Off"); }
      else if (type === "radio") { f.options = ws.map(x => [String(x.exportValues), String(x.exportValues)]); f.value = ws.find(x => x.value && x.value !== "Off" && x.value === x.exportValues)?.exportValues ?? ""; }
      else if (type === "choice") { f.options = (w.items || []).map(x => [String(x.exportValue), String(x.displayValue ?? x.exportValue)]); f.value = String((Array.isArray(w.value) ? w.value[0] : w.value) ?? ""); }
      else f.value = String(w.value ?? "");
      out.push(f);
    }
    return Object.assign(out, { err });
  }

  // Loaded once per opened file (bookmarks + form of source 0).
  function ready(t) {
    return (t.docP ??= (async () => {
      const pdf = t.srcs[0].pdf, tree = await readOutline(pdf);
      t.outlineErr = tree.err;
      t.outline0 ??= tree;
      if (t.outline === undefined) t.outline = t.outline0;
      t.fields = await readFields(pdf);
      for (const f of t.fields) if (Object.hasOwn(t.form, f.name)) preview(t, f, t.form[f.name]);
    })().catch(e => { t.docP = null; throw e; }));
  }

  // Edited value shown by pdf.js (rendered with annotationMode ENABLE_STORAGE).
  function preview(t, f, v) {
    const st = t.srcs[0].pdf.annotationStorage;
    if (f.type === "radio") f.ids.forEach((id, k) => st.setValue(id, { value: f.options[k][0] === v }));
    else for (const id of f.ids) st.setValue(id, { value: f.type === "checkbox" ? !!v : f.type === "choice" ? [String(v)] : String(v) });
  }
  function setField(t, f, v) {
    if (v === f.value) delete t.form[f.name]; else t.form[f.name] = v;
    preview(t, f, v);
    t.formTick = (t.formTick || 0) + 1;
    PdfGrid.forget(t, 0, f.page);
  }

  const outlineEdited = t => t.outline !== undefined && t.outline !== t.outline0;
  const edited = t => outlineEdited(t) || Object.keys(t.form).length > 0 || (t.flatten && t.fields?.length > 0);

  // Bookmark tree → [{ title, at, kids }] for the written pages (target gone ⇒ node points at its first kid, or is dropped).
  function mapOutline(tree, pages) {
    const pos = new Map(), keys = new Map();
    pages.forEach((p, k) => { keys.set(p.k, k); const id = p.s + ":" + p.i; if (p.s >= 0 && !pos.has(id)) pos.set(id, k); });
    const walk = items => (items || []).flatMap(it => {
      const kids = walk(it.kids), at = keys.get(it.k) ?? pos.get(it.s + ":" + it.i);
      return at != null ? [{ title: it.title, at, kids }] : kids.length ? [{ title: it.title, at: kids[0].at, kids }] : [];
    });
    return walk(tree);
  }

  // Bookmarks that point at no page (web link, action) ⇒ dropped on write.
  const dead = tree => (tree || []).reduce((a, it) => a + dead(it.kids) + (it.k == null && it.i < 0 && !it.kids?.length ? 1 : 0), 0);
  // Placed pictures of a page → sig marks on the page as written (crop + extra rotation applied).
  const marksOf = p => (p.o || []).map(o => ({ t: "sig", id: o.id, b: PdfGeom.turn(PdfGeom.relative(p.c, o.b), p.r), rot: (o.a + p.r) % 360 }));
  // o: { outline: write bookmarks, parts: [[pages]] for split } → extra for PdfBuild, or null when there is nothing beyond the pages.
  function extra(t, pages, o = {}) {
    const at = Object.fromEntries((t.fields || []).filter(f => Object.hasOwn(t.form, f.name)).map(f => [f.name, f.page]));
    const form = Object.keys(t.form).length || (t.flatten && t.fields?.length) ? { values: { ...t.form }, flatten: !!t.flatten, at } : null;
    const lists = o.parts || [pages], marks = lists.map(ps => ps.map(marksOf)), any = marks.some(m => m.some(x => x.length));
    const ids = new Set(lists.flat().flatMap(p => (p.o || []).map(x => x.id))), imgs = [...ids].map(id => ({ id, blob: t.imgs.get(id)?.blob })).filter(x => x.blob);
    const outline = o.outline && t.outline?.length ? mapOutline(t.outline, pages) : null, notes = [], lost = o.outline ? dead(t.outline) : 0;
    if (o.outline && t.outlineErr) notes.push(T("không đọc được bookmark của file gốc ({msg})", { msg: t.outlineErr }));
    if (lost) notes.push(T("{n} bookmark không trỏ tới trang nào (liên kết web / lệnh) — bỏ qua", { n: lost }));
    if (!form && !any && !outline?.length) return notes.length ? { notes } : null;
    return { form, outline, marks: any ? (o.parts ? marks : marks[0]) : null, imgs, notes };
  }

  // Hot exit: bookmarks only when edited (k saved as the page's index: keys change on restore), form values, pictures of signatures the user chose to remember (≤ KEEP).
  const strip = (tree, pages) => (tree || []).map(({ title, s, i, k, kids }) => ({ title, s, i, at: k == null ? undefined : pages.findIndex(p => p.k === k), kids: strip(kids, pages) }));
  const revive = (tree, pages) => (Array.isArray(tree) ? tree : []).filter(x => x && typeof x.title === "string")
    .map(x => ({ id: nid(), title: x.title, s: x.s | 0, i: Number.isInteger(x.i) ? x.i : -1, ...(Number.isInteger(x.at) && pages[x.at] ? { k: pages[x.at].k } : {}), kids: revive(x.kids, pages) }));
  function save(t) {
    const used = new Set(t.pages.flatMap(p => (p.o || []).map(x => x.id))), imgs = [...used].map(id => t.imgs.get(id)?.kept && { id, blob: t.imgs.get(id).blob }).filter(x => x?.blob);
    // Values typed into a protected file are not written in clear to IndexedDB.
    const open = !t.srcs.some(s => s?.password != null);
    return { outline: outlineEdited(t) ? strip(t.outline, t.pages) : undefined, form: open && Object.keys(t.form).length ? { ...t.form } : undefined, flatten: t.flatten || undefined,
      imgs: imgs.reduce((a, x) => a + x.blob.size, 0) <= PdfTab.KEEP ? imgs : [] };
  }
  // → number of placed signatures dropped because their picture was not kept.
  function restore(t, st) {
    if (Array.isArray(st?.outline)) t.outline = revive(st.outline, t.pages);
    t.form = st?.form && typeof st.form === "object" ? { ...st.form } : {};
    t.flatten = !!st?.flatten;
    for (const x of st?.imgs || []) if (x?.blob instanceof Blob && typeof x.id === "string") t.imgs.set(x.id, { blob: x.blob, kept: true });
    let lost = 0;
    t.pages = t.pages.map(p => {
      const o = (p.o || []).filter(x => t.imgs.has(x.id));
      lost += (p.o?.length || 0) - o.length;
      return o.length === (p.o?.length || 0) ? p : { ...p, o };
    });
    return lost;
  }
  return { ready, readOutline, readFields, setField, edited, outlineEdited, mapOutline, extra, save, restore, nid };
})();
