// Interactive UI panels: Goal Seek (reverse solver), What-If Sensitivity (1D & 2D), and Reverse Problem Finder (given/asked).
const AnalysisPanels = (() => {
  const gsState = { specId: null, open: false, fieldKey: "", resIdx: 0, targetText: "", out: null };
  const sensState = { specId: null, open: false, mode: "1d", xKey: "", yKey: "", resIdx: 0 };
  const finderState = { open: false, given: "", ask: "" };

  const fmtFieldVal = (f, v) => f.type === "pct" ? Num.pct(v, 4) : Num.fmt(v, 4) + (f.unit ? " " + T(f.unit) : "");
  const fmtResVal = (r, v) => !Number.isFinite(v) ? "—" : r.pct ? Num.pct(v, r.d ?? 2) : Num.fmt(v, r.d ?? 2) + (r.unit ? " " + T(r.unit) : "");

  function renderGoalSeek(spec, vals, res, onApply) {
    const fields = GoalSeek.numericFields(spec, vals);
    const results = GoalSeek.numericResults(res);
    if (!fields.length || !results.length) return null;
    if (gsState.specId !== spec.id) {
      gsState.specId = spec.id; gsState.fieldKey = fields[0].k; gsState.resIdx = results[0].idx;
      gsState.targetText = ""; gsState.out = null;
    }
    if (!fields.some(f => f.k === gsState.fieldKey)) gsState.fieldKey = fields[0].k;
    if (!results.some(r => r.idx === gsState.resIdx)) gsState.resIdx = results[0].idx;

    const det = document.createElement("details");
    det.className = "tool-panel";
    det.open = gsState.open;
    det.ontoggle = () => { gsState.open = det.open; };
    const sum = document.createElement("summary");
    sum.textContent = T("🎯 Tìm ẩn ngược (Goal Seek) — tìm đầu vào để đạt kết quả mong muốn");
    det.append(sum);

    const body = document.createElement("div"); body.className = "panel-body";
    const row = document.createElement("div"); row.className = "gs-row";

    const selY = document.createElement("select");
    for (const { r, idx } of results) selY.add(new Option(T(r.label), String(idx)));
    selY.value = String(gsState.resIdx);
    selY.onchange = () => { gsState.resIdx = Number(selY.value); gsState.out = null; refreshOut(); };

    const inpT = document.createElement("input");
    inpT.type = "text"; inpT.inputMode = "decimal"; inpT.value = gsState.targetText;
    const chosenY = () => results.find(x => x.idx === gsState.resIdx)?.r || results[0].r;
    const syncPh = () => { inpT.placeholder = chosenY().pct ? T("Đích (%)…") : T("Giá trị đích…"); };
    syncPh();
    inpT.oninput = () => { gsState.targetText = inpT.value; };

    const selX = document.createElement("select");
    for (const f of fields) selX.add(new Option(T(ExamHelper.fieldLabel(spec, f, vals)), f.k));
    selX.value = gsState.fieldKey;
    selX.onchange = () => { gsState.fieldKey = selX.value; gsState.out = null; refreshOut(); };

    const btn = document.createElement("button"); btn.type = "button"; btn.className = "main"; btn.textContent = T("🎯 Tìm");
    const outBox = document.createElement("div"); outBox.className = "gs-out";

    const refreshOut = () => {
      syncPh();
      outBox.innerHTML = "";
      const o = gsState.out;
      if (!o) return;
      if (!o.ok) {
        const e = document.createElement("div"); e.className = "errs";
        e.textContent = o.reason === "invalid"
          ? T("Nhập giá trị đích hợp lệ (có thể dùng %, k, tr, ty).")
          : T("Không tìm thấy nghiệm phù hợp quanh vùng số liệu hiện tại — thử đổi giá trị đích hoặc kiểm tra ràng buộc miền xác định.");
        outBox.append(e);
        return;
      }
      const box = document.createElement("div"); box.className = "practice-ok gs-res";
      const txt = document.createElement("span");
      txt.textContent = T("✔ Cần {f} = {x} để đạt {y} ≈ {v}", {
        f: T(ExamHelper.fieldLabel(spec, o.field, vals)),
        x: fmtFieldVal(o.field, o.x),
        y: T(chosenY().label),
        v: fmtResVal(chosenY(), o.y),
      });
      const ap = document.createElement("button"); ap.type = "button"; ap.textContent = T("✔ Áp dụng vào đề bài");
      ap.onclick = () => onApply(o.field.k, o.x);
      box.append(txt, ap);
      outBox.append(box);
    };

    const runSolve = () => {
      const p = Num.read(inpT.value);
      if (Number.isNaN(p.value)) { gsState.out = { ok: false, reason: "invalid" }; refreshOut(); return; }
      const ySpec = chosenY();
      const target = ySpec.pct ? p.value / 100 : p.value;
      gsState.out = GoalSeek.solve(spec, vals, gsState.fieldKey, gsState.resIdx, target);
      refreshOut();
    };
    btn.onclick = runSolve;
    inpT.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); runSolve(); } };

    const mkL = (vi, el) => { const l = document.createElement("label"); l.className = "gs-lbl"; l.append(T(vi), el); return l; };
    row.append(mkL("Chỉ tiêu đích", selY), mkL("Đạt mức", inpT), mkL("Bằng cách thay đổi", selX), btn);
    body.append(row, outBox);
    det.append(body);
    refreshOut();
    return det;
  }

  function renderSensitivity(spec, vals, res) {
    const fields = GoalSeek.numericFields(spec, vals);
    const results = GoalSeek.numericResults(res);
    if (!fields.length || !results.length) return null;
    if (sensState.specId !== spec.id) {
      sensState.specId = spec.id; sensState.xKey = fields[0].k;
      sensState.yKey = fields[1] ? fields[1].k : ""; sensState.resIdx = results[0].idx;
      sensState.mode = "1d";
    }
    if (!fields.some(f => f.k === sensState.xKey)) sensState.xKey = fields[0].k;
    if (fields.length < 2) sensState.mode = "1d";
    else if (!fields.some(f => f.k === sensState.yKey) || sensState.yKey === sensState.xKey) {
      sensState.yKey = (fields.find(f => f.k !== sensState.xKey) || fields[0]).k;
    }
    if (!results.some(r => r.idx === sensState.resIdx)) sensState.resIdx = results[0].idx;

    const det = document.createElement("details");
    det.className = "tool-panel";
    det.open = sensState.open;
    const sum = document.createElement("summary");
    sum.textContent = T("📊 Phân tích độ nhạy (What-If — 1 biến & ma trận 2 biến)");
    det.append(sum);

    const body = document.createElement("div"); body.className = "panel-body";
    const ctrl = document.createElement("div"); ctrl.className = "gs-row";
    const host = document.createElement("div");

    const draw = () => {
      if (!det.open) return;
      host.innerHTML = "";
      const ySpec = results.find(x => x.idx === sensState.resIdx)?.r || results[0].r;
      if (sensState.mode === "1d") {
        const data = Sensitivity.oneVar(spec, vals, sensState.xKey, sensState.resIdx, 9);
        if (!data) return;
        const chart = typeof SolChart !== "undefined" ? SolChart.sensitivityCurve(data, ySpec.label) : null;
        if (chart) host.append(chart);
        const t = document.createElement("table"); t.className = "grid";
        t.innerHTML = "<thead><tr><th></th><th></th><th></th></tr></thead><tbody></tbody>";
        [T(ExamHelper.fieldLabel(spec, data.field, vals)), T(ySpec.label), T("So với hiện tại")].forEach((h, i) => { t.tHead.rows[0].cells[i].textContent = h; });
        const baseRow = data.rows.find(r => r.isBase);
        const baseY = baseRow ? baseRow.y : NaN;
        for (const r of data.rows) {
          const tr = t.tBodies[0].insertRow();
          if (r.isBase) tr.className = "pick";
          tr.insertCell().textContent = fmtFieldVal(data.field, r.x);
          tr.insertCell().textContent = fmtResVal(ySpec, r.y);
          const cd = tr.insertCell();
          if (Number.isFinite(r.y) && Number.isFinite(baseY) && !r.isBase) {
            const d = r.y - baseY;
            cd.textContent = (d > 0 ? "+" : "") + (ySpec.pct ? Num.pct(d, ySpec.d ?? 2) : Num.fmt(d, ySpec.d ?? 2));
            cd.className = d > 1e-12 ? "buy" : d < -1e-12 ? "sell" : "";
          } else cd.textContent = r.isBase ? T("Hiện tại") : "—";
        }
        const tw = document.createElement("div"); tw.className = "tbl-wrap"; tw.append(t);
        host.append(tw);
      } else {
        const data = Sensitivity.twoVar(spec, vals, sensState.xKey, sensState.yKey, sensState.resIdx);
        if (!data) return;
        const t = document.createElement("table"); t.className = "grid";
        const thRow = t.createTHead().insertRow();
        const corner = document.createElement("th");
        corner.textContent = `${T(ExamHelper.fieldLabel(spec, data.fy, vals))} ↓ / ${T(ExamHelper.fieldLabel(spec, data.fx, vals))} →`;
        thRow.append(corner);
        for (const xv of data.xs) { const th = document.createElement("th"); th.textContent = fmtFieldVal(data.fx, xv); thRow.append(th); }
        const tb = t.createTBody();
        data.ys.forEach((yv, ri) => {
          const tr = tb.insertRow();
          const hd = tr.insertCell(); hd.className = "l"; hd.style.fontWeight = "600"; hd.textContent = fmtFieldVal(data.fy, yv);
          data.grid[ri].forEach(cell => {
            const td = tr.insertCell();
            if (cell.isBase) td.className = "pick-cell";
            td.textContent = fmtResVal(ySpec, cell.v);
          });
        });
        const tw = document.createElement("div"); tw.className = "tbl-wrap"; tw.append(t);
        host.append(tw);
      }
    };

    const modeSel = document.createElement("select");
    modeSel.add(new Option(T("1 biến (bảng + đồ thị)"), "1d"));
    if (fields.length >= 2) modeSel.add(new Option(T("2 biến (ma trận 5×5)"), "2d"));
    modeSel.value = sensState.mode;

    const selX = document.createElement("select");
    for (const f of fields) selX.add(new Option(T(ExamHelper.fieldLabel(spec, f, vals)), f.k));
    selX.value = sensState.xKey;

    const selY2 = document.createElement("select");
    for (const f of fields) selY2.add(new Option(T(ExamHelper.fieldLabel(spec, f, vals)), f.k));
    selY2.value = sensState.yKey;

    const selOut = document.createElement("select");
    for (const { r, idx } of results) selOut.add(new Option(T(r.label), String(idx)));
    selOut.value = String(sensState.resIdx);

    const lblY2 = document.createElement("label"); lblY2.className = "gs-lbl"; lblY2.append(T("Biến hàng"), selY2);
    const sync2d = () => { lblY2.hidden = sensState.mode !== "2d"; };

    modeSel.onchange = () => { sensState.mode = modeSel.value; sync2d(); draw(); };
    selX.onchange = () => {
      sensState.xKey = selX.value;
      if (sensState.yKey === sensState.xKey && fields.length > 1) {
        sensState.yKey = fields.find(f => f.k !== sensState.xKey).k;
        selY2.value = sensState.yKey;
      }
      draw();
    };
    selY2.onchange = () => {
      sensState.yKey = selY2.value;
      if (sensState.yKey === sensState.xKey && fields.length > 1) {
        sensState.xKey = fields.find(f => f.k !== sensState.yKey).k;
        selX.value = sensState.xKey;
      }
      draw();
    };
    selOut.onchange = () => { sensState.resIdx = Number(selOut.value); draw(); };

    const mkL = (vi, el) => { const l = document.createElement("label"); l.className = "gs-lbl"; l.append(T(vi), el); return l; };
    ctrl.append(mkL("Kiểu bảng", modeSel), mkL("Biến thay đổi", selX), lblY2, mkL("Xem kết quả", selOut));
    sync2d();
    body.append(ctrl, host);
    det.append(body);
    det.ontoggle = () => { sensState.open = det.open; if (det.open) draw(); };
    if (det.open) draw();
    return det;
  }

  function renderFinder(box, subject, onPick, onClose) {
    box.innerHTML = "";
    const wrap = document.createElement("div"); wrap.className = "finder-box";
    const head = document.createElement("div"); head.className = "compare-head";
    const h = document.createElement("b"); h.textContent = T("🧭 Tìm dạng bài theo dữ kiện đề cho & đề hỏi");
    const cl = document.createElement("button"); cl.type = "button"; cl.textContent = "✕"; cl.onclick = onClose;
    head.append(h, cl); wrap.append(head);

    const row = document.createElement("div"); row.className = "finder-row";
    const gInp = document.createElement("input"); gInp.type = "search"; gInp.value = finderState.given; gInp.placeholder = T("Đề cho (vd: beta, cổ tức, mệnh giá, nợ)...");
    const aInp = document.createElement("input"); aInp.type = "search"; aInp.value = finderState.ask; aInp.placeholder = T("Đề hỏi (vd: giá cổ phiếu, YTM, tỷ lệ ký quỹ)...");
    row.append(gInp, aInp); wrap.append(row);

    const pills = document.createElement("div"); pills.className = "finder-pills";
    const CLUES = ["lãi suất", "cổ tức", "beta", "ký quỹ", "duration", "quyền chọn", "dòng tiền", "lợi nhuận", "vốn"];
    for (const c of CLUES) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = T(c);
      b.onclick = () => {
        gInp.value = (gInp.value.trim() ? gInp.value.trim() + " " : "") + T(c);
        finderState.given = gInp.value;
        updateHits();
      };
      pills.append(b);
    }
    wrap.append(pills);

    const resBox = document.createElement("div"); resBox.className = "finder-hits";
    wrap.append(resBox);
    box.append(wrap);

    const updateHits = () => {
      finderState.given = gInp.value; finderState.ask = aInp.value;
      resBox.innerHTML = "";
      if (!finderState.given.trim() && !finderState.ask.trim()) {
        const p = document.createElement("p"); p.className = "calc-src";
        p.textContent = T("Nhập dữ kiện đề cho hoặc chỉ tiêu đề hỏi (hoặc bấm nhanh thẻ gợi ý ở trên) để lọc đúng dạng bài.");
        resBox.append(p);
        return;
      }
      const hits = ProblemFinder.findByClues(finderState.given, finderState.ask, subject);
      const cnt = document.createElement("div"); cnt.className = "find-head";
      cnt.textContent = T("Tìm thấy {n} dạng bài phù hợp", { n: hits.length });
      resBox.append(cnt);
      const list = document.createElement("div"); list.className = "hist-list";
      for (const hit of hits.slice(0, 25)) {
        const b = document.createElement("button"); b.type = "button"; b.className = "hist-item finder-hit";
        const top = document.createElement("div"); top.className = "hist-t";
        const tabLabel = T(Calc.TABS.find(x => x[0] === hit.spec.tab)[1]);
        top.textContent = `${T(hit.spec.title)} [${tabLabel}]`;
        const sub = document.createElement("div"); sub.className = "hist-s";
        const parts = [];
        if (hit.matchedGiven.length) parts.push(T("Cho: {x}", { x: hit.matchedGiven.slice(0, 3).join(", ") }));
        if (hit.matchedAsk.length) parts.push(T("Hỏi: {x}", { x: hit.matchedAsk.slice(0, 2).join(", ") }));
        sub.textContent = parts.join(" · ") || Calc.srcOf(hit.spec).join(", ");
        b.append(top, sub);
        b.onclick = () => onPick(hit.spec);
        list.append(b);
      }
      resBox.append(list);
    };

    gInp.oninput = Dom.debounce(updateHits, 120);
    aInp.oninput = Dom.debounce(updateHits, 120);
    updateHits();
    gInp.focus();
  }

  return { renderGoalSeek, renderSensitivity, renderFinder, finderState };
})();
