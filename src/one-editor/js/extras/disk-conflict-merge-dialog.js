// File changed on disk while its tab has unsaved edits: 3-way merge of the Base kept by DiskBase, the tab and the disk copy. Every conflict is picked by hand; both sides are checked again before the tab changes; nothing is saved.
const DiskMerge = (() => {
  const { mk, button } = PowerUi;

  // read() → { file, text } of the disk copy now.
  async function open(doc, read) {
    let theirs = await read(), ours = Docs.text(doc), res = null, busy = false;
    const base = DiskBase.get(doc);
    if (base === undefined) throw new Error(DiskBase.why(doc));
    const dlg = mk("dialog", "qp dkm-dlg", null, { "aria-label": T("Hợp nhất với bản trên đĩa") });
    const note = mk("p", "rpv-warn", ""), status = mk("p", "rpv-status", "", { role: "status" }), list = mk("div", "rpv-list dkm-list"), foot = mk("div", "rpv-foot");
    const go = button(T("✔ Đưa kết quả vào tab"), apply), next = button(T("↓ Xung đột kế"), jump);
    const all = side => button(T(side === "ours" ? "Xung đột: lấy hết của tôi" : "Xung đột: lấy hết trên đĩa"), () => { res.hunks.forEach(h => { if (h.kind === "conflict") h.pick = side; }); draw(); });
    const allB = [all("ours"), all("theirs")];
    go.className = "main";
    const heads = mk("div", "twm-cols dkm-heads");
    heads.append(mk("b", "", T("Bản của tôi (tab)")), mk("b", "", T("Bản gốc lúc mở / lưu")), mk("b", "", T("Bản trên đĩa")));
    foot.append(next, ...allB, mk("span", "rpv-hint", T("Chưa lưu: kết quả vào tab bằng 1 lần Ctrl+Z, lưu bằng Ctrl+S.")), go, button(T("Huỷ"), () => dlg.close()));
    dlg.append(mk("b", "", T("Hợp nhất “{name}” với bản trên đĩa", { name: doc.name })), note, status, heads, list, foot);
    note.hidden = true;

    const open = () => res.hunks.filter(h => h.pick === "conflict").length;
    function totals() {
      const n = k => res.hunks.filter(h => h.kind === k).length, left = open();
      status.textContent = T("Tự gộp {ours} vùng của tôi và {theirs} vùng trên đĩa.", { ours: I18n.num(n("ours")), theirs: I18n.num(n("theirs")) })
        + " " + (n("conflict") ? left ? T("Còn {n} / {all} xung đột cần chọn.", { n: I18n.num(left), all: I18n.num(n("conflict")) }) : T("Đã chọn xong {all} xung đột.", { all: I18n.num(n("conflict")) }) : T("Không có xung đột."));
      go.disabled = busy || left > 0;
      next.disabled = !left;
      allB.forEach(b => { b.disabled = !n("conflict"); });
    }
    function draw() {
      list.replaceChildren();
      PowerUi.appendSliced(list, res.hunks, h => Object.assign(ThreeWayMerge.hunkEl(h, totals, { ours: "← Của tôi", theirs: "→ Trên đĩa" }), { hunk: h }), list, 60);
      totals();
    }
    function compute() { res = ThreeWayPure.merge(base, ours, theirs.text, LineDiff.diff); draw(); }
    function jump() {
      const at = [...list.children].find(e => e.hunk?.pick === "conflict");
      if (!at) return;
      at.scrollIntoView({ block: "center" });
      at.querySelector("button").focus();
    }

    async function apply() {
      if (busy || open()) return;
      busy = true;
      totals();
      try {
        const now = await read(), mine = Docs.text(doc), moved = !DiskSync.same(DiskSync.stamp(now.file), DiskSync.stamp(theirs.file)) && now.text !== theirs.text;
        if (!Docs.get(doc.id)) { dlg.close(); return; }
        if (moved || mine !== ours) {
          theirs = now;
          ours = mine;
          note.textContent = moved ? T("⚠ File lại vừa đổi trên đĩa — đã tính lại, hãy xem và chọn lại.") : T("⚠ Nội dung tab vừa đổi — đã tính lại, hãy xem và chọn lại.");
          note.hidden = false;
          busy = false;
          compute();
          return;
        }
        const edits = ThreeWayPure.changes(res.hunks, ours);
        if (edits.length) FindReplace.apply(doc, edits, "input.merge");
        DiskSync.merged(doc, now, ours);
        dlg.close();
        StatusBar.msg(T("✔ Đã hợp nhất “{name}” — chưa lưu: xem lại rồi Ctrl+S, Ctrl+Z để bỏ kết quả gộp.", { name: doc.name }), "good");
      } catch (e) {
        note.textContent = T("Không đọc được “{name}” từ đĩa: {msg}", { name: doc.name, msg: e.message });
        note.hidden = false;
      } finally { busy = false; if (dlg.open) totals(); }
    }

    compute();
    document.body.append(dlg);
    dlg.addEventListener("close", () => dlg.remove());
    dlg.showModal();
    if (open()) jump();
  }

  return { open };
})();
