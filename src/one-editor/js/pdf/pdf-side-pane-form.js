// 📕 PDF tab ☰ 📝 Form: the file's fields (text, checkbox, radio, list) filled in place — shown on the pages (pdf.js storage) and written on Save; ☐ flatten turns them into page content.
const PdfFormPane = (() => {
  const { mk, button } = PowerUi;
  const val = (t, f) => (Object.hasOwn(t.form, f.name) ? t.form[f.name] : f.value);
  let timer = 0;
  // Pages redraw a moment after the last key, not on every key.
  function change(t, f, v) {
    PdfDocState.setField(t, f, v);
    PdfEdit.remember(t);
    clearTimeout(timer);
    timer = setTimeout(() => PdfView.paint(t), 400);
  }

  function control(t, f) {
    let c;
    if (f.type === "checkbox") { c = mk("input", "", null, { type: "checkbox", checked: !!val(t, f) }); c.onchange = () => change(t, f, c.checked); }
    else if (f.type === "radio" || f.type === "choice") {
      c = mk("select", "pdt-fld-in");
      if (!f.options.some(o => o[0] === "")) c.append(new Option("—", ""));
      for (const [v, l] of f.options) c.append(new Option(l, v));
      c.value = val(t, f);
      c.onchange = () => change(t, f, c.value);
    } else if (f.type === "signature") return mk("span", "pdt-mn", T("Chữ ký số — chưa hỗ trợ (dùng ✍ để đặt ảnh chữ ký)"));
    else {
      c = mk(f.multiline ? "textarea" : "input", "pdt-fld-in", null, f.multiline ? { rows: 3 } : { type: "text" });
      c.value = val(t, f);
      c.spellcheck = false;
      c.oninput = () => change(t, f, c.value);
    }
    c.disabled = f.readOnly;
    return c;
  }

  function render(t, box) {
    if (!t.fields) { box.append(mk("p", "pdt-side-empty", T("Đang đọc form…"))); return; }
    if (!t.fields.length) { box.append(mk("p", "pdt-side-empty", t.fields.err ? T("Không đọc được form: {msg}", { msg: t.fields.err }) : T("File này không có form (AcroForm) để điền."))); return; }
    const list = mk("div", "pdt-flds");
    for (const f of t.fields) {
      const row = mk("div", "pdt-fld" + (Object.hasOwn(t.form, f.name) ? " on" : "")), at = t.pages.findIndex(p => p.s === 0 && p.i === f.page);
      const name = mk("button", "pdt-fld-name", f.name, { type: "button" });
      name.title = at < 0 ? T("Trang của ô này đã bị xoá — khi lưu ô này không còn.") : T("Trang {n} — bấm để tới trang", { n: at + 1 });
      name.onclick = () => { if (at >= 0) PdfSide.go(t, at); };
      row.append(name, control(t, f), ...(f.readOnly ? [mk("i", "pdt-mn", T("(chỉ đọc)"))] : []));
      list.append(row);
    }
    const flat = mk("input", "", null, { type: "checkbox", checked: !!t.flatten }), flatL = mk("label", "sj-opt");
    flat.onchange = () => { t.flatten = flat.checked; PdfEdit.remember(t); };
    flatL.append(flat, " " + T("Flatten khi lưu (gộp form vào trang — không sửa được nữa)"));
    const reset = button(T("↺ Bỏ thay đổi form"), () => {
      for (const f of t.fields) if (Object.hasOwn(t.form, f.name)) PdfDocState.setField(t, f, f.value);
      PdfEdit.remember(t);
      PdfView.paint(t, true);
    });
    reset.className = "fi-nav";
    reset.disabled = !Object.keys(t.form).length;
    const foot = mk("div", "pdt-side-foot");
    foot.append(flatL, reset);
    box.append(list, foot);
  }
  return { render };
})();
