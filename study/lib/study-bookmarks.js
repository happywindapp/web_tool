// Đánh dấu câu hỏi + ghi chú, lưu theo môn ở study.<slug>.bookmarks = { <qHash>: { at, note } }.
const StudyBookmarks = (() => {
  if (typeof document !== "undefined" && document.head) {
    document.head.append(Object.assign(document.createElement("style"), { textContent: "@media print { .bm-btn { display: none !important; } }" }));
  }
  const key = slug => `study.${slug}.bookmarks`;

  function read(slug) {
    try {
      const o = JSON.parse(localStorage.getItem(key(slug)));
      return o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch { return {}; }
  }

  function write(slug, map) {
    if (Object.keys(map).length) return StudyProgress.writeRaw(key(slug), map);
    try { localStorage.removeItem(key(slug)); return true; } catch { return false; }
  }

  const count = slug => Object.keys(read(slug)).length;

  // Trả về trạng thái mới, null nếu không ghi được.
  function toggle(slug, q) {
    const map = read(slug), k = StudyProgress.qHash(q);
    if (map[k]) delete map[k]; else map[k] = { at: Date.now(), note: "" };
    return write(slug, map) ? Boolean(map[k]) : null;
  }

  function setNote(slug, k, note) {
    const map = read(slug);
    if (!map[k]) return false;
    map[k].note = String(note || "").slice(0, 1000);
    return write(slug, map);
  }

  function remove(slug, k) {
    const map = read(slug);
    delete map[k];
    return write(slug, map);
  }

  function button(slug, q) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "sm bm-btn";
    const paint = on => {
      b.textContent = on ? "★ Đã lưu" : "☆ Lưu câu này";
      b.setAttribute("aria-pressed", String(on));
      b.title = on ? "Bỏ đánh dấu câu này" : "Lưu câu này vào danh sách Câu đã đánh dấu (trang Ôn tập)";
    };
    paint(Boolean(read(slug)[StudyProgress.qHash(q)]));
    b.addEventListener("click", () => {
      const on = toggle(slug, q);
      if (on === null) { alert("Không lưu được câu này vào trình duyệt (bộ nhớ đầy hoặc bị chặn)."); return; }
      paint(on);
      window.dispatchEvent(new Event("study-bookmark-change"));
    });
    return b;
  }

  return { key, read, count, toggle, setNote, remove, button };
})();
