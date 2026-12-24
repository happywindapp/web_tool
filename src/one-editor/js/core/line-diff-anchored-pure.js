// Line diff for long texts (blame): Myers first; past its limit, split at lines found once in both texts (patience anchors) and diff between them. A stretch still too different marks only the lines present on both sides as { op: "ins", b, unk: true } (kept or re-added: not known).
const LineDiff = (() => {
  // Longest chain of anchors rising in both texts.
  function chain(pairs) {
    const tails = [], prev = new Int32Array(pairs.length).fill(-1);
    pairs.forEach(([, j], i) => {
      let lo = 0, hi = tails.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (pairs[tails[m]][1] < j) lo = m + 1; else hi = m; }
      if (lo) prev[i] = tails[lo - 1];
      tails[lo] = i;
    });
    const out = [];
    for (let i = tails.length ? tails.at(-1) : -1; i >= 0; i = prev[i]) out.push(pairs[i]);
    return out.reverse();
  }

  function anchors(a, b) {
    const seen = new Map();
    a.forEach((l, i) => { const s = seen.get(l); if (s) s.na++; else seen.set(l, { na: 1, nb: 0, i, j: 0 }); });
    b.forEach((l, j) => { const s = seen.get(l); if (s) { s.nb++; s.j = j; } });
    return chain([...seen.values()].filter(s => s.na === 1 && s.nb === 1).map(s => [s.i, s.j]));
  }

  function diff(a, b, limit = 1500) {
    const whole = SeqDiff.diff(a, b, limit);
    if (whole) return whole;
    const ops = [];
    function part(a0, a1, b0, b1, split) {
      while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) ops.push({ op: "eq", a: a0++, b: b0++ });
      let tail = 0;
      while (a1 - tail > a0 && b1 - tail > b0 && a[a1 - tail - 1] === b[b1 - tail - 1]) tail++;
      a1 -= tail; b1 -= tail;
      if (a0 < a1 || b0 < b1) {
        const x = a.slice(a0, a1), y = b.slice(b0, b1), pts = split ? anchors(x, y) : [], r = pts.length ? null : SeqDiff.diff(x, y, limit);
        if (r) for (const o of r) ops.push({ op: o.op, a: o.a === undefined ? undefined : o.a + a0, b: o.b === undefined ? undefined : o.b + b0 });
        else if (pts.length) {
          let i = a0, j = b0;
          // Between anchors a line may be unique again: one more split level when Myers fails there.
          for (const [p, q] of pts) { gap(i, a0 + p, j, b0 + q); ops.push({ op: "eq", a: a0 + p, b: b0 + q }); i = a0 + p + 1; j = b0 + q + 1; }
          gap(i, a1, j, b1);
        } else {
          const old = new Set(x);
          x.forEach((_, i) => ops.push({ op: "del", a: a0 + i }));
          y.forEach((l, j) => ops.push(old.has(l) ? { op: "ins", b: b0 + j, unk: true } : { op: "ins", b: b0 + j }));
        }
      }
      for (let i = 0; i < tail; i++) ops.push({ op: "eq", a: a1 + i, b: b1 + i });
    }
    function gap(a0, a1, b0, b1) {
      if (a0 === a1 && b0 === b1) return;
      const r = SeqDiff.diff(a.slice(a0, a1), b.slice(b0, b1), limit);
      if (r) for (const o of r) ops.push({ op: o.op, a: o.a === undefined ? undefined : o.a + a0, b: o.b === undefined ? undefined : o.b + b0 });
      else part(a0, a1, b0, b1, true);
    }
    part(0, a.length, 0, b.length, true);
    return ops;
  }

  return { diff };
})();
