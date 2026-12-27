// Hàm dựng DOM và định dạng dùng chung cho các màn của trang đề.
const StudyExamUi = (() => {
  const { LETTERS } = StudyOptions;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const show = id => ["start", "exam", "result", "browse"].forEach(x => $(x).hidden = x !== id);
  const toTop = () => window.scrollTo({ top: 0 });
  const explainBox = (letter, text, q) => { const ex = el("div", "explain"); ex.append(el("b", null, `Đáp án đúng: ${letter}. `), document.createTextNode(text || "")); if (q && typeof StudyCalcSolution !== "undefined") StudyCalcSolution.attach(ex, q); return ex; };
  const fcLink = (code, topic) => { const a = el("a", "fc-link no-print", "Xem sơ đồ chủ đề →"); a.href = `${code}-flowchart.html#topic=${encodeURIComponent(topic)}`; return a; };
  const norm = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const pad = n => String(n).padStart(2, "0");
  const fmtDay = ts => { const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
  const fmtDate = ts => { const d = new Date(ts); return `${fmtDay(ts)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtSec = sec => `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
  const fmtClock = rec => fmtSec(Math.round((rec.endedAt - rec.startAt) / 1000));
  const fileStamp = ts => { const d = new Date(ts); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`; };
  return { LETTERS, $, el, show, toTop, explainBox, fcLink, norm, fmtDay, fmtDate, fmtSec, fmtClock, fileStamp };
})();
