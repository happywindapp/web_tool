// 📕 PDF many-files output (split, extracted pictures, pages as pictures): 1 ZIP · the file's folder (one Ctrl+Z in the Explorer) · another folder.
const PdfOut = (() => {
  const { mk } = PowerUi;
  const LABELS = { zip: "1 file ZIP (tải xuống / chọn nơi lưu)", here: "Ghi vào folder của file (Ctrl+Z trong Explorer để bỏ)", pick: "Ghi vào folder khác…" };

  // Radios for the choices that work here (dir: the file's writable folder node, or null) → { rows, value() }.
  function choices(group, dir, saved) {
    const list = ["zip", ...(dir ? ["here"] : []), ...(LocalFs.canDir ? ["pick"] : [])].map(v => mk("input", "", null, { type: "radio", name: group, value: v, checked: v === saved }));
    if (!list.some(r => r.checked)) list[0].checked = true;
    const rows = list.map(r => { const l = mk("label", "sj-opt"); l.append(r, " " + T(LABELS[r.value])); return l; });
    return { rows, value: () => list.find(r => r.checked).value };
  }

  // Pickers first: they need the click's user activation, which is gone after a long job. → { out, dir, zip } or null (cancelled).
  async function target(out, dir, zipName) {
    const to = { out, dir: out === "here" ? dir : out === "pick" ? await LocalFs.pickDirectory() : null, zip: out === "zip" ? await LocalFs.saveTarget(zipName) : null };
    return to.dir || to.zip ? to : null;
  }

  // Files into dir (a folder node with a handle); none may exist already; a failure removes what was written. → handles.
  async function writeAll(dir, names, outs) {
    await LocalFs.writable(dir.handle);
    const taken = [];
    for (const n of names) if (await LocalFs.exists(dir.handle, n)) taken.push(n);
    if (taken.length) throw new Error(T("Đã có {n} file cùng tên trong folder ({names}) — đổi tên / xoá trước rồi chạy lại.", { n: taken.length, names: taken.slice(0, 3).join(", ") }));
    const made = [];
    try { for (const [k, n] of names.entries()) { const h = await dir.handle.getFileHandle(n, { create: true }); made.push(h); await LocalFs.writeHandle(h, outs[k]); } }
    catch (e) {
      const left = [];
      for (const h of made) await dir.handle.removeEntry(h.name).catch(() => left.push(h.name));
      if (left.length) e.message += " " + T("Không xoá được file ghi dở: {names}", { names: left.join(", ") });
      throw e;
    }
    return made;
  }

  // One Explorer Ctrl+Z step for the file handles just made in dir. → "" or a warning sentence.
  function undoStep(dir, made, undo) {
    try { ExplorerDisk.reload(dir); ExplorerUndo.created(undo, made.map(h => ({ handle: h, parent: dir.handle, path: dir.path }))); return ""; }
    catch (e) { console.warn("One Editor PDF undo step:", e); return T("Không ghi được bước hoàn tác: {msg}", { msg: e.message }); }
  }

  // Writes names[k] ← datas[k] to the target; undo: Explorer step label for "here". → { where (for the status line), warn ("" or a sentence to add) }.
  async function write(to, names, datas, undo) {
    if (to.zip) {
      await LocalFs.writeTarget(to.zip, await Zip.create(names.map((name, k) => ({ name, data: datas[k] }))));
      return { where: to.zip.name, warn: "" };
    }
    const made = await writeAll(to.dir, names, datas);
    return { where: T("folder “{name}”", { name: to.dir.name }), warn: to.out === "here" ? undoStep(to.dir, made, undo) : "" };
  }

  return { choices, target, write, writeAll, undoStep };
})();
