// Generic 1D goal-seek solver with outward scanning, 80-step bisection, integer snapping, and mandatory real re-evaluation.
const GoalSeek = (() => {
  const FRACS = [0.01, 0.03, 0.1, 0.3, 0.6, 0.9, 1.5, 2, 3, 5, 7, 10];
  const ZERO_OFFSETS = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100, 1000];
  const BISECT_STEPS = 80;

  function buildCandidates(x0, integer) {
    const set = new Set([integer ? Math.round(x0) : x0]);
    if (x0 !== 0) {
      for (const k of FRACS) {
        set.add(x0 * (1 + k));
        set.add(x0 * (1 - k));
      }
      set.add(0);
    } else {
      for (const d of ZERO_OFFSETS) { set.add(d); set.add(-d); }
    }
    const raw = [...set].filter(Number.isFinite);
    if (!integer) return raw.sort((a, b) => a - b);
    const ints = new Set(raw.map(Math.round));
    const xInt = Math.round(x0);
    for (const d of [-3, -2, -1, 1, 2, 3]) ints.add(xInt + d);
    return [...ints].sort((a, b) => a - b);
  }

  // Three or more exact roots with no miss sampled between them are one flat stretch: keep the root nearest x0.
  function mergeFlat(roots, cache, x0, hit) {
    const tried = [...cache].filter(([, y]) => Number.isFinite(y)).sort((a, b) => a[0] - b[0]);
    const byX = new Map(roots.map(r => [r.x, r])), out = [];
    let run = [], from = NaN, to = NaN;
    const close = () => {
      if (run.length < 3) out.push(...run);
      else out.push({ ...run.reduce((a, b) => (Math.abs(b.x - x0) < Math.abs(a.x - x0) ? b : a)), flat: { from, to } });
      run = []; from = NaN;
    };
    for (const [x, y] of tried) {
      const root = byX.get(x);
      if (!hit(y)) { close(); if (root) out.push(root); continue; }
      if (Number.isNaN(from)) from = x;
      to = x;
      if (root) run.push(root);
    }
    close();
    return out;
  }

  // Yields the evaluation count after every real f(x) so callers can slice a slow search.
  function* search({ f, x0, target, integer = false, tol }) {
    if (typeof f !== "function" || !Number.isFinite(x0) || !Number.isFinite(target)) {
      return { ok: false, roots: [], reason: "invalid_input", range: null, nearest: null, evals: 0 };
    }
    const exactTol = Number.isFinite(tol) && tol > 0 ? tol : Math.max(1e-9, Math.abs(target) * 1e-9);
    const acceptTol = Number.isFinite(tol) && tol > 0 ? tol : Math.max(1e-4, Math.abs(target) * 2e-3);
    let evals = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let nearest = null;
    const cache = new Map();

    function* evalAt(x) {
      if (!Number.isFinite(x)) return NaN;
      if (cache.has(x)) return cache.get(x);
      evals++;
      let y = NaN;
      try { const v = f(x); if (typeof v === "number" && Number.isFinite(v)) y = v; } catch { y = NaN; }
      cache.set(x, y);
      if (Number.isFinite(y)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const absDiff = Math.abs(y - target);
        if (!nearest || absDiff < Math.abs(nearest.diff) || (absDiff === Math.abs(nearest.diff) && Math.abs(x - x0) < Math.abs(nearest.x - x0))) {
          nearest = { x, y, diff: y - target };
        }
      }
      yield evals;
      return y;
    }

    const candidates = buildCandidates(x0, integer);
    const samples = [];
    for (const x of candidates) {
      const y = yield* evalAt(x);
      if (Number.isFinite(y)) samples.push({ x, y, g: y - target });
    }

    const range = Number.isFinite(minY) ? { minX, maxX, minY, maxY } : null;
    if (!samples.length) {
      return { ok: false, roots: [], reason: "no_valid_eval", range: null, nearest: null, evals };
    }

    const rawRoots = [];
    const pushRoot = function* (x, allowApprox) {
      const rx = integer ? Math.round(x) : x;
      const ry = yield* evalAt(rx);
      if (!Number.isFinite(ry)) return;
      const diff = ry - target;
      const approx = Math.abs(diff) > exactTol;
      if (!allowApprox && Math.abs(diff) > acceptTol) return;
      if (integer && Math.abs(diff) > acceptTol && !allowApprox) return;
      rawRoots.push({ x: rx, y: ry, diff, dx: rx - x0, approx });
    };

    const start = integer ? Math.round(x0) : x0;
    const y0 = yield* evalAt(start);
    if (Number.isFinite(y0) && Math.abs(y0 - target) <= exactTol) yield* pushRoot(start, false);

    const tryIntegerNeighbors = function* (center) {
      const picks = [Math.floor(center), Math.ceil(center), Math.round(center)];
      const seen = new Set();
      let best = null;
      for (const ix of picks) {
        if (seen.has(ix)) continue;
        seen.add(ix);
        const iy = yield* evalAt(ix);
        if (!Number.isFinite(iy)) continue;
        const absDiff = Math.abs(iy - target);
        if (!best || absDiff < best.absDiff) best = { x: ix, y: iy, diff: iy - target, absDiff };
      }
      if (best) rawRoots.push({ x: best.x, y: best.y, diff: best.diff, dx: best.x - x0, approx: Math.abs(best.diff) > exactTol });
    };

    const bisectBracket = function* (a, ga, b, gb) {
      let lo = a, hi = b, glo = ga, ghi = gb;
      let bestX = Math.abs(glo) <= Math.abs(ghi) ? lo : hi;
      let bestAbs = Math.min(Math.abs(glo), Math.abs(ghi));
      for (let i = 0; i < BISECT_STEPS; i++) {
        if (integer && hi - lo <= 1) break;
        const m = integer ? Math.floor((lo + hi) / 2) : (lo + hi) / 2;
        if (m === lo || m === hi) break;
        const ym = yield* evalAt(m);
        if (!Number.isFinite(ym)) return;
        const gm = ym - target;
        const absM = Math.abs(gm);
        if (absM < bestAbs) { bestAbs = absM; bestX = m; }
        if (absM <= exactTol) { bestX = m; break; }
        if ((glo <= 0 && gm >= 0) || (glo >= 0 && gm <= 0)) { hi = m; ghi = gm; }
        else { lo = m; glo = gm; }
      }
      if (integer) {
        yield* tryIntegerNeighbors(bestX);
        return;
      }
      const candidatesX = [bestX, (lo + hi) / 2, lo, hi];
      let winX = bestX, winAbs = Infinity;
      for (const cx of candidatesX) {
        const cy = yield* evalAt(cx);
        if (!Number.isFinite(cy)) continue;
        const d = Math.abs(cy - target);
        if (d < winAbs) { winAbs = d; winX = cx; }
      }
      yield* pushRoot(winX, false);
    };

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (Math.abs(s.g) <= exactTol) yield* pushRoot(s.x, false);
      if (i + 1 >= samples.length) continue;
      const n = samples[i + 1];
      if (s.g * n.g < 0 || (s.g === 0 && n.g !== 0) || (n.g === 0 && s.g !== 0)) {
        yield* bisectBracket(s.x, s.g, n.x, n.g);
      }
    }
    if (!rawRoots.length) yield* pushRoot(start, false);

    // Deduplicate roots and keep the most accurate entry per cluster.
    const unique = [];
    for (const r of rawRoots) {
      const match = unique.find(u => integer
        ? u.x === r.x
        : Math.abs(u.x - r.x) <= Math.max(1e-7, Math.max(Math.abs(u.x), Math.abs(r.x)) * 1e-6));
      if (!match) unique.push(r);
      else if (Math.abs(r.diff) < Math.abs(match.diff)) Object.assign(match, r);
    }

    // Integer snapping also lands on jumps (e.g. a coupon date): drop points far worse than the best one.
    const best = Math.min(...unique.map(r => Math.abs(r.diff)));
    const roots = mergeFlat(unique.filter(r => Math.abs(r.diff) <= Math.max(acceptTol, best * 10)), cache, x0, y => Math.abs(y - target) <= exactTol);
    roots.sort((a, b) => Math.abs(a.x - x0) - Math.abs(b.x - x0));

    if (roots.length) {
      return { ok: true, roots, reason: null, range, nearest, evals };
    }

    const reason = range && (target < range.minY || target > range.maxY) ? "unreachable" : "no_match";
    return { ok: false, roots: [], reason, range, nearest, evals };
  }

  function solve(params) {
    const it = search(params);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  }

  // The first slice runs synchronously, so light calculators answer at once.
  function solveChunked({ isCancelled, onProgress, onDone, budgetMs = 30, ...params }) {
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const it = search(params);
    const tick = () => {
      if (isCancelled && isCancelled()) return;
      const t0 = now();
      let r;
      do { r = it.next(); } while (!r.done && now() - t0 < budgetMs);
      if (r.done) { onDone(r.value); return; }
      if (onProgress) onProgress(r.value);
      setTimeout(tick, 0);
    };
    tick();
  }

  return { solve, solveChunked, FRACS };
})();
