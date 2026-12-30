// Recipe over many files, pure (node test): output names, picks for the preview, ZIP parts, the report. Results are kept per input index, so a retry replaces only its own row.
const RecipeBatch = (() => {
  const LIMITS = { files: 5000, fileBytes: 10 * 1024 * 1024, zipBytes: 100 * 1024 * 1024, zipFiles: 5000, totalBytes: 500 * 1024 * 1024 };

  // A path inside a ZIP: relative, no "..", no drive or root, names Windows accepts.
  function safePath(path) {
    const parts = String(path).replace(/^[A-Za-z]:/, "").split(/[\\/]+/).filter(p => p && p !== "." && p !== "..");
    return parts.map((p, i) => TemplateFill.safeName(p, i + 1)).join("/") || "file";
  }
  const withExt = (path, ext) => { const e = String(ext || "").replace(/[^A-Za-z0-9.]/g, "").replace(/^\.+/, ""), slash = path.lastIndexOf("/"), dot = path.lastIndexOf("."); return !e ? path : (dot > slash + 1 ? path.slice(0, dot) : path) + "." + e; };
  // Same name twice (letter case does not count) ⇒ " (2)" before the extension; used is shared by all parts.
  function free(path, used) {
    const slash = path.lastIndexOf("/"), dot = path.lastIndexOf("."), at = dot > slash + 1 ? dot : path.length;
    let name = path;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = path.slice(0, at) + " (" + k + ")" + path.slice(at);
    used.add(name.toLowerCase());
    return name;
  }

  // First, middle and largest usable file.
  function samples(items) {
    const ok = items.filter(x => x.size <= LIMITS.fileBytes);
    return ok.length < 4 ? ok : [...new Set([ok[0], ok.reduce((a, b) => b.size > a.size ? b : a), ok[ok.length >> 1], ok[ok.length - 1]])].slice(0, 3);
  }

  // Quoted from the first mark to the last one of a line; an opening mark with no partner hides the rest.
  const quoted = s => s.replace(/["“”].*["“”]|(?<![\p{L}])'.*'/gu, "“…”").replace(/(?:["“]|(?<![\p{L}])')[^…\n]{2,}$/gmu, "“…”");
  // Reasons go into a report people share: quoted pieces of the data are cut, known sensitive shapes masked.
  const reason = s => (typeof DataMasking === "undefined" || DataMasking.on() ? SmartAnonPure.anonymize(quoted(String(s))).text : String(s)).replace(/\s+/g, " ").slice(0, 300);

  // items: [{ path, size }], results: [{ ok, bytes, step, error } | undefined] → { parts: [[{ index, name }]], report: csv text, ok, failed }. The report is a file of every part's ZIP.
  function pack(items, results, ext) {
    const used = new Set(["_report.csv"]), parts = [], names = [];
    let part = null, size = 0;
    items.forEach((x, i) => {
      const r = results[i];
      if (!r?.ok) return;
      names[i] = free(withExt(safePath(x.path), ext), used);
      if (!part || size + r.bytes > LIMITS.zipBytes || part.length >= LIMITS.zipFiles) { part = []; parts.push(part); size = 0; }
      part.push({ index: i, name: names[i] });
      size += r.bytes;
    });
    const rows = items.map((x, i) => { const r = results[i]; return [x.path, r ? (r.ok ? "ok" : "error") : "not run", names[i] || "", r && !r.ok ? r.step : "", r && !r.ok ? reason(r.error) : "", x.size, r?.ok ? r.bytes : ""]; });
    return { parts, report: CsvSafe.row(["file", "status", "output", "step", "reason", "bytes_in", "bytes_out"]) + rows.map(r => CsvSafe.row(r)).join(""), ok: names.filter(Boolean).length, failed: results.filter(r => r && !r.ok).length };
  }

  return { LIMITS, safePath, withExt, free, samples, reason, pack };
})();
