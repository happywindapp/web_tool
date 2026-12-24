// Interactive 3-way Diff / Merge dialog: pick Base / Ours / Theirs from any open tab (or editable text), resolve conflicts per hunk, preview merged output, open as a new tab or copy.
const ThreeWayMerge = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function open() {
    const docs = Docs.list().filter(d => !Docs.isList(d) && d.kind !== "clone");
    const dlg = el("dialog", "qp twm-dlg");
    dlg.setAttribute("aria-label", T("So sánh / Merge 3 chiều"));

    const head = el("div", "menu-head", T("So sánh / Merge 3 chiều (Base · Ours · Theirs)"));
    const pickBar = el("div", "twm-picks");
    const mkSel = (label, idx) => {
      const w = el("label", "mr-field"), s = el("select", "");
      for (const d of docs) s.append(new Option(TabStrip.ICON[d.kind] + " " + d.name, d.id));
      if (docs[idx]) s.value = docs[idx].id;
      w.append(el("span", "", T(label)), s);
      return { w, s };
    };
    const pBase = mkSel("Base (Gốc)", 0), pOurs = mkSel("Ours (Trái)", 1), pTheirs = mkSel("Theirs (Phải)", 2);
    const runB = el("button", "main", T("⇄ So sánh 3 chiều"));
    const allOursB = el("button", "", T("Lấy hết Trái")), allTheirsB = el("button", "", T("Lấy hết Phải"));
    const copyB = el("button", "", T("⧉ Chép kết quả")), openB = el("button", "", T("⇢ Mở thành tab"));
    const closeB = el("button", "", T("Đóng"));
    pickBar.append(pBase.w, pOurs.w, pTheirs.w, runB);

    const status = el("div", "sql-info"), body = el("div", "twm-body"), out = el("textarea", "sql-box twm-out", null, { readOnly: true, rows: 8, spellcheck: false });
    const acts = el("div", "pw-acts");
    acts.append(allOursB, allTheirsB, copyB, openB, closeB);
    dlg.append(head, pickBar, status, body, el("div", "rp-none", T("Kết quả merge xem trước:")), out, acts);
    document.body.append(dlg);

    let res = null;
    const nameOf = s => Docs.get(s.value)?.name || "?";
    const textOf = s => { const d = Docs.get(s.value); return d ? Docs.text(d) : ""; };

    function updateOut() {
      if (!res) return;
      out.value = ThreeWayPure.render(res.hunks, { ours: nameOf(pOurs.s), theirs: nameOf(pTheirs.s) });
      const left = res.hunks.filter(h => h.pick === "conflict").length;
      status.textContent = left ? T("⚠ Còn {n} conflict chưa chọn cách gộp.", { n: left }) : T("✔ Không còn conflict — sẵn sàng mở thành tab.");
    }

    function drawHunks() {
      body.replaceChildren();
      if (!res) return;
      for (const h of res.hunks) {
        if (h.kind === "eq") {
          const pre = el("pre", "twm-eq", h.base.length > 6 ? h.base.slice(0, 2).join("\n") + "\n  … (" + (h.base.length - 4) + " lines) …\n" + h.base.slice(-2).join("\n") : h.base.join("\n"));
          body.append(pre);
          continue;
        }
        const box = el("div", "twm-hunk twm-" + h.kind);
        const hbar = el("div", "twm-hbar");
        const tag = h.kind === "conflict" ? "CONFLICT" : h.kind === "ours" ? "OURS" : h.kind === "theirs" ? "THEIRS" : "BOTH SAME";
        hbar.append(el("b", "", tag));
        const pick = (mode, label) => {
          const b = el("button", "twm-pbtn" + (h.pick === mode ? " on" : ""), T(label));
          b.type = "button";
          b.onclick = () => { h.pick = mode; drawHunks(); updateOut(); };
          return b;
        };
        hbar.append(pick("ours", "← Trái"), pick("theirs", "→ Phải"), pick("both", "⇄ Cả hai"), pick("base", "↺ Base"));
        const cols = el("div", "twm-cols");
        cols.append(el("pre", "twm-col", h.ours.join("\n")), el("pre", "twm-col twm-base", h.base.join("\n")), el("pre", "twm-col", h.theirs.join("\n")));
        box.append(hbar, cols);
        body.append(box);
      }
      updateOut();
    }

    function compute() {
      res = ThreeWayPure.merge(textOf(pBase.s), textOf(pOurs.s), textOf(pTheirs.s), (a, b) => SeqDiff.diff(a, b, 3000));
      drawHunks();
    }

    runB.onclick = compute;
    allOursB.onclick = () => { if (!res) return; res.hunks.forEach(h => { if (h.kind === "conflict") h.pick = "ours"; }); drawHunks(); };
    allTheirsB.onclick = () => { if (!res) return; res.hunks.forEach(h => { if (h.kind === "conflict") h.pick = "theirs"; }); drawHunks(); };
    copyB.onclick = () => Dom.copy(out.value).then(ok => ok && StatusBar.msg(T("✔ Đã chép kết quả merge."), "good"));
    openB.onclick = () => {
      const d = Docs.create({ kind: "temp", name: "merged.txt", text: out.value + "\n" });
      Views.open(d, Views.focused, true);
      dlg.close();
      StatusBar.msg(T("✔ Đã mở kết quả merge 3 chiều thành tab mới."), "good");
    };
    closeB.onclick = () => dlg.close();
    dlg.addEventListener("close", () => dlg.remove());

    dlg.showModal();
    if (docs.length >= 2) compute();
  }

  return { open };
})();
