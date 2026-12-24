// Pure 3-way diff & merge (diff3 style): compares Ours and Theirs against a common Base using Myers line diff.
// Returns hunks { kind: "eq" | "ours" | "theirs" | "both-same" | "conflict", base, ours, theirs } and helper to render merged text.
const ThreeWayPure = (() => {
  const split = text => {
    const s = String(text || "").replace(/\r\n/g, "\n");
    return s.length ? s.split("\n") : [];
  };

  // Convert SeqDiff ops (eq/del/ins) against base into a per-base-line edit map: edits[baseIdx] = { del, ins[] } plus trailing ins at index base.length.
  function editsFromOps(base, side, ops) {
    const edits = [];
    for (let i = 0; i <= base.length; i++) edits.push({ keep: true, ins: [] });
    let bi = 0;
    for (const op of ops) {
      if (op.op === "eq") { bi = op.a + 1; }
      else if (op.op === "del") { edits[op.a].keep = false; bi = op.a + 1; }
      else if (op.op === "ins") { edits[bi].ins.push(side[op.b]); }
    }
    return edits;
  }

  const arrEq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // diffFn(arrA, arrB) → ops from SeqDiff.diff
  function merge(baseText, oursText, theirsText, diffFn) {
    const base = split(baseText), ours = split(oursText), theirs = split(theirsText);
    const opsO = diffFn(base, ours);
    const opsT = diffFn(base, theirs);
    if (!opsO || !opsT) {
      return {
        overflow: true,
        conflicts: 1,
        hunks: [{ id: 0, kind: "conflict", base, ours, theirs, pick: "ours" }],
      };
    }
    const eO = editsFromOps(base, ours, opsO);
    const eT = editsFromOps(base, theirs, opsT);

    // Group contiguous base indices (plus virtual trailing slot base.length) where either side differs.
    const hunks = [];
    let i = 0, id = 0;
    while (i <= base.length) {
      const sameAt = k => {
        const a = eO[k], b = eT[k];
        return a.keep && b.keep && !a.ins.length && !b.ins.length;
      };
      if (i < base.length && sameAt(i)) {
        const start = i;
        while (i < base.length && sameAt(i)) i++;
        const lines = base.slice(start, i);
        hunks.push({ id: id++, kind: "eq", base: lines, ours: lines, theirs: lines, pick: "base" });
        continue;
      }
      if (i === base.length && !eO[i].ins.length && !eT[i].ins.length) break;
      const bLines = [], oLines = [], tLines = [];
      let changedO = false, changedT = false;
      do {
        if (eO[i].ins.length) { oLines.push(...eO[i].ins); changedO = true; }
        if (eT[i].ins.length) { tLines.push(...eT[i].ins); changedT = true; }
        if (i < base.length) {
          bLines.push(base[i]);
          if (eO[i].keep) oLines.push(base[i]); else changedO = true;
          if (eT[i].keep) tLines.push(base[i]); else changedT = true;
        }
        i++;
      } while (i < base.length && !sameAt(i));

      let kind = "eq", pick = "base";
      if (changedO && !changedT) { kind = "ours"; pick = "ours"; }
      else if (!changedO && changedT) { kind = "theirs"; pick = "theirs"; }
      else if (changedO && changedT) {
        if (arrEq(oLines, tLines)) { kind = "both-same"; pick = "ours"; }
        else { kind = "conflict"; pick = "conflict"; }
      }
      hunks.push({ id: id++, kind, base: bLines, ours: oLines, theirs: tLines, pick });
    }
    return { overflow: false, hunks, conflicts: hunks.filter(h => h.kind === "conflict").length };
  }

  function render(hunks, labels = { ours: "OURS", theirs: "THEIRS" }) {
    const out = [];
    for (const h of hunks) {
      if (h.pick === "base") out.push(...h.base);
      else if (h.pick === "ours") out.push(...h.ours);
      else if (h.pick === "theirs") out.push(...h.theirs);
      else if (h.pick === "both") out.push(...h.ours, ...h.theirs);
      else out.push("<<<<<<< " + labels.ours, ...h.ours, "=======", ...h.theirs, ">>>>>>> " + labels.theirs);
    }
    return out.join("\n");
  }

  return { merge, render };
})();
