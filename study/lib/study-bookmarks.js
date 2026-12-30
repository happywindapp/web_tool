// Đánh dấu câu hỏi + ghi chú dùng chung xuyên 11 đề ở study.hub.bookmarks = { <qHash>: { at, note, slug } }; tự gộp key cũ study.<slug>.bookmarks.
const StudyBookmarks = (() => {
  if (typeof document !== "undefined" && document.head) {
    document.head.append(Object.assign(document.createElement("style"), { textContent: "@media print { .bm-btn { display: none !important; } }" }));
  }
  const HUB_KEY = "study.hub.bookmarks";
  const LEGACY_RE = /^study\.([a-z0-9-]+)\.bookmarks$/;
  const key = slug => `study.${slug}.bookmarks`;

  function parseObj(k) {
    try {
      const o = JSON.parse(localStorage.getItem(k));
      return o && typeof o === "object" && !Array.isArray(o) ? o : null;
    } catch { return null; }
  }

  function writeAll(map) {
    if (Object.keys(map).length) return StudyProgress.writeRaw(HUB_KEY, map);
    try { localStorage.removeItem(HUB_KEY); return true; } catch { return false; }
  }

  function mergeEntry(prev, next) {
    if (!prev) return next;
    const pNote = String(prev.note || "").trim(), nNote = String(next.note || "").trim();
    const note = pNote && nNote ? (next.at > prev.at ? nNote : pNote) : (nNote || pNote);
    return { at: Math.max(Number(prev.at) || 0, Number(next.at) || 0), note: note.slice(0, 1000), slug: (next.at >= prev.at ? next.slug : prev.slug) || prev.slug || next.slug || "" };
  }

  // Gộp mọi key cũ study.<slug>.bookmarks vào kho chung study.hub.bookmarks; chỉ xóa key cũ sau khi ghi kho chung thành công.
  function migrateLegacy() {
    const legacyKeys = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || "";
        const m = LEGACY_RE.exec(k);
        if (m && m[1] !== "hub") legacyKeys.push([k, m[1]]);
      }
    } catch { return false; }
    if (!legacyKeys.length) return false;
    const hub = parseObj(HUB_KEY) || {};
    for (const [k, slug] of legacyKeys) {
      const old = parseObj(k);
      if (!old) continue;
      for (const [qh, v] of Object.entries(old)) {
        if (!v || typeof v !== "object") continue;
        hub[qh] = mergeEntry(hub[qh], { at: Number(v.at) || 0, note: String(v.note || "").slice(0, 1000), slug });
      }
    }
    if (!writeAll(hub)) return false;
    for (const [k] of legacyKeys) try { localStorage.removeItem(k); } catch { /* ignore */ }
    return true;
  }

  function readAll() {
    migrateLegacy();
    return parseObj(HUB_KEY) || {};
  }

  function read(slug, inBank) {
    const all = readAll();
    if (!slug) return all;
    const out = {};
    for (const [k, v] of Object.entries(all)) {
      if (typeof inBank === "function" ? inBank(k) : (!v.slug || v.slug === slug)) out[k] = v;
    }
    return out;
  }

  const count = (slug, inBank) => Object.keys(read(slug, inBank)).length;
  const countAll = () => Object.keys(readAll()).length;

  // Trả về trạng thái mới, null nếu không ghi được.
  function toggle(slug, q) {
    const map = readAll(), k = StudyProgress.qHash(q);
    if (map[k]) delete map[k]; else map[k] = { at: Date.now(), note: "", slug: slug || "" };
    return writeAll(map) ? Boolean(map[k]) : null;
  }

  function setNote(slug, k, note) {
    const map = readAll();
    if (!map[k]) return false;
    map[k].note = String(note || "").slice(0, 1000);
    if (slug && !map[k].slug) map[k].slug = slug;
    return writeAll(map);
  }

  function remove(_slug, k) {
    const map = readAll();
    delete map[k];
    return writeAll(map);
  }

  function button(slug, q) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "sm bm-btn";
    const paint = on => {
      b.textContent = on ? "★ Đã lưu" : "☆ Lưu câu này";
      b.setAttribute("aria-pressed", String(on));
      b.title = on ? "Bỏ đánh dấu câu này" : "Lưu câu này vào danh sách Câu đã đánh dấu (dùng chung mọi môn)";
    };
    paint(Boolean(readAll()[StudyProgress.qHash(q)]));
    b.addEventListener("click", () => {
      const on = toggle(slug, q);
      if (on === null) { alert("Không lưu được câu này vào trình duyệt (bộ nhớ đầy hoặc bị chặn)."); return; }
      paint(on);
      window.dispatchEvent(new Event("study-bookmark-change"));
    });
    return b;
  }

  return { HUB_KEY, key, readAll, read, count, countAll, migrateLegacy, toggle, setNote, remove, button };
})();
