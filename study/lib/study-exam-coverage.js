// Độ phủ ngân hàng đề và ô "Ưu tiên câu chưa gặp" ở màn bắt đầu của trang đề.
const StudyExamCoverage = (() => {
  const { $, el } = StudyExamUi, KEY = "study.hub.preferNew";
  const preferNew = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

  function create(core) {
    const box = el("div", "cover"), text = el("span"), track = el("div", "cover-track"), fill = el("i"), label = el("label"), check = el("input"), note = el("span", "muted cover-note", "Đề toàn câu lạ nên điểm thường thấp hơn bình thường.");
    check.type = "checkbox"; check.id = "prefer-new";
    check.onchange = () => {
      try { check.checked ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY); } catch { /* bị chặn: chỉ có tác dụng tới khi tải lại */ }
      note.hidden = !check.checked;
    };
    track.append(fill);
    label.append(check, " Đề thi ưu tiên câu chưa gặp");
    box.append(text, track, label, note);
    $("begin")?.parentElement.before(box);
    if (!box.isConnected) $("resume").parentElement.before(box);

    function render() {
      const { seen } = StudySeen.load(), n = core.keys.length, met = core.keys.filter(k => k in seen).length;
      text.textContent = `Đã gặp ${met.toLocaleString("vi")}/${n.toLocaleString("vi")} câu (${Math.floor(met / n * 100)}%)`;
      text.title = "Tính cả câu giống hệt đã gặp ở môn khác, trong đề thi, luyện tập, ôn câu sai và game";
      fill.style.width = `${met / n * 100}%`;
      check.checked = preferNew();
      note.hidden = !check.checked;
    }
    return { render, preferNew: () => check.checked };
  }

  return { create };
})();
