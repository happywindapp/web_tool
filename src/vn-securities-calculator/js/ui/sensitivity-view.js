// Sensitivity Table UI mode registered in ResultModes ("📈 Độ nhạy"). RAM-only state; shareable via #pako: tool payload.
const SensView = (() => {
  const states = new Map();
  let runToken = 0;
  let lastCtx = null;

  const getState = calcId => {
    let st = states.get(calcId);
    if (!st) {
      st = { kind: "1d", size: 7, xKey: "", yKey: "", outLabels: [], chartOut: "", rangeX: null, rangeY: null, textX: null, textY: null, auto: { x: true, y: true }, base: {}, notice: "" };
      states.set(calcId, st);
    }
    return st;
  };

  const toDisp = (field, val) => (field && field.type === "pct" ? Sensitivity.cleanNum(val * 100) : val);
  const fromDisp = (field, val) => (field && field.type === "pct" ? val / 100 : val);
  const fmtDispInput = (field, val) => Num.fmt(toDisp(field, val), 8);
  const parseDisp = (field, text) => {
    const s = String(text ?? "").trim();
    if (!s) return NaN;
    const r = Num.read(s);
    if (Number.isNaN(r.value) || !Number.isFinite(r.value)) return NaN;
    return fromDisp(field, r.value);
  };
  const fmtAxisVal = (field, x) => {
    if (!Number.isFinite(x)) return "—";
    if (field && field.type === "pct") return Num.pct(x, 4);
    return Num.fmt(x, CalcRunner.isIntegerField(field) ? 0 : (Math.abs(x) < 100 ? 2 : 0));
  };
  const fmtOutCell = (outObj, v) => (outObj && outObj.pct ? Num.pct(v, outObj.d) : Num.fmt(v, outObj ? outObj.d : 2));
  const fmtCsvVal = (outObj, v) => (outObj && outObj.pct ? Sensitivity.cleanNum(v * 100) : Sensitivity.cleanNum(v));
  const toTextRange = (field, r) => ({ from: fmtDispInput(field, r.from), to: fmtDispInput(field, r.to), step: fmtDispInput(field, r.step) });

  function resetAxis(st, axis, field, x0, count) {
    const r = Sensitivity.defaultRange(field, x0, count);
    st.auto[axis] = true;
    st.base[axis] = x0;
    if (axis === "x") { st.rangeX = { from: r.from, to: r.to, step: r.step }; st.textX = toTextRange(field, r); }
    else { st.rangeY = { from: r.from, to: r.to, step: r.step }; st.textY = toTextRange(field, r); }
  }

  function syncSelection(st, ins, outs, vals) {
    const notes = [];
    if (st.kind === "2d" && ins.length < 2) st.kind = "1d";
    if (ins.length && (!st.xKey || !ins.some(f => f.k === st.xKey))) {
      if (st.xKey) notes.push(T("Ô biến X đang chọn không còn hiển thị — đã đổi sang “{name}”.", { name: T(ins[0].label) }));
      st.xKey = ins[0].k;
      resetAxis(st, "x", ins[0], vals[ins[0].k], st.size);
    }
    if (!st.rangeX && st.xKey) {
      const fx = ins.find(f => f.k === st.xKey);
      if (fx) resetAxis(st, "x", fx, vals[fx.k], st.size);
    }
    if (ins.length >= 2 && (!st.yKey || st.yKey === st.xKey || !ins.some(f => f.k === st.yKey))) {
      const alt = ins.find(f => f.k !== st.xKey) || ins[0];
      st.yKey = alt.k;
      resetAxis(st, "y", alt, vals[alt.k], st.size);
    }
    if (st.yKey && !st.rangeY) {
      const fy = ins.find(f => f.k === st.yKey);
      if (fy) resetAxis(st, "y", fy, vals[fy.k], st.size);
    }
    for (const [axis, key] of [["x", st.xKey], ["y", st.yKey]]) {
      const f = ins.find(x => x.k === key);
      if (f && st.auto[axis] && st.base[axis] !== vals[key]) resetAxis(st, axis, f, vals[key], st.size);
    }
    const validOuts = st.outLabels.filter(l => outs.some(o => o.label === l)).slice(0, Sensitivity.MAX_OUTS);
    if (!validOuts.length && outs.length) {
      if (st.outLabels.length) notes.push(T("Kết quả đang chọn không còn hiển thị — đã chuyển sang “{name}”.", { name: T(outs[0].label) }));
      st.outLabels = [outs[0].label];
    } else st.outLabels = validOuts;
    if (!st.outLabels.includes(st.chartOut)) st.chartOut = st.outLabels[0] || "";
    if (notes.length) st.notice = notes.join(" ");
  }

  function makeRangeInputs(field, axis, st, onEdit, onReset) {
    const row = document.createElement("div"); row.className = "sens-range";
    const lbl = document.createElement("span"); lbl.className = "sens-range-lbl";
    lbl.textContent = axis === "x" ? T("Dải X") : T("Dải Y");
    const tr = axis === "x" ? st.textX : st.textY;
    const u = field.type === "pct" ? "%" : (field.unit ? T(field.unit) : "");
    const inputs = {};
    for (const [k, name] of [["from", T("Từ")], ["to", T("Đến")], ["step", T("Bước")]]) {
      const wrap = document.createElement("label"); wrap.className = "sens-rf";
      const sp = document.createElement("span"); sp.textContent = name;
      const inp = document.createElement("input");
      inp.type = "text"; inp.inputMode = "decimal"; inp.autocomplete = "off";
      inp.dataset.axis = axis; inp.dataset.part = k; inp.value = tr ? tr[k] : "";
      inp.oninput = () => onEdit(axis, k, inp.value);
      inputs[k] = inp;
      wrap.append(sp, inp);
      row.append(wrap);
    }
    row.prepend(lbl);
    if (u) { const un = document.createElement("span"); un.className = "sens-unit"; un.textContent = u; row.append(un); }
    const rst = document.createElement("button"); rst.type = "button"; rst.className = "sens-rst";
    rst.textContent = field.type === "pct" ? T("↺ Mặc định") : T("±10%");
    rst.title = T("Đặt lại dải mặc định quanh giá trị hiện tại");
    rst.onclick = onReset;
    row.append(rst);
    return row;
  }

  function renderExportBar(wrap, getData, ctx, say) {
    const bar = document.createElement("div"); bar.className = "sens-acts";
    const prog = document.createElement("span"); prog.className = "muted sens-prog";
    const btnTsv = document.createElement("button"); btnTsv.type = "button"; btnTsv.textContent = T("📊 Chép Excel"); btnTsv.disabled = true;
    const btnCsv = document.createElement("button"); btnCsv.type = "button"; btnCsv.textContent = T("⬇ Tải CSV"); btnCsv.disabled = true;
    btnTsv.onclick = async () => {
      const d = getData(); if (!d) return;
      const ok = await Dom.copy(SecTable.tsv(d.headers, d.rows));
      say(ok ? "good" : "bad", ok ? "✔ Đã chép bảng độ nhạy dạng Excel (TSV)." : "Trình duyệt chặn clipboard — chưa chép được.");
    };
    btnCsv.onclick = () => {
      const d = getData(); if (!d) return;
      Dom.download(SecTable.csv(d.headers, d.rows), `${ctx.spec.id}-sensitivity.csv`, "text/csv;charset=utf-8");
      say("good", "✔ Đã tải bảng độ nhạy CSV.");
    };
    bar.append(btnTsv, btnCsv, prog);
    wrap.append(bar);
    return { prog, ready: () => { btnTsv.disabled = false; btnCsv.disabled = false; } };
  }

  function setErrCell(td, err, errNote) {
    td.textContent = "—";
    td.classList.add("sens-err");
    td.title = err;
    td.setAttribute("aria-label", err);
    td.tabIndex = 0;
    const show = () => { errNote.textContent = err; errNote.hidden = false; };
    td.onclick = show;
    td.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } };
  }

  function runAndRender(outArea, ctx, st, ins, outs) {
    const token = ++runToken;
    const isCancelled = () => token !== runToken || !outArea.isConnected;
    outArea.innerHTML = "";
    const fx = ins.find(f => f.k === st.xKey);
    const fy = ins.find(f => f.k === st.yKey);
    if (!fx || !st.rangeX || !st.outLabels.length) return;

    const xBuild = Sensitivity.buildValues({ ...st.rangeX, integer: CalcRunner.isIntegerField(fx), anchor: ctx.vals[fx.k], max: Sensitivity.MAX_POINTS });
    if (xBuild.error) { const e = document.createElement("div"); e.className = "errs"; e.textContent = xBuild.error; outArea.append(e); return; }
    let yBuild = null;
    if (st.kind === "2d") {
      if (!fy || !st.rangeY) return;
      yBuild = Sensitivity.buildValues({ ...st.rangeY, integer: CalcRunner.isIntegerField(fy), anchor: ctx.vals[fy.k], max: Sensitivity.MAX_POINTS });
      if (yBuild.error) { const e = document.createElement("div"); e.className = "errs"; e.textContent = yBuild.error; outArea.append(e); return; }
    }
    if (xBuild.truncated || (yBuild && yBuild.truncated)) {
      const w = document.createElement("div"); w.className = "sens-notice";
      w.textContent = T("Đã giới hạn tối đa {n} giá trị mỗi chiều — tăng bước để bao phủ hết khoảng.", { n: Sensitivity.MAX_POINTS });
      outArea.append(w);
    }

    const xs = xBuild.values;
    const errNote = document.createElement("div"); errNote.className = "sens-err-note"; errNote.hidden = true;
    let exportData = null;
    const exp = renderExportBar(outArea, () => exportData, ctx, ctx.say || (() => {}));
    const prog = exp.prog;

    const tblWrap = document.createElement("div"); tblWrap.className = "tbl-wrap sens-tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid sens-grid";
    tblWrap.append(tbl); outArea.append(tblWrap, errNote);

    const chartBox = document.createElement("div"); chartBox.className = "chart-box sens-chart"; chartBox.hidden = true;
    outArea.append(chartBox);

    if (st.kind === "1d") {
      const labels = st.outLabels.slice(0, Sensitivity.MAX_OUTS);
      const outObjs = labels.map(l => outs.find(o => o.label === l)).filter(Boolean);
      const headers = [T(fx.label), ...outObjs.map(o => T(o.label))];
      tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
      headers.forEach(h => { const th = document.createElement("th"); th.textContent = h; tbl.tHead.rows[0].append(th); });
      const baseX = ctx.vals[fx.k];
      const trs = xs.map(x => {
        const tr = document.createElement("tr");
        if (Math.abs(x - baseX) <= 1e-12) tr.className = "sens-cur-row";
        const td0 = document.createElement("td"); td0.className = "l sens-sticky"; td0.textContent = fmtAxisVal(fx, x);
        tr.append(td0);
        outObjs.forEach(() => { const td = document.createElement("td"); td.textContent = "…"; tr.append(td); });
        tbl.tBodies[0].append(tr);
        return tr;
      });
      const rowsData = new Array(xs.length);
      Sensitivity.runChunked({
        total: xs.length, isCancelled,
        onProgress: (done, total) => { prog.textContent = done < total ? T("Đang tính… {d}/{t}", { d: done, t: total }) : ""; },
        runAt: i => {
          const ev = Sensitivity.evalPoint(ctx.spec, ctx.vals, ctx, { [fx.k]: xs[i] }, outObjs.map(o => o.label));
          rowsData[i] = ev.cells;
          ev.cells.forEach((cell, j) => {
            const td = trs[i].cells[j + 1];
            if (cell.ok) td.textContent = fmtOutCell(outObjs[j], cell.v);
            else setErrCell(td, cell.err, errNote);
          });
        },
        onDone: () => {
          const csvRows = xs.map((x, i) => [toDisp(fx, x), ...rowsData[i].map((c, j) => c.ok ? fmtCsvVal(outObjs[j], c.v) : "")]);
          exportData = { headers, rows: csvRows };
          exp.ready();
          renderOneWayChart(chartBox, fx, xs, outObjs, rowsData, st, baseX);
        },
      });
    } else {
      const ys = yBuild.values;
      const outObj = outs.find(o => o.label === st.outLabels[0]) || outs[0];
      const baseX = ctx.vals[fx.k], baseY = ctx.vals[fy.k], baseVal = outObj.v;
      const headers = [`${T(fy.label)} \\ ${T(fx.label)}`, ...xs.map(x => fmtAxisVal(fx, x))];
      tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
      headers.forEach((h, i) => {
        const th = document.createElement("th");
        if (i === 0) {
          th.className = "sens-sticky";
          th.title = h;
          const sy = document.createElement("span"); sy.textContent = "↓ " + T(fy.label);
          const sx = document.createElement("span"); sx.textContent = "→ " + T(fx.label);
          th.append(sy, sx);
        } else th.textContent = h;
        tbl.tHead.rows[0].append(th);
      });
      const trs = ys.map(y => {
        const tr = document.createElement("tr");
        const td0 = document.createElement("td"); td0.className = "l sens-sticky"; td0.textContent = fmtAxisVal(fy, y);
        tr.append(td0);
        xs.forEach(() => { const td = document.createElement("td"); td.textContent = "…"; tr.append(td); });
        tbl.tBodies[0].append(tr);
        return tr;
      });
      const grid = ys.map(() => new Array(xs.length));
      const total = ys.length * xs.length;
      let maxAbsDiff = 0;
      Sensitivity.runChunked({
        total, isCancelled,
        onProgress: (done, tot) => { prog.textContent = done < tot ? T("Đang tính… {d}/{t}", { d: done, t: tot }) : ""; },
        runAt: k => {
          const r = Math.floor(k / xs.length), c = k % xs.length;
          const cell = Sensitivity.evalPoint(ctx.spec, ctx.vals, ctx, { [fx.k]: xs[c], [fy.k]: ys[r] }, [outObj.label]).cells[0];
          grid[r][c] = cell;
          const td = trs[r].cells[c + 1];
          if (Math.abs(xs[c] - baseX) <= 1e-12 && Math.abs(ys[r] - baseY) <= 1e-12) td.classList.add("sens-cur-cell");
          if (cell.ok) {
            td.textContent = fmtOutCell(outObj, cell.v);
            const d = Math.abs(cell.v - baseVal);
            if (d > maxAbsDiff) maxAbsDiff = d;
          } else setErrCell(td, cell.err, errNote);
        },
        onDone: () => {
          for (let r = 0; r < ys.length; r++) {
            for (let c = 0; c < xs.length; c++) {
              const cell = grid[r][c];
              if (!cell || !cell.ok) continue;
              const lvl = Sensitivity.heatLevel(cell.v, baseVal, maxAbsDiff);
              if (lvl !== 0) trs[r].cells[c + 1].classList.add(lvl > 0 ? `sens-pos-${lvl}` : `sens-neg-${-lvl}`);
            }
          }
          const csvRows = ys.map((y, r) => [toDisp(fy, y), ...grid[r].map(c => c && c.ok ? fmtCsvVal(outObj, c.v) : "")]);
          exportData = { headers: [headers[0], ...xs.map(x => toDisp(fx, x))], rows: csvRows };
          exp.ready();
        },
      });
    }
  }

  function renderOneWayChart(chartBox, fx, xs, outObjs, rowsData, st, baseX) {
    if (!outObjs.length) { chartBox.hidden = true; return; }
    if (!outObjs.some(o => o.label === st.chartOut)) st.chartOut = outObjs[0].label;
    const draw = () => {
      const idx = outObjs.findIndex(o => o.label === st.chartOut);
      const outObj = outObjs[idx];
      const pts = [];
      for (let i = 0; i < xs.length; i++) {
        const c = rowsData[i] && rowsData[i][idx];
        if (c && c.ok) pts.push({ x: xs[i], y: c.v });
      }
      chartBox.innerHTML = "";
      if (pts.length < 2) { chartBox.hidden = true; return; }
      chartBox.hidden = false;
      const head = document.createElement("div"); head.className = "sens-chart-head";
      const h3 = document.createElement("h3"); h3.textContent = T("Biểu đồ: {y} theo {x}", { y: T(outObj.label), x: T(fx.label) });
      head.append(h3);
      if (outObjs.length > 1) {
        const pick = document.createElement("select");
        outObjs.forEach(o => pick.add(new Option(T(o.label), o.label)));
        pick.value = st.chartOut;
        pick.onchange = () => { st.chartOut = pick.value; draw(); };
        head.append(pick);
      }
      const svgWrap = document.createElement("div");
      svgWrap.innerHTML = LineChartSvg.build({
        points: pts,
        includeZero: false,
        markX: baseX,
        xLabel: fx.type === "pct" ? "%" : (fx.unit ? T(fx.unit) : ""),
        yLabel: T(outObj.label),
        xFmt: v => fmtAxisVal(fx, v),
        yFmt: v => fmtOutCell(outObj, v),
      });
      chartBox.append(head, svgWrap);
    };
    draw();
  }

  function render(box, ctx) {
    lastCtx = ctx;
    const ins = CalcRunner.inputs(ctx.spec, ctx.vals);
    const outs = CalcRunner.outputs(ctx.res);
    const st = getState(ctx.spec.id);
    if (!ins.length) {
      runToken++;
      box.innerHTML = `<div class="errs"></div>`;
      box.firstChild.textContent = T("Phép tính này không có ô số nào để phân tích độ nhạy.");
      return;
    }
    if (!outs.length) {
      runToken++;
      box.innerHTML = `<div class="errs"></div>`;
      box.firstChild.textContent = ctx.res && ctx.res.errors && ctx.res.errors.length
        ? ctx.res.errors.join(" ")
        : T("Chưa có kết quả số hợp lệ — kiểm tra lại dữ liệu đầu vào.");
      return;
    }

    syncSelection(st, ins, outs, ctx.vals);
    const lang = I18n.lang;
    const existing = box.querySelector(".sens-wrap");
    if (existing && existing.dataset.lang !== lang) {
      const fxL = ins.find(f => f.k === st.xKey);
      const fyL = ins.find(f => f.k === st.yKey);
      if (fxL && st.rangeX && Number.isFinite(st.rangeX.from) && Number.isFinite(st.rangeX.to) && Number.isFinite(st.rangeX.step)) st.textX = toTextRange(fxL, st.rangeX);
      if (fyL && st.rangeY && Number.isFinite(st.rangeY.from) && Number.isFinite(st.rangeY.to) && Number.isFinite(st.rangeY.step)) st.textY = toTextRange(fyL, st.rangeY);
    }
    const activeEl = document.activeElement;
    if (existing && existing.dataset.calc === ctx.spec.id && existing.dataset.lang === lang && activeEl && existing.contains(activeEl) && activeEl.dataset.part) {
      const outArea = existing.querySelector(".sens-out");
      if (outArea) { runAndRender(outArea, ctx, st, ins, outs); return; }
    }

    box.innerHTML = "";
    const wrap = document.createElement("div"); wrap.className = "sens-wrap";
    wrap.dataset.calc = ctx.spec.id; wrap.dataset.lang = lang;

    const noteEl = document.createElement("div"); noteEl.className = "sens-notice";
    noteEl.textContent = st.notice; noteEl.hidden = !st.notice;

    const ctrl = document.createElement("div"); ctrl.className = "sens-ctrl";
    const segRow = document.createElement("div"); segRow.className = "sens-top-row";
    const seg = document.createElement("span"); seg.className = "seg";
    const b1 = document.createElement("button"); b1.type = "button"; b1.textContent = T("1 biến"); b1.classList.toggle("on", st.kind === "1d");
    const b2 = document.createElement("button"); b2.type = "button"; b2.textContent = T("2 biến"); b2.classList.toggle("on", st.kind === "2d");
    b2.disabled = ins.length < 2;
    if (b2.disabled) b2.title = T("Cần ít nhất 2 ô số đang hiển thị để lập bảng 2 biến.");
    b1.onclick = () => { if (st.kind !== "1d") { st.kind = "1d"; render(box, lastCtx || ctx); } };
    b2.onclick = () => { if (st.kind !== "2d" && ins.length >= 2) { st.kind = "2d"; render(box, lastCtx || ctx); } };
    seg.append(b1, b2);
    segRow.append(seg);

    const sizeSel = document.createElement("select"); sizeSel.className = "sens-size";
    sizeSel.title = T("Số điểm mỗi chiều");
    const sizes = st.kind === "2d" ? [7, 9, 11] : [5, 7, 9, 11];
    if (!sizes.includes(st.size)) st.size = 7;
    sizes.forEach(n => sizeSel.add(new Option(st.kind === "2d" ? `${n}×${n}` : T("{n} điểm", { n }), String(n))));
    sizeSel.value = String(st.size);
    sizeSel.onchange = () => {
      st.size = Number(sizeSel.value);
      const c = lastCtx || ctx;
      const fx = ins.find(f => f.k === st.xKey); if (fx) resetAxis(st, "x", fx, c.vals[fx.k], st.size);
      const fy = ins.find(f => f.k === st.yKey); if (fy) resetAxis(st, "y", fy, c.vals[fy.k], st.size);
      render(box, c);
    };
    segRow.append(sizeSel);
    ctrl.append(segRow);

    const pickRow = document.createElement("div"); pickRow.className = "sens-picks";
    const addSelect = (lblText, items, val, onChg) => {
      const l = document.createElement("label"); l.textContent = lblText;
      const s = document.createElement("select");
      items.forEach(([v, txt]) => s.add(new Option(txt, v)));
      s.value = val; s.onchange = () => onChg(s.value);
      pickRow.append(l, s);
      return s;
    };
    addSelect(st.kind === "2d" ? T("Biến cột (X)") : T("Biến (X)"), ins.map(f => [f.k, T(f.label)]), st.xKey, v => {
      if (st.kind === "2d" && v === st.yKey) st.yKey = st.xKey;
      st.xKey = v; st.notice = "";
      const fx = ins.find(f => f.k === st.xKey); if (fx) resetAxis(st, "x", fx, (lastCtx || ctx).vals[fx.k], st.size);
      const fy = ins.find(f => f.k === st.yKey); if (fy && st.kind === "2d") resetAxis(st, "y", fy, (lastCtx || ctx).vals[fy.k], st.size);
      render(box, lastCtx || ctx);
    });
    if (st.kind === "2d") {
      addSelect(T("Biến hàng (Y)"), ins.map(f => [f.k, T(f.label)]), st.yKey, v => {
        if (v === st.xKey) st.xKey = st.yKey;
        st.yKey = v; st.notice = "";
        const fx = ins.find(f => f.k === st.xKey); if (fx) resetAxis(st, "x", fx, (lastCtx || ctx).vals[fx.k], st.size);
        const fy = ins.find(f => f.k === st.yKey); if (fy) resetAxis(st, "y", fy, (lastCtx || ctx).vals[fy.k], st.size);
        render(box, lastCtx || ctx);
      });
      addSelect(T("Kết quả"), outs.map(o => [o.label, T(o.label)]), st.outLabels[0], v => {
        st.outLabels = [v]; st.chartOut = v; st.notice = ""; render(box, lastCtx || ctx);
      });
    }
    ctrl.append(pickRow);

    if (st.kind === "1d") {
      const outBox = document.createElement("div"); outBox.className = "sens-outs";
      const outLbl = document.createElement("span"); outLbl.className = "sens-outs-lbl";
      outLbl.textContent = T("Kết quả (chọn tối đa 3):");
      outBox.append(outLbl);
      const chips = document.createElement("div"); chips.className = "sens-out-chips";
      outs.forEach(o => {
        const checked = st.outLabels.includes(o.label);
        const lb = document.createElement("label"); lb.className = "sens-chip" + (checked ? " on" : "");
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = checked;
        cb.disabled = !checked && st.outLabels.length >= Sensitivity.MAX_OUTS;
        cb.onchange = () => {
          if (cb.checked && st.outLabels.length < Sensitivity.MAX_OUTS) st.outLabels = [...st.outLabels, o.label];
          else if (!cb.checked && st.outLabels.length > 1) st.outLabels = st.outLabels.filter(l => l !== o.label);
          st.notice = ""; render(box, lastCtx || ctx);
        };
        lb.append(cb, document.createTextNode(T(o.label)));
        chips.append(lb);
      });
      outBox.append(chips); ctrl.append(outBox);
    }

    const outArea = document.createElement("div"); outArea.className = "sens-out";
    const onRangeEdit = (axis, part, text) => {
      const f = ins.find(x => x.k === (axis === "x" ? st.xKey : st.yKey));
      const tr = axis === "x" ? st.textX : st.textY;
      const rg = axis === "x" ? st.rangeX : st.rangeY;
      st.auto[axis] = false;
      if (tr) tr[part] = text;
      if (rg && f) rg[part] = parseDisp(f, text);
      runAndRender(outArea, lastCtx || ctx, st, CalcRunner.inputs((lastCtx || ctx).spec, (lastCtx || ctx).vals), CalcRunner.outputs((lastCtx || ctx).res));
    };
    const fx = ins.find(f => f.k === st.xKey);
    if (fx) ctrl.append(makeRangeInputs(fx, "x", st, onRangeEdit, () => { resetAxis(st, "x", fx, (lastCtx || ctx).vals[fx.k], st.size); render(box, lastCtx || ctx); }));
    if (st.kind === "2d") {
      const fy = ins.find(f => f.k === st.yKey);
      if (fy) ctrl.append(makeRangeInputs(fy, "y", st, onRangeEdit, () => { resetAxis(st, "y", fy, (lastCtx || ctx).vals[fy.k], st.size); render(box, lastCtx || ctx); }));
    }

    const foot = document.createElement("p"); foot.className = "muted sens-footnote";
    foot.textContent = T("Chỉ đổi các ô đã chọn, giữ nguyên mọi ô khác.");

    wrap.append(noteEl, ctrl, outArea, foot);
    box.append(wrap);
    runAndRender(outArea, ctx, st, ins, outs);
  }

  function validTriple(arr) {
    return Array.isArray(arr) && arr.length === 3 && arr.every(v => typeof v === "number" && Number.isFinite(v)) && arr[2] > 0 && arr[0] <= arr[1];
  }

  function getShare(ctx) {
    if (!ctx || !ctx.spec) return null;
    const st = states.get(ctx.spec.id);
    if (!st || !st.xKey || !st.outLabels.length || !st.rangeX) return null;
    const range = { size: st.size, x: [st.rangeX.from, st.rangeX.to, st.rangeX.step] };
    if (st.kind === "2d" && st.yKey && st.rangeY) range.y = [st.rangeY.from, st.rangeY.to, st.rangeY.step];
    return { mode: "sens", x: st.xKey, y: st.kind === "2d" ? st.yKey : null, out: st.outLabels[0], range };
  }

  function markShared(st, axis, field, x0) {
    const rg = axis === "x" ? st.rangeX : st.rangeY, d = Sensitivity.defaultRange(field, x0, st.size);
    st.auto[axis] = ["from", "to", "step"].every(k => Math.abs(rg[k] - d[k]) <= 1e-12 * Math.max(1, Math.abs(d[k])));
    st.base[axis] = x0;
  }

  function applyShare(tool, ctx) {
    if (!tool || tool.mode !== "sens" || !ctx || !ctx.spec) return false;
    if (typeof tool.x !== "string" || typeof tool.out !== "string") return false;
    if (!tool.range || typeof tool.range !== "object" || !validTriple(tool.range.x)) return false;
    const ins = CalcRunner.inputs(ctx.spec, ctx.vals);
    const outs = CalcRunner.outputs(ctx.res);
    const fx = ins.find(f => f.k === tool.x);
    if (!fx || !outs.some(o => o.label === tool.out)) return false;
    const is2d = tool.y != null;
    let fy = null;
    if (is2d) {
      if (typeof tool.y !== "string" || tool.y === tool.x || !validTriple(tool.range.y)) return false;
      fy = ins.find(f => f.k === tool.y);
      if (!fy) return false;
    }
    const sz = tool.range.size;
    const validSizes = is2d ? [7, 9, 11] : [5, 7, 9, 11];
    const size = validSizes.includes(sz) ? sz : 7;
    const st = getState(ctx.spec.id);
    st.kind = is2d ? "2d" : "1d";
    st.size = size;
    st.xKey = fx.k;
    st.rangeX = { from: tool.range.x[0], to: tool.range.x[1], step: tool.range.x[2] };
    st.textX = toTextRange(fx, st.rangeX);
    markShared(st, "x", fx, ctx.vals[fx.k]);
    if (is2d && fy) {
      st.yKey = fy.k;
      st.rangeY = { from: tool.range.y[0], to: tool.range.y[1], step: tool.range.y[2] };
      st.textY = toTextRange(fy, st.rangeY);
      markShared(st, "y", fy, ctx.vals[fy.k]);
    }
    st.outLabels = [tool.out];
    st.chartOut = tool.out;
    st.notice = "";
    return true;
  }

  ResultModes.register({
    id: "sens",
    label: "📈 Độ nhạy",
    title: "Lập bảng độ nhạy 1 hoặc 2 biến quanh giá trị hiện tại",
    enabled: ctx => {
      if (!ctx || !ctx.spec) return { ok: false, reason: "Chưa chọn phép tính." };
      if (!CalcRunner.inputs(ctx.spec, ctx.vals).length) {
        return { ok: false, reason: "Phép tính này không có ô số nào để phân tích độ nhạy." };
      }
      return { ok: true, reason: "" };
    },
    render,
    getShare,
    applyShare,
  });

  return { render, getShare, applyShare, getState };
})();
