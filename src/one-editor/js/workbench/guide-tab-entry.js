// Guide tab (kind "guide", 📖 "Tôi muốn…" + "Có gì mới", one at most) entry in the main page: open, hot exit, mount, the dot for news; the view and its data live in one-editor-extras.js (GuideView).
const GuideTab = (() => {
  // Date of the newest WhatsNew entry (node test keeps them equal): the dot must not load the extras.
  const NEWS = "2026-12-25", KEY = "guideSeen";
  const known = (() => { try { return Object.keys(localStorage).some(k => k.startsWith("web_tool.one-editor.")); } catch { return false; } })();
  let rec = null, work = "", ph = null;
  const loaded = () => typeof GuideView !== "undefined";

  const unseen = () => { const s = Prefs.get(KEY, ""); return (typeof s === "string" ? s : "") < NEWS; };
  const dot = () => SidePanels.badge("guide", unseen() ? 1 : 0, T("có mục mới chưa xem"));
  function seen() { if (unseen()) Prefs.set(KEY, NEWS); dot(); }
  // A first visit has nothing to compare with: no dot.
  function init() { I18n.onChange(dot); if (Prefs.get(KEY, null) == null && !known && !Docs.notes().length) Prefs.set(KEY, NEWS); dot(); }

  // s: { group, q } to show; the 📖 button goes to the news while they are unseen (GuideView calls seen() once they are on screen).
  function open(s = {}) {
    if (!rec) { const doc = Docs.create({ kind: "guide", name: T("Tôi muốn…"), readOnly: true }); rec = { doc, group: "log", q: "" }; }
    Object.assign(rec, s, { focus: true });
    const at = Views.where(rec.doc.id), gi = at >= 0 ? at : Views.focused;
    Views.open(rec.doc, gi, true);
    PhoneLayout.show(gi + 1);
    if (loaded()) GuideView.show();
    save();
  }
  const fromButton = () => open(unseen() ? { group: "news", q: "" } : {});
  const save = () => { if (rec) { rec.doc.pending = true; HotExit.schedule(); } };

  function mount(g) {
    // Two stored guide tabs (another window): the one dropped at restore may have been the one adopted.
    if (!rec && Docs.get(g.active)?.kind === "guide") adopt(Docs.get(g.active));
    if (loaded()) { GuideView.mount(g); return; }
    if (!rec || g.active !== rec.doc.id) { if (ph?.parentNode === g.el) ph.hidden = true; return; }
    ph ??= Object.assign(document.createElement("div"), { className: "fi pdt-ph" });
    g.el.classList.add("is-folder");
    if (ph.parentNode !== g.el) g.el.append(ph);
    ph.hidden = false;
    ph.textContent = T("Đang nạp trang hướng dẫn…");
    PowerTools.load().then(() => { ph.remove(); Views.groups.slice(0, Views.count).forEach(x => GuideView.mount(x)); }, e => { ph.textContent = e.message; StatusBar.msg(e.message, "bad"); });
  }

  // The tab a job runs on: the last one looked at that is not this guide.
  const usable = d => !!d && !["guide", "settings", "trash", "results"].includes(d.kind) && Views.where(d.id) >= 0;
  function target() {
    if (usable(Docs.get(work))) return Docs.get(work);
    return Views.groups.slice(0, Views.count).map(g => Docs.get(g.active)).find(usable) || null;
  }
  Views.onChange(() => { const d = Views.activeDoc(); if (usable(d)) work = d.id; if (loaded()) GuideView.refresh(); });
  Docs.on((type, doc) => {
    if (type === "remove" && rec?.doc.id === doc.id) { rec = null; if (loaded()) GuideView.drop(); }
    else if (type === "lang" && loaded()) GuideView.refresh();
  });

  const saved = doc => (rec?.doc.id === doc.id ? { group: rec.group, q: rec.q } : undefined);
  const str = v => (typeof v === "string" ? v : "");
  const adopt = (doc, s) => { rec ??= { doc, group: str(s?.group), q: str(s?.q) }; };
  // What ▶ really runs on: a linked result goes back to its source (OutputLink.run); null when that source is closed.
  function source(d) { for (let i = 0; d && i < 20; i++) { d = Docs.root(d); if (d.kind !== "output" || !d.link) return d; d = Docs.get(d.link.src); } return null; }
  return { NEWS, init, open, fromButton, seen, usable, mount, target, source, save, saved, adopt, get rec() { return rec; } };
})();