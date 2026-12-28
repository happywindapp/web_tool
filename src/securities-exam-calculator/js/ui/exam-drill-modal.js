// Timed Exam Drill Modal: MCQ/typed answers, order-book match items, resume draft across reloads, session history, and retry wrong answers.
const DrillView = (() => {
  const MODE_KEY = "securities-exam-calculator.drill-mode";
  const LETTERS = ["A", "B", "C", "D"];

  const loadMode = () => Store.get(MODE_KEY, "mcq") === "type" ? "type" : "mcq";
  const saveMode = m => Store.set(MODE_KEY, m === "type" ? "type" : "mcq");
  const fmtSec = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const fmtDateShort = ts => {
    const d = new Date(ts);
    const p = n => String(n).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const subjLabel = code => {
    const found = Calc.SUBJECTS.find(x => x[0] === code);
    return found ? T(found[1]) : T("Tất cả môn");
  };
  const itemTitle = it => it.kind === "match"
    ? T(it.book.mode === "cont" ? "Khớp lệnh liên tục" : "Khớp lệnh định kỳ")
    : T(it.spec.title);
  const itemAskLabel = it => it.kind === "match" && it.ask === "order"
    ? T("Khối lượng khớp của lệnh {id}", { id: it.orderId })
    : T(it.target.label);

  function fmtFieldInput(f, val) {
    if (f.type === "sel") { const o = f.options.find(x => x[0] === val); return o ? T(o[1]) : String(val); }
    if (f.type === "list") return Array.isArray(val) ? val.map(x => Num.fmt(x, 4)).join("; ") : String(val);
    if (f.type === "date") return String(val);
    if (f.type === "pct") return Num.pct(val, 2);
    return Num.fmt(val, 4) + (f.unit ? " " + T(f.unit) : "");
  }

  function buildOrderBookTable(book) {
    const wrap = document.createElement("div");
    wrap.className = "tbl-wrap drill-book-wrap";
    const tbl = document.createElement("table");
    tbl.className = "grid drill-book-tbl";
    tbl.innerHTML = "<thead><tr><th>#</th><th></th><th></th><th></th><th></th><th></th><th></th></tr></thead><tbody></tbody>";
    ["Giờ", "NĐT", "Bên", "Loại", "Giá", "KL"].forEach((h, i) => { tbl.tHead.rows[0].cells[i + 1].textContent = T(h); });
    book.rows.forEach((r, i) => {
      const tr = tbl.tBodies[0].insertRow();
      tr.insertCell().textContent = String(i + 1);
      const cTime = tr.insertCell(); cTime.className = "l"; cTime.textContent = r.t || "—";
      const cName = tr.insertCell(); cName.className = "l"; cName.textContent = r.name || "—";
      const cSide = tr.insertCell(); cSide.className = r.side === "B" ? "buy" : "sell"; cSide.textContent = T(r.side === "B" ? "Mua" : "Bán");
      const cType = tr.insertCell(); cType.textContent = r.type;
      const cPx = tr.insertCell(); cPx.textContent = r.type === "LO" && typeof r.price === "number" ? Num.fmt(r.price, 6) : r.type;
      const cQty = tr.insertCell(); cQty.textContent = Num.fmt(r.qty, 0);
    });
    wrap.append(tbl);
    return wrap;
  }

  function open(subject, onOpenSpec, onOpenMatch, opts = {}) {
    const reviewOnly = Boolean(opts && opts.reviewOnly);
    const existing = document.getElementById("studyModal");
    if (existing) { if (typeof existing.close === "function") existing.close(); existing.remove(); }
    const pool = Calc.all.filter(s => Calc.inSubject(s, subject));
    const hasMatch = Calc.tabHas("match", subject);

    const dlg = document.createElement("dialog");
    dlg.id = "studyModal"; dlg.className = "study-modal";
    dlg.innerHTML = `<div class="modal-head"><h2></h2><div class="modal-acts"><button type="button" class="btn-close">✕</button></div></div><div class="modal-body"></div>`;
    const setTitle = (key, subj = subject, params = {}) => { dlg.querySelector("h2").textContent = T(key, { s: subjLabel(subj), ...params }); };
    setTitle(reviewOnly ? "🎯 Ôn hôm nay — {s}" : "🎯 Luyện đề bài tập — {s}");

    let timerId = null, running = false, activeKeyHandler = null, activePageHide = null, curSession = null;
    const stopTimer = () => { if (timerId) { clearInterval(timerId); timerId = null; } };
    const unbindKeys = () => { if (activeKeyHandler) { document.removeEventListener("keydown", activeKeyHandler); activeKeyHandler = null; } };
    const unbindPageHide = () => { if (activePageHide) { window.removeEventListener("pagehide", activePageHide); activePageHide = null; } };
    const persistDraft = () => { if (running && curSession) DrillSession.saveDraft(curSession); };

    const requestClose = () => {
      if (running) persistDraft();
      if (!running || confirm(T("Phiên được lưu, mở lại để làm tiếp. Đóng?"))) dlg.close();
    };
    dlg.querySelector(".btn-close").onclick = requestClose;
    dlg.addEventListener("close", () => {
      if (running) persistDraft();
      running = false; curSession = null;
      stopTimer(); unbindKeys(); unbindPageHide();
      dlg.remove();
    });
    dlg.addEventListener("cancel", e => { if (running) { e.preventDefault(); requestClose(); } });
    // Chrome force-closes <dialog> on a second Esc even when cancel is prevented, so intercept keydown.
    dlg.addEventListener("keydown", e => { if (e.key === "Escape" && running) { e.preventDefault(); requestClose(); } });
    dlg.addEventListener("click", e => { if (e.target === dlg && !running) dlg.close(); });

    const body = dlg.querySelector(".modal-body");
    const masteredCnt = pool.filter(s => StudyTools.isMastered(s.id)).length;

    function buildResumeBox(draft) {
      const doneCnt = draft.items.filter(x => x.done).length;
      const box = document.createElement("div"); box.className = "drill-resume-box";
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "main drill-resume-btn";
      btn.textContent = T("Làm tiếp phiên dở ({d}/{t})", { d: doneCnt, t: draft.items.length });
      btn.onclick = () => { setTitle("🎯 Luyện đề bài tập — {s}", draft.subject); startSession(draft, true); };
      const note = document.createElement("p"); note.className = "calc-src";
      note.textContent = T("Phiên dở đang lưu: môn {s}, chế độ {m}. Bắt đầu phiên mới sẽ thay thế phiên này.", {
        s: subjLabel(draft.subject),
        m: T(draft.mode === "type" ? "Tự nhập" : "Trắc nghiệm"),
      });
      box.append(btn, note);
      return box;
    }

    function showSetup() {
      running = false; curSession = null;
      stopTimer(); unbindKeys(); unbindPageHide();
      body.innerHTML = "";
      const draft = DrillSession.loadDraft();
      if (draft) body.append(buildResumeBox(draft));

      const info = document.createElement("p"); info.className = "calc-src";
      info.textContent = T("Tiến độ thành thạo môn này: {m}/{t} dạng bài đã tự giải đúng. Hệ thống ưu tiên rút các dạng chưa làm hoặc từng làm sai.", { m: masteredCnt, t: pool.length });
      const opts = document.createElement("div"); opts.className = "drill-opts";
      const cntSel = document.createElement("select");
      [5, 10].forEach(n => cntSel.add(new Option(T("{n} câu ngẫu nhiên", { n }), String(n))));
      const modeSel = document.createElement("select");
      modeSel.className = "drill-mode-sel";
      modeSel.add(new Option(T("Trắc nghiệm (A–D)"), "mcq"));
      modeSel.add(new Option(T("Tự nhập đáp số"), "type"));
      modeSel.value = loadMode();
      modeSel.onchange = () => saveMode(modeSel.value);
      const blindChk = document.createElement("input"); blindChk.type = "checkbox"; blindChk.checked = true;
      const timedChk = document.createElement("input"); timedChk.type = "checkbox"; timedChk.checked = true;
      const l1 = document.createElement("label"); l1.append(T("Số câu: "), cntSel);
      const lMode = document.createElement("label"); lMode.append(T("Cách trả lời:"), " ", modeSel);
      const l2 = document.createElement("label"); l2.append(blindChk, " ", T("Ẩn tên dạng bài (luyện nhận dạng như phòng thi)"));
      const l3 = document.createElement("label"); l3.append(timedChk, " ", T("Bấm giờ (90 giây / câu)"));
      opts.append(l1, lMode, l2, l3);
      const go = document.createElement("button"); go.type = "button"; go.className = "main drill-start-btn";
      go.textContent = T("▶ Bắt đầu luyện đề");
      go.onclick = () => {
        saveMode(modeSel.value);
        DrillSession.clearDraft();
        const maxPool = pool.length + (hasMatch ? 1 : 0);
        const count = Math.min(Number(cntSel.value), maxPool);
        const items = DrillSession.pickItems({
          subject, count, mode: modeSel.value, masteryOf: StudyTools.masteryOf,
        });
        if (!items.length) { showSetup(); return; }
        startSession({
          v: 1, ts: Date.now(), subject, mode: modeSel.value,
          blind: blindChk.checked, timed: timedChk.checked,
          idx: 0, secLeft: items.length * 90, elapsedSec: 0, items,
        }, false);
      };
      body.append(info, opts, go);

      const recent = DrillSession.recentSessions(subject, 5);
      if (recent.length) {
        const histWrap = document.createElement("div"); histWrap.className = "drill-hist";
        const hh = document.createElement("h3"); hh.textContent = T("5 phiên gần nhất của môn này");
        const list = document.createElement("div"); list.className = "drill-hist-list";
        recent.forEach(s => {
          const row = document.createElement("div"); row.className = "drill-hist-item";
          const pct = Math.round((s.ok / s.n) * 100);
          const left = document.createElement("span");
          const modeText = T(s.mode === "type" ? "Tự nhập" : "Trắc nghiệm");
          left.textContent = `${fmtDateShort(s.ts)} · ${modeText}`;
          const right = document.createElement("b");
          right.className = pct >= 60 ? "buy" : "sell";
          right.textContent = `${s.ok}/${s.n} (${pct}%) · ${fmtSec(s.sec)}`;
          row.append(left, right);
          list.append(row);
        });
        histWrap.append(hh, list);
        body.append(histWrap);
      }
    }

    function startSession(session, isResume) {
      if (!session || !session.items || !session.items.length) { showSetup(); return; }
      curSession = session;
      const { items, mode, blind, timed } = session;
      running = true;
      let summaryRecorded = false;

      if (!isResume) persistDraft();

      const timerBadge = document.createElement("span"); timerBadge.className = "drill-timer";
      if (timed) {
        timerBadge.textContent = "⏱ " + fmtSec(session.secLeft);
      }
      timerId = setInterval(() => {
        if (!running) return;
        session.elapsedSec = (session.elapsedSec || 0) + 1;
        if (timed) {
          session.secLeft = Math.max(0, session.secLeft - 1);
          timerBadge.textContent = "⏱ " + fmtSec(session.secLeft);
          if (session.secLeft === 0) { finishSession(true); return; }
        }
      }, 1000);

      unbindPageHide();
      activePageHide = () => persistDraft();
      window.addEventListener("pagehide", activePageHide);

      const finishSession = timedOut => {
        if (summaryRecorded) return;
        summaryRecorded = true;
        stopTimer(); unbindKeys(); unbindPageHide();
        running = false;
        DrillSession.clearDraft();
        const okCnt = items.filter(x => x.ok).length;
        DrillSession.recordSession({
          ts: Date.now(), subject: session.subject, n: items.length,
          ok: okCnt, sec: session.elapsedSec || 0, mode: session.mode,
        });
        showSummary(session, timedOut);
      };

      const goNext = () => {
        if (session.idx + 1 < items.length) {
          session.idx++;
          persistDraft();
          renderQ();
        } else {
          finishSession(false);
        }
      };

      const chooseOption = (cur, optIdx) => {
        if (cur.done || !cur.mc || optIdx < 0 || optIdx >= cur.mc.options.length) return;
        cur.chosen = optIdx;
        cur.done = true;
        cur.ok = optIdx === cur.mc.answer;
        StudyTools.recordMastery(cur.specId, cur.ok);
        persistDraft();
        renderQ();
      };

      unbindKeys();
      activeKeyHandler = e => {
        if (!running || !dlg.open || e.ctrlKey || e.metaKey || e.altKey) return;
        const cur = items[session.idx];
        const tag = document.activeElement && document.activeElement.tagName;
        if (/INPUT|TEXTAREA|SELECT/.test(tag || "")) return;
        if (mode === "mcq" && !cur.done) {
          const map = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
          const key = String(e.key || "").toLowerCase();
          if (key in map) { e.preventDefault(); chooseOption(cur, map[key]); }
        } else if (cur.done && e.key === "Enter" && tag !== "BUTTON") {
          e.preventDefault();
          goNext();
        }
      };
      document.addEventListener("keydown", activeKeyHandler);

      function renderMcq(cur) {
        const hint = document.createElement("p"); hint.className = "calc-src mc-hint";
        hint.textContent = T("Chọn phương án A–D (phím 1–4 hoặc A–D):");
        const grid = document.createElement("div"); grid.className = "mc-grid";
        cur.mc.options.forEach((opt, i) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mc-opt";
          btn.dataset.choice = String(i);
          btn.disabled = cur.done;
          if (cur.done) {
            if (i === cur.mc.answer) btn.classList.add("mc-ok");
            else if (i === cur.chosen) btn.classList.add("mc-bad");
          }
          const k = document.createElement("span"); k.className = "mc-key"; k.textContent = LETTERS[i];
          const v = document.createElement("span"); v.className = "mc-val"; v.textContent = opt.text;
          btn.append(k, v);
          btn.onclick = () => chooseOption(cur, i);
          grid.append(btn);
        });
        body.append(hint, grid);

        if (cur.done && cur.chosen != null) {
          const expOpt = cur.mc.options[cur.mc.answer];
          const msg = document.createElement("div");
          if (cur.ok) {
            msg.className = "practice-ok";
            msg.textContent = T("✔ Chính xác! Đáp số là {a}.", { a: expOpt.text });
          } else {
            msg.className = "errs";
            msg.textContent = T("✖ Chưa đúng — Đáp án đúng là {p}. {a} ({t}).", { p: LETTERS[cur.mc.answer], a: expOpt.text, t: itemTitle(cur) });
            const pickedOpt = cur.mc.options[cur.chosen];
            if (pickedOpt && pickedOpt.why) {
              const why = document.createElement("div"); why.className = "mc-why";
              why.textContent = pickedOpt.why;
              msg.append(why);
            }
          }
          body.append(msg);
        }
      }

      function renderTyped(cur) {
        const row = document.createElement("div"); row.className = "practice-row";
        const inp = document.createElement("input"); inp.type = "text"; inp.inputMode = "decimal";
        inp.value = cur.input;
        inp.oninput = () => { cur.input = inp.value; persistDraft(); };
        inp.placeholder = cur.target.pct ? T("Nhập đáp số (%)…") : T("Nhập đáp số của bạn…");
        inp.disabled = cur.done;
        const chk = document.createElement("button"); chk.type = "button"; chk.className = "main"; chk.textContent = T("✔ Kiểm tra");
        chk.disabled = cur.done;
        const doCheck = () => {
          const gr = cur.kind === "match"
            ? ExamHelper.gradeAnswer(inp.value, { results: [cur.target], steps: cur.res.steps }, 0)
            : ExamHelper.gradeAnswer(inp.value, cur.res, cur.targetIdx, cur.spec, cur.vals);
          cur.grade = gr;
          if (gr.reason !== "invalid") {
            cur.done = true; cur.ok = gr.ok;
            StudyTools.recordMastery(cur.specId, gr.ok);
          }
          persistDraft();
          renderQ();
        };
        chk.onclick = doCheck;
        inp.onkeydown = e => { if (e.key === "Enter" && !cur.done) { e.preventDefault(); doCheck(); } };
        const unit = document.createElement("span"); unit.className = "practice-unit"; unit.textContent = T(ExamHelper.answerUnit(cur.target));
        row.append(inp, unit, chk); body.append(row);

        if (cur.grade) {
          const msg = document.createElement("div");
          const expStr = cur.grade.pct ? Num.pct(cur.grade.target.v, cur.grade.d) : Num.fmt(cur.grade.expected, cur.grade.d);
          if (cur.grade.reason === "invalid") { msg.className = "errs"; msg.textContent = T("Chưa đọc được số — kiểm tra lại đáp số bạn nhập."); }
          else if (cur.grade.ok) { msg.className = "practice-ok"; msg.textContent = T("✔ Chính xác! Đáp số chuẩn là {a}.", { a: expStr }); }
          else {
            msg.className = "errs";
            msg.textContent = T("✖ Chưa khớp — Đáp án đúng là {a} ({t}).", { a: expStr, t: itemTitle(cur) }) + (cur.grade.hint ? " " + cur.grade.hint : "");
          }
          body.append(msg);
        }
        return inp;
      }

      function renderQ() {
        const cur = items[session.idx];
        body.innerHTML = "";
        const bar = document.createElement("div"); bar.className = "compare-head";
        const prog = document.createElement("b");
        prog.textContent = T("Câu {i}/{n}", { i: session.idx + 1, n: items.length }) + (blind && !cur.done ? "" : ` — ${itemTitle(cur)}`);
        bar.append(prog);
        if (timed) bar.append(timerBadge);
        body.append(bar);

        if (cur.kind === "match") {
          const note = document.createElement("p"); note.className = "drill-rule-badge";
          const refStr = typeof cur.book.ref === "number" ? Num.fmt(cur.book.ref, 4) : "—";
          note.textContent = typeof cur.book.last === "number"
            ? T("Quy chế: Theo giáo trình · Sàn {ex} · TC {ref} · Giá gần nhất {last}", { ex: cur.book.exch, ref: refStr, last: Num.fmt(cur.book.last, 4) })
            : T("Quy chế: Theo giáo trình · Sàn {ex} · TC {ref}", { ex: cur.book.exch, ref: refStr });
          body.append(note, buildOrderBookTable(cur.book));
        } else {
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
        }

        const ask = document.createElement("div"); ask.className = "sol-h";
        ask.textContent = T("Yêu cầu tính: {lbl}", { lbl: itemAskLabel(cur) });
        body.append(ask);

        let focusInp = null;
        if (mode === "mcq") renderMcq(cur);
        else focusInp = renderTyped(cur);

        const acts = document.createElement("div"); acts.className = "row-acts";
        if (!cur.done && cur.res.steps.length && cur.revealed < cur.res.steps.length) {
          const hb = document.createElement("button"); hb.type = "button";
          hb.textContent = T("💡 Gợi ý bước {n}/{m}", { n: cur.revealed + 1, m: cur.res.steps.length });
          hb.onclick = () => { cur.revealed++; persistDraft(); renderQ(); };
          acts.append(hb);
        }
        let nxtBtn = null;
        if (!cur.done) {
          const sk = document.createElement("button"); sk.type = "button"; sk.textContent = T("Bỏ qua câu này");
          sk.onclick = () => { cur.done = true; cur.ok = false; StudyTools.recordMastery(cur.specId, false); persistDraft(); renderQ(); };
          acts.append(sk);
        } else {
          nxtBtn = document.createElement("button"); nxtBtn.type = "button"; nxtBtn.className = "main";
          nxtBtn.textContent = session.idx + 1 < items.length ? T("Câu tiếp theo →") : T("Xem tổng kết");
          nxtBtn.onclick = goNext;
          acts.append(nxtBtn);
        }
        body.append(acts);

        if (mode === "mcq") {
          const tip = document.createElement("p"); tip.className = "calc-src";
          tip.textContent = T("Phím tắt: 1–4 / A–D để chọn, Enter để sang câu sau.");
          body.append(tip);
        }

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
        if (focusInp && !cur.done) {
          focusInp.focus();
          if (focusInp.value && typeof focusInp.setSelectionRange === "function") focusInp.setSelectionRange(focusInp.value.length, focusInp.value.length);
        } else if (nxtBtn) {
          nxtBtn.focus({ preventScroll: true });
        }
      }
      if (timed && session.secLeft === 0) finishSession(true);
      else renderQ();
    }

    function showSummary(session, timedOut) {
      const items = session.items;
      body.innerHTML = "";
      const okCnt = items.filter(x => x.ok).length;
      const wrongItems = DrillSession.cloneForRetry(items);
      const box = document.createElement("div"); box.className = okCnt * 2 >= items.length ? "practice-ok" : "errs";
      box.textContent = (timedOut ? T("⏰ Hết giờ! ") : "") + T("Kết quả phiên luyện đề: {ok}/{tot} câu đúng.", { ok: okCnt, tot: items.length });
      body.append(box);
      const sched = ReviewSchedule.scheduledSummary(StudyTools.masteryMap(), items.map(x => x.specId), Date.now());
      if (sched.count > 0) {
        const sNote = document.createElement("p"); sNote.className = "calc-src";
        sNote.textContent = T("📅 {n} dạng hẹn ôn lại ngày {d}.", { n: sched.count, d: sched.dateText });
        body.append(sNote);
      }
      const list = document.createElement("div"); list.className = "hist-list";
      items.forEach((it, i) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "hist-item";
        const expStr = it.target.pct ? Num.pct(it.target.v, it.target.d) : Num.fmt(it.target.v, it.target.d);
        b.innerHTML = `<span class="hist-t"></span><span class="hist-s"></span>`;
        b.firstChild.textContent = `${it.ok ? "✔" : "✖"} ${i + 1}. ${itemTitle(it)}`;
        b.lastChild.textContent = `${itemAskLabel(it)}: ${expStr}`;
        b.onclick = () => {
          dlg.close();
          if (it.kind === "match") { if (typeof onOpenMatch === "function") onOpenMatch(it.book); }
          else onOpenSpec(it.spec, it.vals);
        };
        list.append(b);
      });
      const foot = document.createElement("div"); foot.className = "row-acts"; foot.style.marginTop = "10px";
      if (wrongItems.length) {
        const retry = document.createElement("button"); retry.type = "button"; retry.className = "main drill-retry-btn";
        retry.textContent = T("🔁 Luyện lại câu sai ({n})", { n: wrongItems.length });
        retry.onclick = () => startSession({
          v: 1, ts: Date.now(), subject: session.subject, mode: session.mode,
          blind: session.blind, timed: session.timed,
          idx: 0, secLeft: wrongItems.length * 90, elapsedSec: 0, items: wrongItems,
        }, false);
        foot.append(retry);
      }
      const again = document.createElement("button"); again.type = "button";
      again.className = wrongItems.length ? "" : "main";
      again.textContent = T("🔁 Luyện lượt mới");
      again.onclick = showSetup;
      foot.append(again);
      body.append(list, foot);
    }

    function showEmptyReview() {
      body.innerHTML = "";
      const p = document.createElement("p"); p.className = "practice-ok";
      p.textContent = T("🎉 Hôm nay không có dạng bài nào đến hạn ôn!");
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "main";
      btn.textContent = T("▶ Bắt đầu luyện đề");
      btn.onclick = () => {
        setTitle("🎯 Luyện đề bài tập — {s}");
        showSetup();
      };
      body.append(p, btn);
    }

    function startReview(due) {
      const mode = loadMode();
      const items = DrillSession.pickReviewItems({ subject, dueIds: due, mode });
      if (!items.length) { showEmptyReview(); return; }
      if (due.length > DrillSession.MAX_ITEMS) setTitle("🎯 Ôn hôm nay ({a}/{b} dạng) — {s}", subject, { a: items.length, b: due.length });
      startSession({
        v: 1, ts: Date.now(), subject, mode,
        blind: true, timed: false,
        idx: 0, secLeft: items.length * 90, elapsedSec: 0, items,
      }, false);
    }

    if (reviewOnly) {
      const due = StudyTools.dueIds(subject);
      const draft = due.length ? DrillSession.loadDraft() : null;
      if (draft) {
        const btn = document.createElement("button"); btn.type = "button"; btn.className = "main drill-review-btn";
        btn.textContent = T("🔁 Ôn hôm nay ({n})", { n: due.length });
        btn.onclick = () => startReview(due);
        body.append(buildResumeBox(draft), btn);
      } else startReview(due);
    } else {
      showSetup();
    }
    document.body.append(dlg);
    dlg.showModal();
  }

  return { open };
})();
