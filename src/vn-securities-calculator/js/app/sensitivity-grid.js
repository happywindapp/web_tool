// Pure 1-var and 2-var sensitivity table engine using CalcRunner, with chunked execution (12 ms budget) and cancellation.
const Sensitivity = (() => {
  const MAX_POINTS = 11;
  const MAX_OUTS = 3;
  const CHUNK_MS = 12;

  const cleanNum = x => (Object.is(x, -0) ? 0 : Number(x.toPrecision(12)));

  // Largest 1 / 2 / 2.5 / 5 × 10^k step not above max.
  function niceStep(max) {
    const p = 10 ** Math.floor(Math.log10(max) + 1e-9);
    return cleanNum(p * [5, 2.5, 2, 1].find(m => m * p <= max * (1 + 1e-9)));
  }

  function defaultRange(field, x0, count = 7) {
    const n = Math.min(MAX_POINTS, Math.max(3, count | 0));
    const oddN = n % 2 === 0 ? n + 1 : n;
    const half = (oddN - 1) / 2;
    const isPct = field && field.type === "pct";
    const isInt = CalcRunner.isIntegerField(field);
    let step;
    if (isPct) {
      step = x0 > 0 && x0 < 0.002 * half ? niceStep(x0 / half) : 0.002;
    } else if (isInt) {
      step = x0 === 0 ? 1 : Math.max(1, Math.round((Math.abs(x0) * 0.1) / half));
    } else {
      const rawStep = x0 === 0 ? 1 : (Math.abs(x0) * 0.1) / half;
      step = rawStep >= 100 ? Math.round(rawStep) : cleanNum(Number(rawStep.toPrecision(4)));
    }
    const below = x0 === 0 ? 0
      : isInt && x0 > 0 ? Math.min(half, Math.max(0, Math.floor((x0 - 1) / step))) : half;
    const from = cleanNum(x0 - step * below);
    const to = cleanNum(from + step * (oddN - 1));
    const values = [];
    for (let i = 0; i < oddN; i++) {
      values.push(i === below ? x0 : cleanNum(x0 + (i - below) * step));
    }
    return { from, to, step, count: oddN, values, isPct, isInt };
  }

  function buildValues({ from, to, step, integer = false, anchor, max = MAX_POINTS }) {
    const cap = Math.min(MAX_POINTS, Math.max(1, max | 0));
    if (!Number.isFinite(from) || !Number.isFinite(to) || !Number.isFinite(step) || step <= 0) {
      return { values: [], truncated: false, error: T("Khoảng hoặc bước không hợp lệ (bước phải > 0).") };
    }
    if (from > to) {
      return { values: [], truncated: false, error: T("Giá trị Từ phải nhỏ hơn hoặc bằng Đến.") };
    }
    const eps = Math.max(1e-12, step * 1e-9);
    const raw = [];
    let truncated = false;
    for (let i = 0; i < 2000; i++) {
      const x = from + i * step;
      if (x > to + eps) break;
      let v = cleanNum(Math.min(x, to));
      if (Number.isFinite(anchor) && Math.abs(v - anchor) <= eps) v = anchor;
      if (integer) v = Math.round(v);
      if (integer && raw.length && raw[raw.length - 1] === v) continue;
      if (raw.length >= cap) { truncated = true; break; }
      raw.push(v);
    }
    if (!raw.length) {
      const v = integer ? Math.round(from) : cleanNum(from);
      raw.push(v);
    }
    return { values: raw, truncated, error: null };
  }

  function evalPoint(spec, vals, ctx, overrides, labels) {
    const res = CalcRunner.run(spec, { ...vals, ...overrides }, ctx);
    const err = res && Array.isArray(res.errors) && res.errors.length ? res.errors.join("; ") : "";
    if (err) return { ok: false, cells: labels.map(() => ({ ok: false, v: NaN, err })) };
    const cells = labels.map(label => {
      const o = CalcRunner.outputByLabel(res, label);
      if (!o || !Number.isFinite(o.v)) {
        return { ok: false, v: NaN, err: T("Không có kết quả số cho “{name}”.", { name: T(label) }) };
      }
      return { ok: true, v: o.v, err: "" };
    });
    return { ok: cells.some(c => c.ok), cells };
  }

  function nearestIdx(list, target) {
    if (!list.length || !Number.isFinite(target)) return -1;
    let best = 0, bestD = Math.abs(list[0] - target);
    for (let i = 1; i < list.length; i++) {
      const d = Math.abs(list[i] - target);
      if (d < bestD) { best = i; bestD = d; }
    }
    return best;
  }

  function oneWay({ spec, vals, ctx, input, values, outputs }) {
    const xs = (values || []).slice(0, MAX_POINTS);
    const outs = (outputs || []).slice(0, MAX_OUTS);
    const baseRes = CalcRunner.run(spec, vals, ctx);
    const baseX = vals[input];
    const baseYs = outs.map(label => CalcRunner.outputValue(baseRes, label));
    const rows = xs.map(x => {
      const ev = evalPoint(spec, vals, ctx, { [input]: x }, outs);
      return { x, cells: ev.cells };
    });
    return { mode: "1d", input, values: xs, outputs: outs, rows, baseX, baseYs, midIdx: nearestIdx(xs, baseX) };
  }

  function twoWay({ spec, vals, ctx, inputX, xs, inputY, ys, output }) {
    const cols = (xs || []).slice(0, MAX_POINTS);
    const rowsY = (ys || []).slice(0, MAX_POINTS);
    const baseRes = CalcRunner.run(spec, vals, ctx);
    const baseX = vals[inputX], baseY = vals[inputY];
    const baseVal = CalcRunner.outputValue(baseRes, output);
    let minVal = Infinity, maxVal = -Infinity, maxAbsDiff = 0;
    const grid = rowsY.map(y => cols.map(x => {
      const cell = evalPoint(spec, vals, ctx, { [inputX]: x, [inputY]: y }, [output]).cells[0];
      if (cell.ok) {
        if (cell.v < minVal) minVal = cell.v;
        if (cell.v > maxVal) maxVal = cell.v;
        if (Number.isFinite(baseVal)) {
          const d = Math.abs(cell.v - baseVal);
          if (d > maxAbsDiff) maxAbsDiff = d;
        }
      }
      return cell;
    }));
    return {
      mode: "2d", inputX, xs: cols, inputY, ys: rowsY, output, grid,
      baseX, baseY, baseVal,
      minVal: Number.isFinite(minVal) ? minVal : NaN,
      maxVal: Number.isFinite(maxVal) ? maxVal : NaN,
      maxAbsDiff,
      midRow: nearestIdx(rowsY, baseY),
      midCol: nearestIdx(cols, baseX),
    };
  }

  function runChunked({ total, runAt, isCancelled, onProgress, onDone, budgetMs = CHUNK_MS }) {
    let idx = 0;
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const tick = () => {
      if (isCancelled && isCancelled()) return;
      const t0 = now();
      while (idx < total) {
        if (isCancelled && isCancelled()) return;
        runAt(idx++);
        if (now() - t0 >= budgetMs) break;
      }
      if (isCancelled && isCancelled()) return;
      if (onProgress) onProgress(idx, total);
      if (idx < total) setTimeout(tick, 0);
      else if (onDone) onDone();
    };
    tick();
  }

  function heatLevel(val, baseVal, maxAbsDiff) {
    if (!Number.isFinite(val) || !Number.isFinite(baseVal) || !maxAbsDiff) return 0;
    const r = (val - baseVal) / maxAbsDiff;
    if (Math.abs(r) < 1e-6) return 0;
    const lvl = Math.abs(r) > 0.66 ? 3 : Math.abs(r) > 0.33 ? 2 : 1;
    return r > 0 ? lvl : -lvl;
  }

  return { MAX_POINTS, MAX_OUTS, CHUNK_MS, cleanNum, defaultRange, buildValues, evalPoint, oneWay, twoWay, runChunked, heatLevel };
})();
