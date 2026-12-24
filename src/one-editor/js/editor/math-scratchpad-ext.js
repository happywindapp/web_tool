// Live Math Scratchpad CM6 extension (Soulver / Numi style): renders right-aligned calculated results next to each line; click a result to copy.
const Scratchpad = (() => {
  const enabled = new Set();
  const isOn = doc => !!doc && (enabled.has(doc.id) || /\.(calc|math)$/i.test(doc.name || ""));

  let field = null;
  function buildField() {
    if (field) return field;
    const { StateField, RangeSetBuilder } = CM.state;
    const { Decoration, EditorView, WidgetType } = CM.view;

    class ResultWidget extends WidgetType {
      constructor(text) { super(); this.text = text; }
      eq(other) { return other.text === this.text; }
      toDOM() {
        const s = document.createElement("span");
        s.className = "calc-res";
        s.textContent = "= " + this.text;
        s.title = T("Bấm để chép kết quả");
        s.onmousedown = e => { e.preventDefault(); Dom.copy(this.text).then(ok => ok && StatusBar.msg(T("✔ Đã chép: {val}", { val: this.text }), "good")); };
        return s;
      }
      ignoreEvent() { return true; }
    }

    const compute = state => {
      const results = MathScratchpadPure.evaluate(state.doc.toString());
      const b = new RangeSetBuilder();
      for (let i = 0; i < results.length && i < state.doc.lines; i++) {
        const r = results[i];
        if (!r || !r.display) continue;
        const line = state.doc.line(i + 1);
        b.add(line.to, line.to, Decoration.widget({ widget: new ResultWidget(r.display), side: 1 }));
      }
      return b.finish();
    };

    field = StateField.define({
      create: compute,
      update(val, tr) { return tr.docChanged ? compute(tr.state) : val; },
      provide: f => EditorView.decorations.from(f),
    });
    return field;
  }

  let comp = null;
  const ext = () => comp ? comp.of([]) : [];
  const init = () => { if (!comp && globalThis.CM) comp = new CM.state.Compartment(); };

  function syncDoc(doc) {
    if (!comp || !doc) return;
    Views.applyEffect(doc, comp.reconfigure(isOn(doc) ? buildField() : []));
  }

  function toggle(doc = Views.activeDoc()) {
    if (!doc || Docs.isList(doc)) { StatusBar.msg(T("Mở 1 tab văn bản để bật Scratchpad tính toán."), "warn"); return; }
    const r = Docs.root(doc);
    if (enabled.has(r.id)) { enabled.delete(r.id); StatusBar.msg(T("Đã tắt Scratchpad tính toán cho “{name}”.", { name: r.name })); }
    else { enabled.add(r.id); StatusBar.msg(T("Đã bật Scratchpad tính toán — bấm vào kết quả để chép."), "good"); }
    Docs.family(r).forEach(syncDoc);
  }

  function newNote() {
    const sample = [
      "# Scratchpad Calculator (live math)",
      "qty = 1200",
      "price = 27.5k",
      "gross = qty * price",
      "fee = 0.15% of gross",
      "net = gross - fee",
      "",
      "# Sum of lines above",
      "120",
      "450.5",
      "89.5",
      "sum",
      "avg",
      "",
      "# Units & dates",
      "512 MB in GB",
      "100 C to F",
      "today + 30 days",
      "2026-12-31 - 2026-12-24",
    ].join("\n") + "\n";
    const d = Docs.create({ kind: "note", name: "scratchpad.calc", lang: "Plain Text", text: sample });
    enabled.add(d.id);
    Views.open(d, Views.focused, true);
    syncDoc(d);
    StatusBar.msg(T("Đã mở Scratchpad tính toán live."), "good");
  }

  return { init, ext, syncDoc, toggle, newNote, isOn };
})();
