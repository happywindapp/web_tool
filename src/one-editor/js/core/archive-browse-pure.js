// Pure archive tree builder for browsing .zip / .tar / .tar.gz / .tgz without extracting everything to disk.
const ArchiveTreePure = (() => {
  const ARCHIVE_RE = /\.(zip|tar|tgz|tar\.gz)$/i;

  function normPath(raw) {
    return String(raw || "").replace(/\\/g, "/").replace(/^\/+/, "").split("/")
      .filter(p => p && p !== "." && p !== "..").join("/");
  }

  // entries: [{ name, dir, date, size, skip?, bytes }] → { root: Map<path, { dirs: [], files: [] }>, totalFiles, totalSize, skipped }
  function build(entries) {
    const folders = new Map();
    const ensure = p => {
      if (!folders.has(p)) folders.set(p, { path: p, dirs: new Set(), files: [] });
      return folders.get(p);
    };
    ensure("");
    let totalFiles = 0, totalSize = 0, skipped = 0;
    const seenFiles = new Set();

    for (const it of entries || []) {
      if (it.skip) { skipped++; continue; }
      const p = normPath(it.name);
      if (!p) continue;
      const parts = p.split("/");
      let cur = "";
      for (let i = 0; i < parts.length - (it.dir ? 0 : 1); i++) {
        const next = cur ? cur + "/" + parts[i] : parts[i];
        ensure(cur).dirs.add(next);
        ensure(next);
        cur = next;
      }
      if (it.dir) continue;
      if (seenFiles.has(p)) continue;
      seenFiles.add(p);
      const name = parts.at(-1);
      const size = Number.isFinite(it.size) ? it.size : 0;
      ensure(cur).files.push({ path: p, name, size, date: it.date || null, entry: it });
      totalFiles++;
      totalSize += size;
    }

    const index = new Map();
    for (const [k, v] of folders) {
      const dirs = [...v.dirs].sort((a, b) => a.localeCompare(b)).map(dp => ({ path: dp, name: dp.split("/").at(-1), dir: true }));
      const files = v.files.sort((a, b) => a.name.localeCompare(b.name));
      index.set(k, { path: k, dirs, files });
    }
    return { index, totalFiles, totalSize, skipped };
  }

  function list(tree, folderPath, query = "") {
    const q = String(query || "").trim().toLowerCase();
    if (!q) {
      const f = tree.index.get(folderPath) || { dirs: [], files: [] };
      return [...f.dirs, ...f.files];
    }
    const prefix = folderPath ? folderPath + "/" : "";
    const out = [];
    for (const [k, v] of tree.index) {
      if (prefix && k !== folderPath && !k.startsWith(prefix)) continue;
      for (const f of v.files) if (f.path.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)) out.push(f);
    }
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  const parentOf = p => { const i = String(p || "").lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); };
  const isArchiveName = name => ARCHIVE_RE.test(name || "");

  return { build, list, normPath, parentOf, isArchiveName };
})();
