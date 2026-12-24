// Interactive 3-way Diff / Merge dialog: pick Base / Ours / Theirs from any open tab (or editable text), resolve conflicts per hunk, preview merged output, open as a new tab or copy.
const ThreeWayMerge = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // One stretch of the merge: unchanged lines folded, or a box with the pick buttons and ours / base / theirs side by side. onPick(mode) after a choice.
  function hunkEl(h, onPick, labels = { ours: "← Trái", theirs: "→ Phải" }) {
    if (h.kind === "eq") return el("pre", "twm-eq", h.base.length > 6 ? h.base.slice(0, 2).join("\n") + "\n  … (" + T("{n} dòng giống nhau", { n: I18n.num(h.base.length - 4) }) + ") …\n" + h.base.slice(-2).join("\n") : h.base.join("\n"));
    const box = el("div", "twm-hunk twm-" + h.kind), hbar = el("div", "twm-hbar"), cols = el("div", "twm-cols");
    hbar.append(el("b", "", h.kind === "conflict" ? "CONFLICT" : h.kind === "ours" ? "OURS" : h.kind === "theirs" ? "THEIRS" : "BOTH SAME"));
    const btns = [["ours", labels.ours], ["theirs", labels.theirs], ["both", "⇄ Cả hai"], ["base", "↺ Base"]].map(([mode, label]) => {
      const b = el("button", "twm-pbtn", T(label));
      b.type = "button";
      b.onclick = () => { h.pick = mode; mark(); onPick(mode); };
      return [mode, b];
    });
    const mark = () => btns.forEach(([mode, b]) => { b.classList.toggle("on", h.pick === mode); b.setAttribute("aria-pressed", String(h.pick === mode)); });
    mark();
    // A rewritten file is one huge stretch: only its start is drawn, the merge itself uses every line.
    const cut = list => list.length > 400 ? list.slice(0, 400).join("\n") + "\n… (+" + I18n.num(list.length - 400) + ")" : list.join("\n");
    cols.append(el("pre", "twm-col", cut(h.ours)), el("pre", "twm-col twm-base", cut(h.base)), el("pre", "twm-col", cut(h.theirs)));
    hbar.append(...btns.map(b => b[1]));
    box.append(hbar, cols);
    return box;
  }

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
      body.append(...res.hunks.map(h => hunkEl(h, updateOut)));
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
      const d = Docs.create({ kind: "temp", name: "merged.txt", text: out.value });
      Views.open(d, Views.focused, true);
      dlg.close();
      StatusBar.msg(T("✔ Đã mở kết quả merge 3 chiều thành tab mới."), "good");
    };
    closeB.onclick = () => dlg.close();
    dlg.addEventListener("close", () => dlg.remove());

    dlg.showModal();
    if (docs.length >= 2) compute();
  }

  return { open, hunkEl };
})();
