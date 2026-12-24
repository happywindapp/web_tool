// Replace in files: applies the edits picked in the preview (extras/replace-preview-dialog.js). Each target becomes an open tab first, then one undo step per tab — nothing is written to disk.
const FindReplace = (() => {
  const why = d => d.hex || d.big ? T("tab chỉ xem (hex / file lớn)") : d.stale ? T("chưa đọc lại từ đĩa — bấm vào tab để cấp quyền rồi thay lại")
    : d.readOnly ? T("tab chỉ đọc") : PreviewPane.isPreview(d) ? T("tab preview") : "";

  // Added to view gi without switching away from the tab the user is on; a stale tab is read again only if permission is still granted (no prompt after confirm()).
  async function docOf(g, gi) {
    if (g.doc && Docs.get(g.doc.id)) {
      if (Views.where(g.doc.id) < 0) Views.add(g.doc, gi);
      if (g.doc.stale) await FileOpen.reload(g.doc);
      return g.doc;
    }
    if (!g.node) throw new Error(T("tab đã đóng"));
    const { file, handle } = await g.node.read();
    return (g.doc = await FileOpen.open(file, handle, gi, false));
  }

  function apply(doc, changes, userEvent = "input.replace.all") {
    const spec = { changes, userEvent, annotations: CM.commands.isolateHistory.of("full") }, g = Views.groups.find(x => x.active === doc.id);
    if (g) { g.view.dispatch(spec); return; }
    const tr = Docs.ensureState(doc).update(spec);
    doc.state = tr.state;
    CloneSync.forward(doc, tr.changes, true);
    Docs.edited(doc, true);
  }

  // A preview is only good for the exact text it was made from.
  const sign = text => text.length + ":" + LocalHistory.sum(text);

  // plans: [{ g: Find in files result, sign, edits }] with positions in the previewed text. → { replaced, files, skipped: ["name: reason"], changed: [plans whose text is not the previewed one] }
  async function run(plans, stop = () => false) {
    const gi = Views.focused, out = { replaced: 0, files: 0, skipped: [], changed: [] };
    for (const p of plans) {
      if (stop()) { out.stopped = true; break; }
      const { g } = p;
      try {
        // Checked before a folder file is opened, and again on the tab that is about to change.
        const st = FindSources.stats(), now = await FindSources.current(g, st);
        if (now != null && sign(now) !== p.sign) { out.changed.push(p); continue; }
        const doc = await docOf(g, gi), reason = doc ? why(doc) : T("không mở được");
        if (reason) { out.skipped.push(g.name + ": " + reason); continue; }
        if (sign(Docs.text(doc)) !== p.sign) { out.changed.push(p); continue; }
        apply(doc, p.edits);
        out.replaced += p.edits.length;
        out.files++;
      } catch (e) { out.skipped.push(g.name + ": " + e.message); }
    }
    Views.renderAll();
    Explorer.render();
    return out;
  }

  return { run, why, sign, apply };
})();
