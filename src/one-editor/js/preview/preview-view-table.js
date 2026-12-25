// Preview body for CSV / TSV / JSON: QuickTable model with direct cell/header editing and add/delete row & column synced back to View 1.
const PvTable = {
  create(p) {
    const mk = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});
    const v = { el: mk("div", "pv-table"), tools: [], last: null, editing: true, sel: null, activeInput: null };
    const outDoc = () => Docs.get(p.doc);
    const srcDoc = () => TwoWaySync.sourceOf(outDoc());
    const hasIndex = d => d && (d.shape === "rows" || d.shape === "objects" || d.shape === "values");
    const canEdit = () => v.editing && TwoWaySync.editableSource(srcDoc());

    const btn = (fn, cls = "") => Object.assign(mk("button", cls), { type: "button", onclick: fn });
    const editBtn = btn(() => {
      if (!v.editing && !TwoWaySync.editableSource(srcDoc())) { StatusBar.msg(T("Tab nguồn đang chỉ đọc — không sửa ở View 2 được."), "warn"); return; }
      v.editing = !v.editing;
      syncTools();
    }, "pv-edit-btn");
    const addRowBtn = btn(() => runOp({ type: "addRow", row: v.sel?.row }));
    const delRowBtn = btn(() => { if (v.sel && v.sel.row >= 0) runOp({ type: "delRow", row: v.sel.row }); else StatusBar.msg(T("Chọn một ô trước để xoá dòng."), "warn"); });
    const addColBtn = btn(() => {
      const name = prompt(T("Tên cột mới:"), "col" + ((v.last?.totalCols || 0) + 1));
      if (name !== null) runOp({ type: "addCol", name });
    });
    const delColBtn = btn(() => { if (v.sel && v.sel.col >= 0) runOp({ type: "delCol", col: v.sel.col }); else StatusBar.msg(T("Chọn một ô trước để xoá cột."), "warn"); });
    const xlsxBtn = btn(() => { const s = srcDoc(); if (s) PowerTools.use(() => XlsxOut.tab(s)); else StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); });
    v.tools = [editBtn, addRowBtn, delRowBtn, addColBtn, delColBtn, xlsxBtn];

    function syncTools() {
      const on = canEdit(), sh = v.last?.shape;
      const rowOps = on && sh && sh !== "value";
      const colOps = on && (sh === "rows" || sh === "objects");
      editBtn.textContent = v.editing ? T("✎ Đang sửa") : T("✎ Sửa");
      editBtn.setAttribute("aria-pressed", String(on));
      editBtn.classList.toggle("on", on);
      addRowBtn.hidden = delRowBtn.hidden = !rowOps;
      addColBtn.hidden = delColBtn.hidden = !colOps;
      v.el.classList.toggle("pv-editable", on);
    }

    function runOp(op) {
      const out = outDoc(), src = srcDoc();
      if (!out || !src || !v.last) return false;
      try {
        const next = TableEditPure.apply(Docs.text(src), Docs.effectiveLang(src), v.last.shape, op);
        if (next == null) { StatusBar.msg(T("Không áp được thay đổi này vào nguồn (tên cột trùng / rỗng, dòng không phải object, hoặc dòng trống ở CSV 1 cột)."), "warn"); return false; }
        const inlineOnly = op.type === "cell" || op.type === "header";
        const st = v.el.scrollTop, sl = v.el.scrollLeft;
        const ok = TwoWaySync.pushFromOutput(out, next, { skipSelf: true });
        if (ok && !inlineOnly) {
          OutputLink.run(src, out.link.op, true).then(() => { requestAnimationFrame(() => { v.el.scrollTop = st; v.el.scrollLeft = sl; }); });
        }
        return ok;
      } catch (e) {
        StatusBar.msg(T("Không cập nhật được bảng: {msg}", { msg: e.message }), "bad");
        return false;
      }
    }

    function selectCell(td, rowIdx, colIdx) {
      v.el.querySelector(".pv-cell-sel")?.classList.remove("pv-cell-sel");
      td.classList.add("pv-cell-sel");
      v.sel = { row: rowIdx, col: colIdx };
    }

    function startEdit(cellEl, rowIdx, colIdx, isHeader) {
      if (!canEdit() || v.activeInput) return;
      const src = srcDoc();
      if (!src || !v.last) return;
      let initial = cellEl.textContent;
      try { initial = TableEditPure.readCell(Docs.text(src), Docs.effectiveLang(src), v.last.shape, isHeader ? -1 : rowIdx, colIdx); } catch { /* fallback to visible text */ }
      const input = mk("input", "pv-cell-in");
      input.type = "text";
      input.value = initial;
      const oldText = cellEl.textContent, srcAt = Docs.text(src);
      cellEl.textContent = "";
      cellEl.classList.add("pv-cell-editing");
      cellEl.append(input);
      v.activeInput = input;
      input.focus();
      input.select();

      let done = false;
      const finish = (commit, moveDir = 0) => {
        if (done) return;
        done = true;
        v.activeInput = null;
        cellEl.classList.remove("pv-cell-editing");
        const val = input.value;
        // Row / column indexes belong to the source seen at open; a View 1 edit since then would land on the wrong cell.
        if (commit && val !== initial && (!srcDoc() || Docs.text(srcDoc()) !== srcAt)) { commit = false; StatusBar.msg(T("Nguồn ở View 1 vừa đổi trong lúc sửa — thay đổi chưa được áp, hãy sửa lại."), "warn"); }
        cellEl.textContent = commit ? val : oldText;
        if (commit && val !== initial && !runOp(isHeader ? { type: "header", col: colIdx, value: val } : { type: "cell", row: rowIdx, col: colIdx, value: val })) cellEl.textContent = oldText;
        if (moveDir && !isHeader) {
          const nextCol = colIdx + moveDir, dataCols = v.last.cols.length - (hasIndex(v.last) ? 1 : 0);
          let nr = rowIdx, nc = nextCol;
          if (nc >= dataCols) { nc = 0; nr++; } else if (nc < 0) { nc = dataCols - 1; nr--; }
          setTimeout(() => {
            const target = v.el.querySelector(`td[data-r="${nr}"][data-c="${nc}"]`);
            if (target) { selectCell(target, nr, nc); startEdit(target, nr, nc, false); }
          }, 40);
        }
      };
      input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); finish(true); }
        else if (e.key === "Escape") { e.preventDefault(); finish(false); }
        else if (e.key === "Tab") { e.preventDefault(); finish(true, e.shiftKey ? -1 : 1); }
      });
      input.addEventListener("blur", () => finish(true));
    }

    v.labels = () => {
      const d = v.last;
      if (d) p.type.textContent = T("Bảng · {rows} dòng × {cols} cột", { rows: d.total, cols: d.totalCols });
      editBtn.title = T("Bật / tắt sửa trực tiếp ô bảng ở View 2 — bấm vào ô để sửa, nhấp đúp tiêu đề cột để đổi tên, Tab nhảy ô");
      xlsxBtn.textContent = "⬇ XLSX"; xlsxBtn.title = T("Tải thành file Excel: 007 và số dài giữ nguyên, không có công thức");
      addRowBtn.textContent = T("+ Dòng"); addRowBtn.title = T("Thêm dòng mới vào bảng");
      delRowBtn.textContent = T("− Dòng"); delRowBtn.title = T("Xoá dòng đang chọn");
      addColBtn.textContent = T("+ Cột"); addColBtn.title = T("Thêm cột mới vào bảng");
      delColBtn.textContent = T("− Cột"); delColBtn.title = T("Xoá cột đang chọn");
      syncTools();
    };

    v.show = d => {
      v.activeInput = null;
      if (d.empty) { v.last = null; v.el.replaceChildren(); syncTools(); return false; }
      const idxCol = hasIndex(d), canRenameHeader = d.shape === "rows" || d.shape === "objects";
      const table = mk("table"), head = mk("thead"), body = mk("tbody");
      const htr = mk("tr");
      d.cols.forEach((c, ci) => {
        const th = mk("th", "", c);
        if (!idxCol || ci > 0) {
          const dataCol = idxCol ? ci - 1 : ci;
          th.dataset.c = dataCol;
          if (canRenameHeader) th.ondblclick = () => startEdit(th, -1, dataCol, true);
        }
        htr.append(th);
      });
      head.append(htr);
      d.rows.forEach((r, ri) => {
        const tr = mk("tr");
        r.forEach((c, ci) => {
          const td = mk("td", "", c);
          if (!idxCol || ci > 0) {
            const dataCol = idxCol ? ci - 1 : ci;
            td.dataset.r = ri; td.dataset.c = dataCol;
            td.onclick = () => { selectCell(td, ri, dataCol); if (canEdit()) startEdit(td, ri, dataCol, false); };
          } else {
            td.onclick = () => { selectCell(td, ri, 0); };
          }
          tr.append(td);
        });
        body.append(tr);
      });
      table.append(head, body);
      v.el.replaceChildren(table);
      v.last = d;
      v.labels();
      return true;
    };
    return v;
  },
};
