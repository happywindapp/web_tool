// Shared read-only folder reader (FSA handles + <input webkitdirectory>): permission check, recursive walk, and setTimeout-batched reading with soft caps.
const FinFolderReader = (() => {
  const BATCH = 30, SOFT_FILES = 5000, SOFT_BYTES = 50 * 1024 * 1024;
  const IS_FIN = /\.fin/i, IS_CSV = /\.csv$/i, IS_ZIP = /\.zip$/i;
  const matchFile = (name, tab, opts = {}) => IS_FIN.test(name) || (tab === "ccp" && IS_CSV.test(name)) || (!!opts.includeZip && IS_ZIP.test(name));
  const tick = () => new Promise(r => setTimeout(r, 0));

  // allow: the user's earlier answer for this folder (true/false), so a rescan does not ask again.
  function makeGuard(opts = {}) {
    return { maxFiles: opts.maxFiles || SOFT_FILES, maxBytes: opts.maxBytes || SOFT_BYTES, allow: opts.allow, asked: false, stopped: false };
  }

  function askSoft(g) {
    if (g.asked) return !g.stopped;
    g.asked = true;
    const ok = typeof g.allow === "boolean" ? g.allow : confirm(T("Thư mục vượt ngưỡng {files} file hoặc {mb} MB — tiếp tục đọc? (Huỷ để dùng phần đã đọc.)", {
      files: I18n.num(g.maxFiles),
      mb: I18n.num(Math.round(g.maxBytes / 1048576)),
    }));
    g.allow = ok;
    if (!ok) g.stopped = true;
    return ok;
  }

  async function ensureReadPerm(handle) {
    if (!handle || typeof handle.queryPermission !== "function") return true;
    try {
      let p = await handle.queryPermission({ mode: "read" });
      if (p !== "granted" && typeof handle.requestPermission === "function") p = await handle.requestPermission({ mode: "read" });
      return p === "granted";
    } catch { return true; }
  }

  async function walkHandle(dir, prefix, out, guard, tab, opts = {}) {
    for await (const [name, entry] of dir.entries()) {
      if (guard.stopped) return;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === "directory") await walkHandle(entry, rel, out, guard, tab, opts);
      else if (entry.kind === "file" && matchFile(name, tab, opts)) {
        out.push({ rel, getFile: () => entry.getFile() });
        if (out.length >= guard.maxFiles && !askSoft(guard)) return;
      }
    }
  }

  // Batched reader shared by FSA handles and <input webkitdirectory>, keeping UI responsive via setTimeout.
  async function readBatched(items, name, guard, prevCache, opts = {}) {
    const nextCache = new Map(), files = [], failed = [];
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
    let totalBytes = 0, added = 0, changed = 0;
    for (let i = 0; i < items.length && !guard.stopped; i += BATCH) {
      const slice = items.slice(i, i + BATCH);
      for (const it of slice) {
        const hit = prevCache ? prevCache.get(it.rel) : null;
        if (!prevCache && files.length >= guard.maxFiles && !askSoft(guard)) break;
        try {
          const f = await it.getFile();
          totalBytes += f.size || 0;
          if (totalBytes > guard.maxBytes && !askSoft(guard)) break;
          const same = hit && hit.lastModified === f.lastModified && hit.size === f.size;
          const text = same ? hit.text : FinInput.decodeUtf8(await f.arrayBuffer());
          if (prevCache && !same) { if (hit) changed++; else added++; }
          nextCache.set(it.rel, { lastModified: f.lastModified, size: f.size, text });
          files.push({ name: it.rel, text, lastModified: f.lastModified, size: f.size });
        } catch {
          failed.push(it.rel);
          // Locked while being written: keep the last good copy, or its messages would come back as new.
          if (hit) { nextCache.set(it.rel, hit); files.push({ name: it.rel, text: hit.text, lastModified: hit.lastModified, size: hit.size }); }
        }
      }
      if (onProgress) onProgress(T("Đang đọc thư mục “{name}”… ({done}/{total} file)", { name, done: I18n.num(Math.min(i + slice.length, items.length)), total: I18n.num(items.length) }));
      await tick();
    }
    const removed = prevCache ? [...prevCache.keys()].filter(k => !nextCache.has(k)).length : 0;
    return { files, failed, nextCache, added, changed, removed };
  }

  return { SOFT_FILES, SOFT_BYTES, matchFile, makeGuard, askSoft, ensureReadPerm, walkHandle, readBatched };
})();
