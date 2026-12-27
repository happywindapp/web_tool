// Timed Exam Drill Modal: 5 or 10 random exercises for active subject (prioritizes unmastered/missed), optional blind title mode.
const DrillView = (() => {
  function open(subject, onOpenSpec) {
    const existing = document.getElementById("studyModal");
    if (existing) { if (typeof existing.close === "function") existing.close(); existing.remove(); }
    const pool = Calc.all.filter(s => Calc.inSubject(s, subject));
    const subjInfo = Calc.SUBJECTS.find(x => x[0] === subject);
    const subjName = subjInfo ? T(subjInfo[1]) : T("Tất cả môn");

    const dlg = document.createElement("dialog");
    dlg.id = "studyModal"; dlg.className = "study-modal";
    dlg.innerHTML = `<div class="modal-head"><h2></h2><div class="modal-acts"><button type="button" class="btn-close">✕</button></div></div><div class="modal-body"></div>`;
    dlg.querySelector("h2").textContent = T("🎯 Luyện đề bài tập — {s}", { s: subjName });
    let timerId = null, running = false;
    const stopTimer = () => { if (timerId) { clearInterval(timerId); timerId = null; } };
    const requestClose = () => {
      if (!running || confirm(T("Bạn đang luyện đề — thoát sẽ mất tiến độ phiên này. Thoát?"))) dlg.close();
    };
    dlg.querySelector(".btn-close").onclick = requestClose;
    dlg.addEventListener("close", () => { running = false; stopTimer(); dlg.remove(); });
    dlg.addEventListener("cancel", e => { if (running) { e.preventDefault(); requestClose(); } });
    // Chrome force-closes <dialog> on a second Esc even when cancel is prevented, so intercept keydown.
    dlg.addEventListener("keydown", e => { if (e.key === "Escape" && running) { e.preventDefault(); requestClose(); } });
    dlg.addEventListener("click", e => { if (e.target === dlg && !running) dlg.close(); });

    const body = dlg.querySelector(".modal-body");
    const masteredCnt = pool.filter(s => StudyTools.isMastered(s.id)).length;

    function showSetup() {
      running = false;
      stopTimer();
      body.innerHTML = "";
      const info = document.createElement("p"); info.className = "calc-src";
      info.textContent = T("Tiến độ thành thạo môn này: {m}/{t} dạng bài đã tự giải đúng. Hệ thống ưu tiên rút các dạng chưa làm hoặc từng làm sai.", { m: masteredCnt, t: pool.length });
      const opts = document.createElement("div"); opts.className = "drill-opts";
      const cntSel = document.createElement("select");
      [5, 10].forEach(n => cntSel.add(new Option(T("{n} câu ngẫu nhiên", { n }), String(n))));
      const blindChk = document.createElement("input"); blindChk.type = "checkbox"; blindChk.checked = true;
      const timedChk = document.createElement("input"); timedChk.type = "checkbox"; timedChk.checked = true;
      const l1 = document.createElement("label"); l1.append(T("Số câu: "), cntSel);
      const l2 = document.createElement("label"); l2.append(blindChk, " ", T("Ẩn tên dạng bài (luyện nhận dạng như phòng thi)"));
      const l3 = document.createElement("label"); l3.append(timedChk, " ", T("Bấm giờ (90 giây / câu)"));
      opts.append(l1, l2, l3);
      const go = document.createElement("button"); go.type = "button"; go.className = "main"; go.textContent = T("▶ Bắt đầu luyện đề");
      go.onclick = () => startDrill(Math.min(Number(cntSel.value), pool.length), blindChk.checked, timedChk.checked);
      body.append(info, opts, go);
    }

    function pickDrillPool(count) {
      const rank = s => {
        const m = StudyTools.masteryOf(s.id);
        if (!m) return 1 + Math.random();
        if (m.fail > m.ok) return Math.random();
        return 2 + Math.random();
      };
      return [...pool].sort((a, b) => rank(a) - rank(b)).slice(0, count);
    }

    function fmtFieldInput(f, val) {
      if (f.type === "sel") { const o = f.options.find(x => x[0] === val); return o ? T(o[1]) : String(val); }
      if (f.type === "list") return Array.isArray(val) ? val.map(x => Num.fmt(x, 4)).join("; ") : String(val);
      if (f.type === "date") return String(val);
      if (f.type === "pct") return Num.pct(val, 2);
      return Num.fmt(val, 4) + (f.unit ? " " + T(f.unit) : "");
    }

    function startDrill(count, blind, timed) {
      const items = pickDrillPool(count).map(spec => {
        const g = ExamHelper.generatePractice(spec);
        return { spec, vals: g.vals, res: g.res, target: ExamHelper.primaryNumericResult(g.res), done: false, ok: false, revealed: 0, grade: null, input: "" };
      }).filter(x => x.target);
      if (!items.length) { showSetup(); return; }
      running = true;

      let idx = 0, secLeft = items.length * 90;
      const timerBadge = document.createElement("span"); timerBadge.className = "drill-timer";
      const fmtSec = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (timed) {
        timerBadge.textContent = "⏱ " + fmtSec(secLeft);
        timerId = setInterval(() => {
          secLeft = Math.max(0, secLeft - 1);
          timerBadge.textContent = "⏱ " + fmtSec(secLeft);
          if (secLeft === 0) { stopTimer(); showSummary(items, true); }
        }, 1000);
      }

      function renderQ() {
        const cur = items[idx];
        body.innerHTML = "";
        const bar = document.createElement("div"); bar.className = "compare-head";
        const prog = document.createElement("b");
        prog.textContent = T("Câu {i}/{n}", { i: idx + 1, n: items.length }) + (blind && !cur.done ? "" : ` — ${T(cur.spec.title)}`);
        bar.append(prog);
        if (timed) bar.append(timerBadge);
        body.append(bar);

        const tbl = document.createElement("table"); tbl.className = "grid sheet-tbl";
        tbl.innerHTML = "<thead><tr><th></th><th></th></tr></thead><tbody></tbody>";
        [T("Dữ kiện đề cho"), T("Giá trị")].forEach((h, i) => { tbl.tHead.rows[0].cells[i].textContent = h; });
        for (const f of cur.spec.fields) {
          if (!ExamHelper.fieldVisible(cur.spec, f, cur.vals)) continue;
          const val = cur.vals[f.k];
          if (f.opt && (val === "" || val == null)) continue;
          const tr = tbl.tBodies[0].insertRow();
          const c0 = tr.insertCell(); c0.className = "l"; c0.textContent = T(ExamHelper.fieldLabel(cur.spec, f, cur.vals));
          const c1 = tr.insertCell(); c1.className = "l"; c1.textContent = fmtFieldInput(f, val);
        }
        const tw = document.createElement("div"); tw.className = "tbl-wrap"; tw.append(tbl);
        body.append(tw);

        const ask = document.createElement("div"); ask.className = "sol-h";
        ask.textContent = T("Yêu cầu tính: {lbl}", { lbl: T(cur.target.label) });
        body.append(ask);

        const row = document.createElement("div"); row.className = "practice-row";
        const inp = document.createElement("input"); inp.type = "text"; inp.inputMode = "decimal";
        inp.value = cur.input;
        inp.oninput = () => { cur.input = inp.value; };
        inp.placeholder = cur.target.pct ? T("Nhập đáp số (%)…") : T("Nhập đáp số của bạn…");
        inp.disabled = cur.done;
        const chk = document.createElement("button"); chk.type = "button"; chk.className = "main"; chk.textContent = T("✔ Kiểm tra");
        chk.disabled = cur.done;
        const doCheck = () => {
          const gr = ExamHelper.gradeAnswer(inp.value, cur.res, null, cur.spec, cur.vals);
          cur.grade = gr;
          if (gr.reason !== "invalid") {
            cur.done = true; cur.ok = gr.ok;
            StudyTools.recordMastery(cur.spec.id, gr.ok);
          }
          renderQ();
        };
        chk.onclick = doCheck;
        inp.onkeydown = e => { if (e.key === "Enter" && !cur.done) { e.preventDefault(); doCheck(); } };
        row.append(inp, chk); body.append(row);

        if (cur.grade) {
          const msg = document.createElement("div");
          const expStr = cur.grade.pct ? Num.pct(cur.grade.target.v, cur.grade.d) : Num.fmt(cur.grade.expected, cur.grade.d);
          if (cur.grade.reason === "invalid") { msg.className = "errs"; msg.textContent = T("Chưa đọc được số — kiểm tra lại đáp số bạn nhập."); }
          else if (cur.grade.ok) { msg.className = "practice-ok"; msg.textContent = T("✔ Chính xác! Đáp số chuẩn là {a}.", { a: expStr }); }
          else {
            msg.className = "errs";
            msg.textContent = T("✖ Chưa khớp — Đáp án đúng là {a} ({t}).", { a: expStr, t: T(cur.spec.title) }) + (cur.grade.hint ? " " + cur.grade.hint : "");
          }
          body.append(msg);
        }

        const acts = document.createElement("div"); acts.className = "row-acts";
        if (!cur.done && cur.res.steps.length && cur.revealed < cur.res.steps.length) {
          const hb = document.createElement("button"); hb.type = "button";
          hb.textContent = T("💡 Gợi ý bước {n}/{m}", { n: cur.revealed + 1, m: cur.res.steps.length });
          hb.onclick = () => { cur.revealed++; renderQ(); };
          acts.append(hb);
        }
        if (!cur.done) {
          const sk = document.createElement("button"); sk.type = "button"; sk.textContent = T("Bỏ qua câu này");
          sk.onclick = () => { cur.done = true; cur.ok = false; StudyTools.recordMastery(cur.spec.id, false); renderQ(); };
          acts.append(sk);
        } else {
          const nxt = document.createElement("button"); nxt.type = "button"; nxt.className = "main";
          nxt.textContent = idx + 1 < items.length ? T("Câu tiếp theo →") : T("Xem tổng kết");
          nxt.onclick = () => { if (idx + 1 < items.length) { idx++; renderQ(); } else { stopTimer(); showSummary(items, false); } };
          acts.append(nxt);
        }
        body.append(acts);

        const showSteps = cur.done ? cur.res.steps.length : cur.revealed;
        if (showSteps > 0) {
          const ol = document.createElement("ol"); ol.className = "steps";
          for (let i = 0; i < showSteps; i++) {
            const li = document.createElement("li"); li.textContent = cur.res.steps[i];
            if (cur.res.formula && cur.res.formula[i]) li.className = "f";
            ol.append(li);
          }
          body.append(ol);
        }
        if (!cur.done) {
          inp.focus();
          if (inp.value && typeof inp.setSelectionRange === "function") inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      }
      renderQ();
    }

    function showSummary(items, timedOut) {
      running = false;
      body.innerHTML = "";
      const okCnt = items.filter(x => x.ok).length;
      const box = document.createElement("div"); box.className = okCnt * 2 >= items.length ? "practice-ok" : "errs";
      box.textContent = (timedOut ? T("⏰ Hết giờ! ") : "") + T("Kết quả phiên luyện đề: {ok}/{tot} câu đúng.", { ok: okCnt, tot: items.length });
      body.append(box);
      const list = document.createElement("div"); list.className = "hist-list";
      items.forEach((it, i) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "hist-item";
        const expStr = it.target.pct ? Num.pct(it.target.v, it.target.d) : Num.fmt(it.target.v, it.target.d);
        b.innerHTML = `<span class="hist-t"></span><span class="hist-s"></span>`;
        b.firstChild.textContent = `${it.ok ? "✔" : "✖"} ${i + 1}. ${T(it.spec.title)}`;
        b.lastChild.textContent = `${T(it.target.label)}: ${expStr}`;
        b.onclick = () => { dlg.close(); onOpenSpec(it.spec, it.vals); };
        list.append(b);
      });
      const again = document.createElement("button"); again.type = "button"; again.className = "main"; again.style.marginTop = "10px";
      again.textContent = T("🔁 Luyện lượt mới");
      again.onclick = showSetup;
      body.append(list, again);
    }

    showSetup();
    document.body.append(dlg);
    dlg.showModal();
  }

  return { open };
})();
