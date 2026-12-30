// Nút "Giải từng bước" và khung lời giải tính toán gắn vào khung giải thích của trang đề và review.html.
const StudyCalcSolution = (() => {
  let enginePromise = null;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const getLink = q => {
    if (!q || !q.q || !window.STUDY_CALC_LINKS || typeof StudyProgress === "undefined") return null;
    return window.STUDY_CALC_LINKS[StudyProgress.qHash(q)] || null;
  };
  const has = q => Boolean(getLink(q));

  function detectCode(code) {
    if (code) return String(code).toUpperCase();
    const m = /\/([A-Z0-9-]+)\.html$/i.exec(location.pathname || "");
    return m && !/^(review|game|study|index)$/i.test(m[1]) ? m[1].toUpperCase() : "";
  }

  function encodeBase64Url(obj) {
    const u8 = new TextEncoder().encode(JSON.stringify(obj));
    let bin = "";
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    return "base64:" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  const isStudySubdir = () => /\/study\/[^/]+$/i.test(String(location.pathname || "").replace(/\\/g, "/"));
  const studyBase = () => (isStudySubdir() ? "" : "study/");
  const rootBase = () => (isStudySubdir() ? "../" : "");

  function toolUrl(payloadObj, code) {
    const subj = detectCode(code);
    const enc = window.ExamCalcEngine?.QuestionLink?.encodePayload
      ? window.ExamCalcEngine.QuestionLink.encodePayload(payloadObj)
      : encodeBase64Url(payloadObj);
    return `${rootBase()}tools/securities-exam-calculator.html${subj ? "?subject=" + encodeURIComponent(subj) : ""}#${enc}`;
  }

  function loadEngine() {
    if (window.ExamCalcEngine?.QuestionLink) return Promise.resolve(window.ExamCalcEngine);
    if (enginePromise) return enginePromise;
    enginePromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = studyBase() + "data/exam-calculator-engine.js";
      s.onload = () => window.ExamCalcEngine?.QuestionLink ? resolve(window.ExamCalcEngine) : reject(new Error("Engine thiếu QuestionLink"));
      s.onerror = () => reject(new Error("Không nạp được engine Bài tập chứng khoán."));
      document.head.append(s);
    }).catch(err => {
      enginePromise = null;
      throw err;
    });
    return enginePromise;
  }

  function formatInputVal(f, x, Num) {
    if (f.type === "sel") {
      const opt = (f.options || []).find(o => o[0] === x);
      return opt ? opt[1] : String(x ?? "");
    }
    if (f.type === "list") return Array.isArray(x) ? x.map(n => Num.fmt(n, 4)).join("; ") : String(x ?? "");
    if (f.type === "pct" && typeof x === "number") return Num.pct(x, 4);
    if (typeof x === "number") return Num.fmt(x, 6) + (f.unit ? " " + f.unit : "");
    return String(x ?? "");
  }

  function makeOpenLink(payloadObj, code) {
    const a = el("a", "calc-sol-link no-print", "Mở trong Bài tập chứng khoán ↗");
    a.href = toolUrl(payloadObj, code);
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  }

  function renderMatchPanel(panel, link, code) {
    const payloadObj = { tab: "match", book: link[1] };
    panel.replaceChildren(
      el("div", "calc-sol-title", "Bài tập khớp lệnh (sổ lệnh)"),
      el("p", "calc-sol-note", "Mở trực tiếp sổ lệnh đã điền sẵn trong Bài tập chứng khoán để xem bảng cộng dồn và phân bổ từng lệnh."),
      makeOpenLink(payloadObj, code)
    );
  }

  function renderSpecPanel(panel, link, engine, code) {
    const { QuestionLink, Num } = engine;
    const solved = QuestionLink.solve(link);
    if (!solved.spec || solved.res.errors.length) {
      panel.replaceChildren(el("p", "calc-sol-err", "Không giải được: " + (solved.res.errors.join("; ") || "dữ liệu không hợp lệ")));
      return;
    }
    const nodes = [el("div", "calc-sol-title", solved.spec.title)];
    const givenRows = solved.spec.fields
      .filter(f => solved.vals[f.k] !== "" && solved.vals[f.k] !== undefined && solved.vals[f.k] !== null)
      .map(f => {
        const tr = el("tr");
        tr.append(el("th", null, f.label), el("td", null, formatInputVal(f, solved.vals[f.k], Num)));
        return tr;
      });
    if (givenRows.length) {
      nodes.push(el("div", "calc-sol-sub", "Đề cho"));
      const tbl = el("table", "calc-sol-tbl");
      const tb = el("tbody");
      tb.append(...givenRows);
      tbl.append(tb);
      nodes.push(tbl);
    }
    if (solved.res.steps && solved.res.steps.length) {
      nodes.push(el("div", "calc-sol-sub", "Các bước giải"));
      const ol = el("ol", "calc-sol-steps");
      solved.res.steps.forEach((st, i) => {
        const li = el("li", solved.res.formula && solved.res.formula[i] ? "f" : null, st);
        ol.append(li);
      });
      nodes.push(ol);
    }
    if (solved.result) {
      const val = solved.pct ? Num.pct(solved.value, solved.result.d ?? 2) : Num.fmt(solved.value, solved.result.d ?? 2) + (solved.result.unit ? " " + solved.result.unit : "");
      const ans = el("div", "calc-sol-ans");
      ans.append(el("b", null, solved.result.label + ": "), document.createTextNode(val));
      if (link[3] === "none") ans.append(el("span", "calc-sol-none", " (Không khớp phương án số nào ⇒ chọn Không phương án nào chính xác)"));
      nodes.push(ans);
    }
    nodes.push(makeOpenLink(QuestionLink.payload(link), code));
    panel.replaceChildren(...nodes);
  }

  function attach(box, q, code) {
    const link = getLink(q);
    if (!box || !link) return false;
    if (box.querySelector(".calc-sol-wrap")) return true;
    const wrap = el("div", "calc-sol-wrap no-print");
    const btn = el("button", "sm calc-sol-btn no-print", "🧮 Giải từng bước");
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    const panel = el("div", "calc-sol-panel no-print");
    panel.hidden = true;
    let rendered = false;

    async function toggle() {
      if (!panel.hidden) {
        panel.hidden = true;
        btn.setAttribute("aria-expanded", "false");
        btn.textContent = "🧮 Giải từng bước";
        return;
      }
      panel.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      btn.textContent = "🧮 Thu gọn lời giải";
      if (rendered) return;
      if (link[0] === "match") {
        renderMatchPanel(panel, link, code);
        rendered = true;
        return;
      }
      panel.replaceChildren(el("p", "calc-sol-note", "Đang tải lời giải…"));
      try {
        const engine = await loadEngine();
        renderSpecPanel(panel, link, engine, code);
        rendered = true;
      } catch (err) {
        const msg = el("p", "calc-sol-err", err?.message || "Không tải được engine.");
        const retry = el("button", "sm", "Thử lại");
        retry.type = "button";
        retry.onclick = () => { rendered = false; panel.hidden = true; toggle(); };
        panel.replaceChildren(msg, retry);
      }
    }

    btn.onclick = toggle;
    wrap.append(btn, panel);
    box.append(wrap);
    return true;
  }

  return { has, attach, loadEngine };
})();
