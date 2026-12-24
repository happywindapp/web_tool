// Multi-Rename dialog (Total Commander Ctrl+M style): live preview old → new, mask [N]/[E]/[C]/[D]/[P], find/replace (regex), case/slug, clash guard, two-phase rename in one Ctrl+Z step.
const MultiRename = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const CASE_MODES = [["none", "Giữ nguyên"], ["lower", "chữ thường"], ["upper", "CHỮ HOA"], ["title", "Title Case"], ["snake", "snake_case"], ["kebab", "kebab-case"], ["slug", "slug-khong-dau"]];
  const ERR_MSG = { regex: "Regex lỗi", empty: "Tên trống / không hợp lệ", invalid: "Ký tự cấm", duplicate: "Trùng tên trong lô", exists: "Đã tồn tại trên đĩa" };

  async function open(nodes) {
    const list = [].concat(nodes).filter(n => n && ExplorerOps.writableNode(n) && n.parent);
    if (!list.length) { StatusBar.msg(T("Chọn ít nhất 1 file / folder có quyền ghi trong Explorer."), "warn"); return; }
    const parent = list[0].parent;
    if (list.some(n => n.parent !== parent)) { StatusBar.msg(T("Chỉ đổi tên hàng loạt các mục trong cùng 1 folder."), "warn"); return; }

    const items = await Promise.all(list.map(async n => {
      let modified = n.modified || 0;
      if (!n.dir && n.handle && !modified) { try { modified = (await n.handle.getFile()).lastModified; } catch {} }
      return { node: n, name: n.name, dir: !!n.dir, modified, parentName: parent.name || "" };
    }));
    let existing = new Set();
    try { existing = new Set((await parent.list()).map(c => c.name)); } catch {}

    const dlg = el("dialog", "qp mr-dlg");
    dlg.setAttribute("aria-label", T("Đổi tên hàng loạt"));
    const title = el("div", "menu-head", T("Đổi tên hàng loạt ({n} mục)", { n: items.length }));
    const field = (label, ctrl) => { const w = el("label", "mr-field"); w.append(el("span", "", T(label)), ctrl); return w; };
    const inp = (val, ph = "", type = "text") => Object.assign(el("input", ""), { type, value: val, placeholder: ph, spellcheck: false });
    const sel = (opts, def) => {
      const s = el("select", "");
      for (const [v, l] of opts) s.append(new Option(T(l), v));
      s.value = def;
      return s;
    };

    const maskI = inp("[N]", "[N]"), extI = inp("[E]", "[E]"), pfxI = inp("", T("Tiền tố")), sfxI = inp("", T("Hậu tố"));
    const findI = inp("", T("Tìm chuỗi / regex")), repI = inp("", T("Thay bằng"));
    const rxC = Object.assign(el("input", ""), { type: "checkbox" }), mcC = Object.assign(el("input", ""), { type: "checkbox" }), ieC = Object.assign(el("input", ""), { type: "checkbox" });
    const startI = inp("1", "1", "number"), stepI = inp("1", "1", "number"), digI = inp("3", "3", "number");
    const nameCase = sel(CASE_MODES, "none"), extCase = sel(CASE_MODES, "none");

    const grid = el("div", "mr-grid");
    const chks = el("div", "mr-chks");
    const chk = (c, l) => { const lb = el("label", "chk"); lb.append(c, " " + T(l)); return lb; };
    chks.append(chk(rxC, "Regex"), chk(mcC, "Phân biệt hoa / thường"), chk(ieC, "Gồm đuôi file"));
    const cnt = el("div", "mr-cnt");
    cnt.append(field("Số đầu", startI), field("Bước", stepI), field("Chữ số", digI));
    grid.append(
      field("Mẫu tên", maskI), field("Mẫu đuôi", extI),
      field("Tiền tố", pfxI), field("Hậu tố", sfxI),
      field("Tìm", findI), field("Thay", repI),
      chks, cnt,
      field("Kiểu chữ tên", nameCase), field("Kiểu chữ đuôi", extCase),
    );
    const hint = el("div", "muted mr-hint", T("Biến: [N] tên gốc · [E] đuôi · [C] số đếm · [D] ngày sửa YYYYMMDD · [P] folder cha"));
    const preview = el("div", "mr-preview"), status = el("div", "mr-status");
    const okB = el("button", "main", T("Đổi tên")), cancelB = el("button", "", T("Huỷ"));
    const acts = el("div", "pw-acts");
    acts.append(okB, cancelB);
    dlg.append(title, grid, hint, preview, status, acts);
    document.body.append(dlg);

    let lastPlan = null;
    function refresh() {
      lastPlan = MultiRenamePure.plan(items, {
        mask: maskI.value, extMask: extI.value, prefix: pfxI.value, suffix: sfxI.value,
        find: findI.value, replace: repI.value, regex: rxC.checked, matchCase: mcC.checked, includeExt: ieC.checked,
        start: startI.value, step: stepI.value, digits: digI.value, nameCase: nameCase.value, extCase: extCase.value,
      }, existing);
      const tb = el("table", "rx-tab mr-tab"), hr = el("tr");
      hr.append(el("th", "", T("Tên cũ")), el("th", "", T("Tên mới")), el("th", "", T("Trạng thái")));
      tb.append(hr);
      for (const r of lastPlan.rows.slice(0, 300)) {
        const tr = el("tr", r.error ? "mr-err" : r.changed ? "mr-chg" : "");
        tr.append(el("td", "", r.from), el("td", "", r.to), el("td", "", r.error ? "✖ " + T(ERR_MSG[r.error] || r.error) : r.changed ? "→" : "—"));
        tb.append(tr);
      }
      preview.replaceChildren(tb);
      if (lastPlan.rxError) status.textContent = "✖ " + lastPlan.rxError;
      else if (lastPlan.hasError) status.textContent = "✖ " + T("Còn tên lỗi hoặc trùng — hãy sửa trước khi đổi tên.");
      else status.textContent = T("Sẽ đổi tên {c} / {t} mục.", { c: lastPlan.changedCount, t: items.length });
      okB.disabled = lastPlan.hasError || !lastPlan.changedCount;
    }

    for (const c of [maskI, extI, pfxI, sfxI, findI, repI, rxC, mcC, ieC, startI, stepI, digI, nameCase, extCase]) {
      c.addEventListener("input", refresh);
      c.addEventListener("change", refresh);
    }

    cancelB.onclick = () => dlg.close();
    dlg.addEventListener("close", () => dlg.remove());
    okB.onclick = async () => {
      if (!lastPlan || lastPlan.hasError || !lastPlan.changedCount) return;
      okB.disabled = true;
      const done = [];
      try {
        await LocalFs.writable(parent.handle);
        for (const s of lastPlan.steps) {
          const it = items[s.index];
          const ok = await ExplorerDisk.renameTo(it.node, s.to);
          if (!ok) throw new Error(T("Không đổi tên được “{name}”", { name: s.from }));
          done.push({ index: s.index, from: s.from, to: s.to });
        }
        const finalCount = lastPlan.changedCount;
        const undoSteps = done.slice().reverse().map(d => ({ node: items[d.index].node, backTo: d.from }));
        ExplorerUndo.push(T("Đổi tên hàng loạt ({n} mục)", { n: finalCount }), async () => {
          for (const u of undoSteps) {
            if (!await ExplorerDisk.renameTo(ExplorerUndo.like(u.node.handle, parent.handle, parent.path), u.backTo)) throw ExplorerUndo.shown();
          }
        });
        ExplorerDisk.reload(parent);
        StatusBar.msg(T("✔ Đã đổi tên {n} mục (Ctrl+Z để hoàn tác).", { n: finalCount }), "good");
        dlg.close();
      } catch (e) {
        StatusBar.msg(T("Đổi tên hàng loạt lỗi: {msg}", { msg: e.message }), "bad");
        okB.disabled = false;
      }
    };

    dlg.showModal();
    refresh();
    findI.focus();
  }

  return { open };
})();
