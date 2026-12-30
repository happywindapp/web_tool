// Trang Ôn tập: nạp chỉ mục câu hỏi sau lần vẽ đầu, rồi hiện độ phủ và các chủ đề kéo điểm nhiều nhất.
const StudyHubWeakTopics = (() => {
  const T = StudyTopicStats, PRACTICE_N = 20, OPEN = new Set();
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const num = n => n.toLocaleString("vi"), one = n => n.toLocaleString("vi", { maximumFractionDigits: 1 });
  const banks = new Map();
  let failed = false;

  const index = code => window.STUDY_QUESTION_INDEX?.[code] || null;
  function load(onReady) {
    const s = document.createElement("script");
    s.src = "study/data/question-index.js";
    s.onload = onReady;
    s.onerror = () => { failed = true; onReady(); };
    document.head.append(s);
  }

  // Câu còn trong ngân hàng đề của môn; chưa có chỉ mục thì coi như còn.
  function inBank(code) {
    const idx = index(code);
    if (!idx) return undefined;
    if (!banks.has(code)) banks.set(code, T.allKeys(idx));
    return k => banks.get(code).has(k);
  }

  // Bổ sung coverage và weak (chủ đề yếu, nặng nhất trước) cho 1 môn.
  function enrich(s, { seen, recall }) {
    const idx = index(s.code);
    if (!idx) return;
    s.coverage = T.coverage(idx, seen);
    s.weak = s.coverage.seen ? T.weakest(T.topics(idx, seen, recall, StudyExamParts.list(s.code)), 5) : [];
  }

  const href = (code, topic) => `study/${code}.html#practice&topic=${encodeURIComponent(topic)}`;

  function row(code, t, withCode) {
    const box = el("div", "weak-row"), info = el("div", "weak-info"), go = el("a", "btn sm", `Luyện ${Math.min(PRACTICE_N, t.n)} câu`), name = el("div", "weak-name", t.topic);
    if (withCode) name.prepend(el("span", "weak-code", code), " ");
    info.append(name, el("div", "dash-muted", `đúng ${num(t.right)}/${num(t.seen)} câu đã gặp · chủ đề có ${num(t.n)} câu · còn tăng được khoảng ${one(t.gain)} điểm`));
    go.href = href(code, t.topic);
    go.setAttribute("aria-label", `${go.textContent}: ${t.topic} (${code})`);
    box.append(info, go);
    return box;
  }

  function panel(scope) {
    const rows = scope.flatMap(s => (s.weak || []).map(t => ({ code: s.code, t }))).sort((a, b) => b.t.gain - a.t.gain).slice(0, 5);
    if (!rows.length) return null;
    const box = el("div", "weak-box"), head = el("h3", "", "📉 Chủ đề kéo điểm nhiều nhất");
    head.title = `Tính từ các câu bạn đã làm; chủ đề mới gặp dưới ${T.MIN_SEEN} câu chưa được xếp hạng`;
    box.append(head, ...rows.map(({ code, t }) => row(code, t, true)));
    return box;
  }

  function coverRow({ n, seen }) {
    const wrap = el("div", "pg-flow"), line = el("div", "pg-flow-row"), bar = el("div", "bar"), fill = el("div", "bar-fill"), pct = Math.floor(seen / n * 100);
    line.append(el("span", "", `Đã gặp ${num(seen)}/${num(n)} câu`), el("strong", "", `${pct}%`));
    line.title = "Tính cả câu giống hệt đã gặp ở môn khác";
    fill.style.width = `${seen / n * 100}%`; bar.append(fill); wrap.append(line, bar);
    return wrap;
  }

  // Vẽ vào khung tiến độ của thẻ môn; chỉ mục chưa tải xong thì giữ chỗ để thẻ không nhảy.
  function paintCard(box, s, isActive) {
    if (!isActive && !s.coverage?.seen) return;
    if (!s.coverage) { if (!failed) box.append(el("div", "pg-line", "Đang tính số câu đã gặp…")); return; }
    if (s.coverage.seen) box.append(coverRow(s.coverage));
    if (!s.weak.length) return;
    const d = el("details", "pg-weak");
    d.open = OPEN.has(s.code);
    d.ontoggle = () => { d.open ? OPEN.add(s.code) : OPEN.delete(s.code); };
    d.append(el("summary", "", "Chủ đề yếu nhất"), ...s.weak.slice(0, 3).map(t => row(s.code, t, false)));
    box.append(d);
  }

  function uniqueCoverage(codes, seen) {
    if (!window.STUDY_QUESTION_INDEX || typeof T.uniqueCoverage !== "function") return null;
    return T.uniqueCoverage(window.STUDY_QUESTION_INDEX, codes, seen);
  }

  return { load, inBank, enrich, panel, paintCard, href, uniqueCoverage };
})();
