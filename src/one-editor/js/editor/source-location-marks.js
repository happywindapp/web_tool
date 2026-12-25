// "file:line" places in log, plain text and result tabs: faint underline on the visible lines, Ctrl+click / Alt+F12 / menu open that line of the Explorer folder (SourceJump, lazy bundle).
const SourceMarks = (() => {
  const LONG = 20000;
  let ext = null, deco = null, decoLang = "";
  const docOf = view => { const g = Views.groups.find(x => x.view === view), d = g && Docs.get(g.active); return d && !PreviewPane.isPane(d) ? d : null; };
  const shown = d => !!d && !d.hex && (d.kind === "output" || /^(?:Log|Plain Text)$/.test(Docs.effectiveLang(d)));

  function marks(view) {
    const D = CM.view.Decoration, doc = view.state.doc;
    if (!shown(docOf(view))) return D.none;
    if (decoLang !== I18n.lang) { decoLang = I18n.lang; deco = D.mark({ class: "src-loc", attributes: { title: T("Ctrl+bấm hoặc Alt+F12: mở dòng code này") } }); }
    const b = new CM.state.RangeSetBuilder();
    for (const { from, to } of view.visibleRanges) for (let pos = from; pos <= to;) {
      const line = doc.lineAt(pos);
      if (line.length <= LONG) for (const s of SourceLoc.spots(line.text)) b.add(line.from + s.from, line.from + s.to, deco);
      pos = line.to + 1;
    }
    return b.finish();
  }

  function at(view, pos) {
    const doc = view.state.doc, line = doc.lineAt(pos);
    return SourceLoc.find(line.text, pos - line.from, line.number > 1 ? doc.line(line.number - 1).text.slice(0, SourceLoc.MAX) : "");
  }
  // The place under the cursor of the active editor, or null (Alt+F12 asks after note links).
  function atCursor() { const d = Views.activeDoc(), v = Views.activeView(); return d && v && !PreviewPane.isPane(d) ? at(v, v.state.selection.main.head) : null; }
  const open = spot => PowerTools.use(() => SourceJump.run(spot));
  function run() { const s = atCursor(); if (s) open(s); else StatusBar.msg(T("Đặt con trỏ vào một vị trí như order.go:42 trong log hoặc stack trace."), "warn"); }

  function onDown(e, view) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.button || !shown(docOf(view))) return false;
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }), spot = pos === null ? null : at(view, pos);
    if (!spot) return false;
    e.preventDefault();
    Views.focus(Views.groups.find(g => g.view === view).i);
    view.dispatch({ selection: { anchor: pos } });
    open(spot);
    return true;
  }

  const nodes = (v, pos = v.state.selection.main.head) => { const s = at(v, pos); return s ? [TabMenu.entry("↪ " + T("Mở dòng code này"), s.path.split("/").pop() + ":" + s.line, () => open(s))] : []; };

  function extension() {
    return ext ??= [
      CM.view.ViewPlugin.fromClass(class {
        constructor(v) { this.decorations = marks(v); }
        update(u) { if (u.docChanged || u.viewportChanged || u.transactions.some(t => t.effects.length)) this.decorations = marks(u.view); }
      }, { decorations: v => v.decorations }),
      CM.view.EditorView.domEventHandlers({ mousedown: onDown }),
    ];
  }

  return { extension, atCursor, open, run, nodes };
})();
