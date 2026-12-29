// Batch Run UI mode registered in ResultModes ("▦ Hàng loạt"). RAM-only; pasted tables never enter #pako: share links or localStorage.
const BatchRunView = (() => {
  const states = new Map();
  let runSeq = 0;

  const getState = calcId => {
    let st = states.get(calcId);
    if (!st) {
      st = { text: "", parsed: null, result: null, running: false, token: 0, cancelReq: false, prog: { done: 0, total: 0, okCount: 0, errCount: 0 }, msg: "", ui: null, ranText: "", ranSig: "" };
      states.set(calcId, st);
    }
    return st;
  };

  function renderResultTable(box, parsed, result) {
    box.innerHTML = "";
    if (!parsed || !result || !result.rows.length) return;
    const hasName = Boolean(parsed.nameCol), hasWarn = BatchRun.hasWarnings(result);
    const wrap = document.createElement("div"); wrap.className = "br-tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid br-grid";
    const thead = document.createElement("thead"), hr = document.createElement("tr");
    const addTh = (txt, cls) => {
      const th = document.createElement("th");
      th.textContent = txt;
      if (cls) th.className = cls;
      hr.append(th);
    };
    addTh(hasName ? parsed.nameCol.header : T("Dòng"), "br-sticky");
    if (hasName) addTh(T("Dòng"));
    for (const m of parsed.mapped) addTh(m.header);
    for (const lbl of result.outputLabels) addTh(T(lbl));
    if (hasWarn) addTh(T("Cảnh báo"));
    addTh(T("Lỗi"));
    thead.append(hr);

    const tbody = document.createElement("tbody");
    for (const row of result.rows) {
      const tr = document.createElement("tr");
      if (!row.ok) tr.className = "br-err-row";
      const td0 = document.createElement("td");
      td0.className = "l br-sticky";
      td0.textContent = hasName ? (row.name || `#${row.n}`) : String(row.n);
      tr.append(td0);
      if (hasName) {
        const tdN = document.createElement("td");
        tdN.textContent = String(row.n);
        tr.append(tdN);
      }
      for (const cell of row.inputCells) {
        const td = document.createElement("td");
        td.className = "l";
        td.textContent = cell;
        tr.append(td);
      }
      for (const lbl of result.outputLabels) {
        const td = document.createElement("td");
        const r = row.valuesByLabel[lbl];
        if (!r) td.textContent = "—";
        else if (r.text != null) { td.className = "l"; td.textContent = String(r.text); }
        else td.textContent = CalcRunner.fmtOutput(r);
        tr.append(td);
      }
      if (hasWarn) {
        const tdWarn = document.createElement("td");
        tdWarn.className = "l br-warn-cell";
        tdWarn.textContent = BatchRun.warningsOf(row);
        tr.append(tdWarn);
      }
      const tdErr = document.createElement("td");
      tdErr.className = row.error ? "l br-err-cell" : "l muted";
      tdErr.textContent = row.error || "";
      tr.append(tdErr);
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    wrap.append(tbl);
    box.append(wrap);
  }

  function render(box, ctx) {
    box.innerHTML = "";
    const spec = ctx.spec, st = getState(spec.id);
    const wrap = document.createElement("div"); wrap.className = "br-wrap";

    const ctrl = document.createElement("div"); ctrl.className = "br-ctrl";
    const acts = document.createElement("div"); acts.className = "br-acts";
    const btnSample = document.createElement("button"); btnSample.type = "button"; btnSample.textContent = T("📋 Chép hàng tiêu đề mẫu");
    const btnRun = document.createElement("button"); btnRun.type = "button"; btnRun.className = "main"; btnRun.textContent = T("▶ Chạy hàng loạt");
    const btnStop = document.createElement("button"); btnStop.type = "button"; btnStop.textContent = T("⏹ Dừng");
    const btnClear = document.createElement("button"); btnClear.type = "button"; btnClear.textContent = T("🗑 Xoá");
    acts.append(btnSample, btnRun, btnStop, btnClear);

    const hint = document.createElement("p"); hint.className = "muted br-hint";
    hint.textContent = T("Dán bảng có dòng tiêu đề (nhãn VI/EN hoặc tên khoá ô). Cột không có trong bảng lấy giá trị ở form; tối đa {max} dòng.", { max: Num.fmt(BatchRun.MAX_ROWS, 0) });

    const ta = document.createElement("textarea");
    ta.className = "br-ta";
    ta.rows = 6;
    ta.spellcheck = false;
    ta.placeholder = T("Dán bảng từ Excel hoặc bấm “Chép hàng tiêu đề mẫu” rồi dán vào đây…");
    ta.value = st.text;
    ta.oninput = () => { st.text = ta.value; syncNotes(); };
    ctrl.append(acts, hint, ta);

    const progBox = document.createElement("div"); progBox.className = "br-prog-box";
    const progBar = document.createElement("progress"); progBar.className = "br-prog";
    const progTxt = document.createElement("span"); progTxt.className = "br-prog-txt";
    progBox.append(progBar, progTxt);

    const notesBox = document.createElement("div"); notesBox.className = "br-notes";
    const expBar = document.createElement("div"); expBar.className = "br-exp";
    const btnTsv = document.createElement("button"); btnTsv.type = "button"; btnTsv.textContent = T("📊 Chép Excel");
    const btnCsv = document.createElement("button"); btnCsv.type = "button"; btnCsv.textContent = T("⬇ Tải CSV");
    expBar.append(btnTsv, btnCsv);

    const resBox = document.createElement("div"); resBox.className = "br-out";
    const foot = document.createElement("p"); foot.className = "muted br-footnote";
    foot.textContent = T("Dữ liệu dán chỉ xử lý trong bộ nhớ phiên này — không lưu trình duyệt và không đưa vào link chia sẻ.");

    wrap.append(ctrl, progBox, notesBox, expBar, resBox, foot);
    box.append(wrap);

    const syncButtons = () => {
      btnRun.disabled = st.running;
      btnStop.disabled = !st.running;
      const hasRows = Boolean(st.result && st.result.rows && st.result.rows.length);
      btnTsv.disabled = !hasRows;
      btnCsv.disabled = !hasRows;
    };

    const syncNotes = () => {
      notesBox.innerHTML = "";
      if (st.msg) {
        const er = document.createElement("div");
        er.className = "errs";
        er.textContent = st.msg;
        notesBox.append(er);
      }
      if (st.result && st.parsed && st.parsed.ok && (st.text !== st.ranText || BatchRun.formSig(ctx.vals, ctx.profile, st.parsed) !== st.ranSig)) {
        const stale = document.createElement("div");
        stale.className = "br-stale";
        stale.textContent = T("Form hoặc bảng dán đã đổi sau lần chạy này. Bấm “Chạy hàng loạt” để tính lại.");
        notesBox.append(stale);
      }
      const list = st.parsed && st.parsed.notes ? st.parsed.notes : [];
      if (list.length) {
        const ul = document.createElement("ul");
        ul.className = "br-note-list";
        for (const n of list) {
          const li = document.createElement("li");
          li.textContent = n;
          ul.append(li);
        }
        notesBox.append(ul);
      }
    };

    const syncProgress = () => {
      const p = st.prog;
      progBox.hidden = !st.running && !st.result;
      if (progBox.hidden) return;
      progBar.max = Math.max(1, p.total);
      progBar.value = p.done;
      if (st.running) {
        progTxt.textContent = T("Đang chạy… {d}/{t} ({ok} hợp lệ, {err} lỗi)", { d: p.done, t: p.total, ok: p.okCount, err: p.errCount });
      } else if (st.result && st.result.stopped) {
        progTxt.textContent = T("Đã dừng — giữ {d}/{t} dòng ({ok} hợp lệ, {err} lỗi)", { d: st.result.done, t: st.result.total, ok: st.result.okCount, err: st.result.errCount });
      } else if (st.result) {
        progTxt.textContent = T("Hoàn tất: {ok}/{t} dòng hợp lệ, {err} lỗi.", { ok: st.result.okCount, t: st.result.total, err: st.result.errCount });
      }
    };

    btnSample.onclick = async () => {
      const sample = BatchRun.sampleRow(spec, ctx.vals);
      const ok = await Dom.copy(sample.tsv);
      if (ok) {
        if (!st.text.trim()) { st.text = sample.tsv; ta.value = sample.tsv; }
        ctx.say("good", "✔ Đã chép hàng tiêu đề mẫu ({n} cột).", { n: sample.headers.length });
      } else {
        st.text = sample.tsv; ta.value = sample.tsv;
        ctx.say("muted", "Trình duyệt chặn clipboard — đã điền hàng tiêu đề mẫu vào ô dán.");
      }
    };

    btnStop.onclick = () => {
      if (!st.running) return;
      st.cancelReq = true;
    };

    btnClear.onclick = () => {
      st.token++;
      st.cancelReq = true;
      st.running = false;
      st.text = ""; ta.value = "";
      st.parsed = null; st.result = null; st.msg = "";
      st.prog = { done: 0, total: 0, okCount: 0, errCount: 0 };
      resBox.innerHTML = "";
      syncNotes(); syncProgress(); syncButtons();
    };

    btnTsv.onclick = async () => {
      if (!st.parsed || !st.result) return;
      const exp = BatchRun.buildExport(st.parsed, st.result);
      const ok = await Dom.copy(SecTable.tsv(exp.headers, exp.rows));
      ctx.say(ok ? "good" : "bad", ok ? "✔ Đã chép bảng hàng loạt dạng Excel (TSV)." : "Trình duyệt chặn clipboard — chưa chép được.");
    };

    btnCsv.onclick = () => {
      if (!st.parsed || !st.result) return;
      const exp = BatchRun.buildExport(st.parsed, st.result);
      Dom.download(SecTable.csv(exp.headers, exp.rows), `${spec.id}-batch.csv`, "text/csv;charset=utf-8");
      ctx.say("good", "✔ Đã tải bảng hàng loạt CSV.");
    };

    btnRun.onclick = () => {
      const raw = ta.value;
      st.text = raw;
      if (!raw.trim()) {
        st.msg = T("Chưa có dữ liệu bảng để chạy.");
        st.parsed = null; st.result = null; resBox.innerHTML = "";
        syncNotes(); syncProgress(); syncButtons();
        return;
      }
      const parsed = BatchRun.parse(raw, spec, ctx.vals);
      st.parsed = parsed;
      st.result = null;
      if (!parsed.ok) {
        st.msg = parsed.error;
        resBox.innerHTML = "";
        syncNotes(); syncProgress(); syncButtons();
        return;
      }
      if (!parsed.rows.length) {
        st.msg = T("Không có dòng dữ liệu nào dưới dòng tiêu đề.");
        resBox.innerHTML = "";
        syncNotes(); syncProgress(); syncButtons();
        return;
      }
      st.msg = "";
      st.ranText = raw;
      st.ranSig = BatchRun.formSig(ctx.vals, ctx.profile, parsed);
      const myToken = ++runSeq;
      st.token = myToken;
      st.cancelReq = false;
      st.running = true;
      st.prog = { done: 0, total: parsed.rows.length, okCount: 0, errCount: 0 };
      resBox.innerHTML = "";
      syncNotes(); syncProgress(); syncButtons();

      BatchRun.runChunked({
        parsed, spec, ctx,
        isCancelled: () => st.cancelReq || st.token !== myToken,
        onProgress: p => {
          if (st.token !== myToken) return;
          st.prog = p;
          if (st.ui && st.ui.box.isConnected) st.ui.syncProgress();
        },
        onDone: result => {
          if (st.token !== myToken) return;
          st.running = false;
          st.cancelReq = false;
          st.result = result;
          st.prog = { done: result.done, total: result.total, okCount: result.okCount, errCount: result.errCount };
          if (st.ui && st.ui.box.isConnected) {
            st.ui.syncProgress();
            st.ui.syncButtons();
            st.ui.syncNotes();
            st.ui.renderResult();
          }
          if (ctx.say) {
            if (result.stopped) ctx.say("muted", "Đã dừng — giữ {d}/{t} dòng ({ok} hợp lệ, {err} lỗi)", { d: result.done, t: result.total, ok: result.okCount, err: result.errCount });
            else ctx.say(result.errCount ? "bad" : "good", "Hoàn tất: {ok}/{t} dòng hợp lệ, {err} lỗi.", { ok: result.okCount, t: result.total, err: result.errCount });
          }
        },
      });
    };

    st.ui = {
      box,
      syncProgress,
      syncButtons,
      syncNotes,
      renderResult: () => { if (st.parsed && st.result) renderResultTable(resBox, st.parsed, st.result); },
    };
    syncNotes();
    syncProgress();
    syncButtons();
    if (st.parsed && st.result) renderResultTable(resBox, st.parsed, st.result);
  }

  ResultModes.register({
    id: "batch",
    label: "▦ Hàng loạt",
    title: "Chạy hàng loạt phép tính đang mở bằng bảng dán có tiêu đề",
    render,
    getShare: () => null,
    applyShare: () => false,
  });

  return { getState, render };
})();
