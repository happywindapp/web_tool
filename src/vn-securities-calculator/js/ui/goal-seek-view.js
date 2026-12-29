// Goal Seek UI mode registered in ResultModes ("🎯 Giải ngược"). State lives in RAM only (shared only via #pako: tool payload).
const GoalSeekView = (() => {
  const states = new Map();
  let lastMeta = null;
  let solveToken = 0;

  const getState = calcId => {
    let st = states.get(calcId);
    if (!st) {
      st = { outLabel: "", inKey: "", targetText: "", targetVal: NaN, userEdited: false, notice: "" };
      states.set(calcId, st);
    }
    return st;
  };

  function fmtNumForInput(val, isPct) {
    if (typeof val !== "number" || !Number.isFinite(val)) return "";
    return Num.fmt(isPct ? val * 100 : val, 8);
  }

  function parseTarget(text, isPct) {
    const s = String(text ?? "").trim();
    if (!s) return NaN;
    const r = Num.read(s);
    if (Number.isNaN(r.value) || !Number.isFinite(r.value)) return NaN;
    return isPct ? r.value / 100 : r.value;
  }

  function syncSelection(st, ins, outs, { resetNotice = false } = {}) {
    const notices = [];
    if (outs.length && (!st.outLabel || !outs.some(o => o.label === st.outLabel))) {
      const had = Boolean(st.outLabel);
      st.outLabel = outs[0].label;
      if (had) notices.push(T("Kết quả đang chọn không còn hiển thị — đã chuyển sang “{name}”.", { name: T(st.outLabel) }));
      st.userEdited = false;
    }
    if (ins.length && (!st.inKey || !ins.some(f => f.k === st.inKey))) {
      const had = Boolean(st.inKey);
      st.inKey = ins[0].k;
      if (had) notices.push(T("Ô nhập đang chọn không còn hiển thị — đã chuyển sang “{name}”.", { name: T(ins[0].label) }));
    }
    const outObj = outs.find(o => o.label === st.outLabel) || null;
    if (outObj && !st.userEdited) {
      st.targetVal = outObj.v;
      st.targetText = fmtNumForInput(outObj.v, Boolean(outObj.pct));
    }
    if (resetNotice || notices.length) st.notice = notices.join(" ");
  }

  function solveInto(resBox, ctx, st, ins, outs) {
    const token = ++solveToken;
    const inField = ins.find(f => f.k === st.inKey);
    const outObj = outs.find(o => o.label === st.outLabel);
    if (!inField || !outObj || !Number.isFinite(st.targetVal)) {
      renderResultBox(resBox, { ready: false }, ctx);
      return;
    }
    const x0 = ctx.vals[inField.k];
    const integer = CalcRunner.isIntegerField(inField);
    const f = x => CalcRunner.outputValue(CalcRunner.run(ctx.spec, { ...ctx.vals, [inField.k]: x }, ctx), outObj.label);
    GoalSeek.solveChunked({
      f, x0, target: st.targetVal, integer,
      isCancelled: () => token !== solveToken || !resBox.isConnected,
      onProgress: n => {
        const p = document.createElement("p");
        p.className = "muted";
        p.textContent = T("Đang tính… đã thử {n} giá trị.", { n });
        resBox.replaceChildren(p);
      },
      onDone: res => renderResultBox(resBox, { ready: true, inField, outObj, x0, res }, ctx),
    });
  }

  function fmtOutVal(outObj, val) {
    return CalcRunner.fmtOutput({ ...outObj, v: val });
  }

  function fmtDelta(outObj, diff) {
    const sign = diff > 0 ? "+" : "";
    return sign + CalcRunner.fmtOutput({ ...outObj, v: diff });
  }

  function fmtInputDelta(inField, dx) {
    const sign = dx > 0 ? "+" : "";
    return sign + CalcRunner.fmtInput(inField, dx);
  }

  function renderResultBox(resBox, solveInfo, ctx) {
    resBox.innerHTML = "";
    const { ready, inField, outObj, x0, res } = solveInfo;
    if (!ready) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = T("Nhập một số mục tiêu hợp lệ để giải ngược.");
      resBox.append(p);
      return;
    }
    if (!res.ok) {
      const box = document.createElement("div");
      box.className = "errs";
      if (res.reason === "unreachable" && res.range) {
        box.textContent = T("Không đạt được: kết quả chỉ chạy từ {a} đến {b} khi ô này đi từ {c} đến {d}.", {
          a: fmtOutVal(outObj, res.range.minY),
          b: fmtOutVal(outObj, res.range.maxY),
          c: CalcRunner.fmtInput(inField, res.range.minX),
          d: CalcRunner.fmtInput(inField, res.range.maxX),
        });
      } else if (res.reason === "no_match" && res.range) {
        box.textContent = T("Không tìm được nghiệm chính xác trong khoảng quét (kết quả chạy từ {a} đến {b} khi ô này đi từ {c} đến {d}).", {
          a: fmtOutVal(outObj, res.range.minY),
          b: fmtOutVal(outObj, res.range.maxY),
          c: CalcRunner.fmtInput(inField, res.range.minX),
          d: CalcRunner.fmtInput(inField, res.range.maxX),
        });
      } else {
        box.textContent = T("Không đạt được: phép tính không trả về kết quả số khi thay đổi ô này.");
      }
      resBox.append(box);
      if (res.nearest) {
        const hint = document.createElement("p");
        hint.className = "muted gs-hint";
        hint.textContent = T("Điểm gần nhất đã thử: {x} → {y} (lệch {d}).", {
          x: CalcRunner.fmtInput(inField, res.nearest.x),
          y: fmtOutVal(outObj, res.nearest.y),
          d: fmtDelta(outObj, res.nearest.diff),
        });
        resBox.append(hint);
      }
      return;
    }

    if (res.roots.length > 1) {
      const h = document.createElement("p");
      h.className = "gs-multi";
      h.textContent = T("Tìm thấy {n} nghiệm (xếp gần giá trị đang nhập trước):", { n: res.roots.length });
      resBox.append(h);
    }

    for (let i = 0; i < res.roots.length; i++) {
      const rt = res.roots[i];
      const card = document.createElement("div");
      card.className = "gs-card" + (i === 0 ? " main" : "");

      const head = document.createElement("div");
      head.className = "gs-card-head";
      const valEl = document.createElement("div");
      valEl.className = "gs-val";
      valEl.textContent = CalcRunner.fmtInput(inField, rt.x);
      head.append(valEl);
      if (rt.approx) {
        const badge = document.createElement("span");
        badge.className = "gs-badge";
        badge.textContent = T("gần đúng");
        head.append(badge);
      }

      const meta = document.createElement("div");
      meta.className = "gs-meta";
      const r1 = document.createElement("div");
      r1.textContent = T("Kết quả kiểm lại: {y}", { y: fmtOutVal(outObj, rt.y) });
      const r2 = document.createElement("div");
      r2.textContent = T("Lệch so với mục tiêu: {d}", { d: fmtDelta(outObj, rt.diff) });
      const r3 = document.createElement("div");
      r3.textContent = T("Chênh so với đang nhập ({x0}): {dx}", { x0: CalcRunner.fmtInput(inField, x0), dx: fmtInputDelta(inField, rt.dx) });
      meta.append(r1, r2, r3);
      if (rt.flat) {
        const r4 = document.createElement("div");
        r4.textContent = T("Mọi giá trị đã thử từ {a} đến {b} đều cho cùng kết quả này.", { a: CalcRunner.fmtInput(inField, rt.flat.from), b: CalcRunner.fmtInput(inField, rt.flat.to) });
        meta.append(r4);
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = i === 0 ? "main" : "";
      btn.textContent = T("Áp dụng vào đầu vào");
      btn.onclick = () => {
        if (typeof ctx.applyInput === "function") ctx.applyInput(inField.k, rt.x);
      };

      card.append(head, meta, btn);
      resBox.append(card);
    }
  }

  function render(box, ctx) {
    lastMeta = ctx;
    const ins = CalcRunner.inputs(ctx.spec, ctx.vals);
    const outs = CalcRunner.outputs(ctx.res);
    const st = getState(ctx.spec.id);

    if (!ins.length) {
      box.innerHTML = `<div class="errs"></div>`;
      box.firstChild.textContent = T("Phép tính này không có ô số nào để giải ngược.");
      return;
    }
    if (!outs.length) {
      box.innerHTML = `<div class="errs"></div>`;
      box.firstChild.textContent = ctx.res && ctx.res.errors && ctx.res.errors.length
        ? ctx.res.errors.join(" ")
        : T("Chưa có kết quả số hợp lệ — kiểm tra lại dữ liệu đầu vào.");
      return;
    }

    syncSelection(st, ins, outs);
    const curOut = outs.find(o => o.label === st.outLabel) || outs[0];
    const isPctOut = Boolean(curOut && curOut.pct);

    // Keep input focus when refreshing after typing in the target box.
    const lang = I18n.lang;
    const existing = box.querySelector(".gs-wrap");
    if (existing && existing.dataset.calc === ctx.spec.id && existing.dataset.lang === lang) {
      const targetIn = existing.querySelector("#gsTarget");
      const outSel = existing.querySelector("#gsOut");
      const inSel = existing.querySelector("#gsIn");
      const unitEl = existing.querySelector(".gs-unit");
      const noteEl = existing.querySelector(".gs-notice");
      const resBox = existing.querySelector(".gs-results");
      if (outSel && inSel && targetIn && resBox) {
        if (noteEl) { noteEl.textContent = st.notice; noteEl.hidden = !st.notice; }
        if (unitEl) unitEl.textContent = isPctOut ? "%" : (curOut.unit ? T(curOut.unit) : "");
        if (outSel.options.length !== outs.length || [...outSel.options].some((o, i) => o.value !== outs[i].label)) {
          outSel.innerHTML = "";
          for (const o of outs) outSel.add(new Option(T(o.label), o.label));
        }
        outSel.value = st.outLabel;
        if (inSel.options.length !== ins.length || [...inSel.options].some((o, i) => o.value !== ins[i].k)) {
          inSel.innerHTML = "";
          for (const f of ins) inSel.add(new Option(T(f.label), f.k));
        }
        inSel.value = st.inKey;
        if (document.activeElement !== targetIn && !st.userEdited) targetIn.value = st.targetText;
        solveInto(resBox, ctx, st, ins, outs);
        return;
      }
    }

    box.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "gs-wrap";
    wrap.dataset.calc = ctx.spec.id;
    wrap.dataset.lang = lang;

    const noteEl = document.createElement("div");
    noteEl.className = "gs-notice";
    noteEl.textContent = st.notice;
    noteEl.hidden = !st.notice;

    const sentence = document.createElement("div");
    sentence.className = "gs-form";

    const lWant = document.createElement("label");
    lWant.htmlFor = "gsOut";
    lWant.textContent = T("Muốn");
    const outSel = document.createElement("select");
    outSel.id = "gsOut";
    for (const o of outs) outSel.add(new Option(T(o.label), o.label));
    outSel.value = st.outLabel;

    const lEq = document.createElement("label");
    lEq.htmlFor = "gsTarget";
    lEq.textContent = T("bằng");
    const tWrap = document.createElement("div");
    tWrap.className = "unit-wrap gs-target-wrap";
    const targetIn = document.createElement("input");
    targetIn.id = "gsTarget";
    targetIn.type = "text";
    targetIn.inputMode = "decimal";
    targetIn.autocomplete = "off";
    targetIn.value = st.targetText;
    const unitEl = document.createElement("span");
    unitEl.className = "unit gs-unit";
    unitEl.textContent = isPctOut ? "%" : (curOut.unit ? T(curOut.unit) : "");
    tWrap.append(targetIn, unitEl);

    const lBy = document.createElement("label");
    lBy.htmlFor = "gsIn";
    lBy.textContent = T("Bằng cách đổi");
    const inSel = document.createElement("select");
    inSel.id = "gsIn";
    for (const f of ins) inSel.add(new Option(T(f.label), f.k));
    inSel.value = st.inKey;

    sentence.append(lWant, outSel, lEq, tWrap, lBy, inSel);

    const resBox = document.createElement("div");
    resBox.className = "gs-results";

    const hint = document.createElement("p");
    hint.className = "muted gs-footnote";
    hint.textContent = T("Mọi nghiệm đều được chạy lại qua phép tính thật trước khi hiển thị.");

    const update = () => {
      const c = lastMeta || ctx;
      solveInto(resBox, c, st, CalcRunner.inputs(c.spec, c.vals), CalcRunner.outputs(c.res));
    };

    outSel.onchange = () => {
      st.outLabel = outSel.value;
      st.notice = "";
      st.userEdited = false;
      const o = CalcRunner.outputs((lastMeta || ctx).res).find(x => x.label === st.outLabel);
      if (o) {
        st.targetVal = o.v;
        st.targetText = fmtNumForInput(o.v, Boolean(o.pct));
        targetIn.value = st.targetText;
        unitEl.textContent = o.pct ? "%" : (o.unit ? T(o.unit) : "");
      }
      noteEl.hidden = true;
      update();
    };
    inSel.onchange = () => {
      st.inKey = inSel.value;
      st.notice = "";
      noteEl.hidden = true;
      update();
    };
    targetIn.oninput = () => {
      st.targetText = targetIn.value;
      st.userEdited = true;
      const o = CalcRunner.outputs((lastMeta || ctx).res).find(x => x.label === st.outLabel);
      st.targetVal = parseTarget(targetIn.value, Boolean(o && o.pct));
      update();
    };

    wrap.append(noteEl, sentence, resBox, hint);
    box.append(wrap);
    update();
  }

  function getShare(ctx) {
    if (!ctx || !ctx.spec) return null;
    const st = states.get(ctx.spec.id);
    if (!st || !st.outLabel || !st.inKey || !Number.isFinite(st.targetVal)) return null;
    return { mode: "goal", out: st.outLabel, in: st.inKey, target: st.targetVal };
  }

  function applyShare(tool, ctx) {
    if (!tool || tool.mode !== "goal" || !ctx || !ctx.spec) return false;
    if (typeof tool.out !== "string" || !tool.out) return false;
    if (typeof tool.in !== "string" || !tool.in) return false;
    if (typeof tool.target !== "number" || !Number.isFinite(tool.target)) return false;
    const ins = CalcRunner.inputs(ctx.spec, ctx.vals);
    const outs = CalcRunner.outputs(ctx.res);
    const inOk = ins.some(f => f.k === tool.in);
    const outObj = outs.find(o => o.label === tool.out);
    if (!inOk || !outObj) return false;
    const st = getState(ctx.spec.id);
    st.outLabel = tool.out;
    st.inKey = tool.in;
    st.targetVal = tool.target;
    st.targetText = fmtNumForInput(tool.target, Boolean(outObj.pct));
    st.userEdited = true;
    st.notice = "";
    return true;
  }

  ResultModes.register({
    id: "goal",
    label: "🎯 Giải ngược",
    title: "Tìm giá trị ô đầu vào để kết quả đạt mục tiêu",
    enabled: ctx => {
      if (!ctx || !ctx.spec) return { ok: false, reason: "Chưa chọn phép tính." };
      if (!CalcRunner.inputs(ctx.spec, ctx.vals).length) {
        return { ok: false, reason: "Phép tính này không có ô số nào để giải ngược." };
      }
      return { ok: true, reason: "" };
    },
    render,
    getShare,
    applyShare,
  });

  return { render, getShare, applyShare, getState };
})();
