// Pure 3-way diff & merge (diff3 style): compares Ours and Theirs against a common Base using Myers line diff.
// Returns hunks { kind: "eq" | "ours" | "theirs" | "both-same" | "conflict", base, ours, theirs } and helper to render merged text.
const ThreeWayPure = (() => {
  const split = text => {
    const s = String(text || "").replace(/\r\n/g, "\n");
    return s.length ? s.split("\n") : [];
  };

  // Diff ops of one side → edits[baseIdx] = { keep, ins[] added before that base line }, plus a trailing slot. Lines replacing deleted ones sit on the first deleted line, so the next unchanged line stays free.
  function editsFromOps(base, side, ops) {
    const edits = [];
    for (let i = 0; i <= base.length; i++) edits.push({ keep: true, ins: [] });
    let at = 0, bi = 0;
    for (const op of ops) {
      if (op.op === "eq") at = bi = op.a + 1;
      else if (op.op === "del") { edits[op.a].keep = false; bi = op.a + 1; }
      else {
        if (bi === at || edits[at].keep) at = bi;
        edits[at].ins.push(side[op.b]);
      }
    }
    return edits;
  }

  // Not push(...list): a list over ~100k lines overflows the call stack.
  const add = (to, list) => { for (const l of list) to.push(l); };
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

    // Runs of changes end at a base line both sides keep; lines added right before that line belong to the run.
    const hunks = [], n = base.length;
    let i = 0, id = 0, gapDone = false;
    const gap = k => !gapDone && (eO[k].ins.length > 0 || eT[k].ins.length > 0), line = k => k < n && !(eO[k].keep && eT[k].keep);
    while (i < n || gap(n)) {
      if (i < n && !gap(i) && !line(i)) {
        const start = i;
        do { i++; gapDone = false; } while (i < n && !gap(i) && !line(i));
        const lines = base.slice(start, i);
        hunks.push({ id: id++, kind: "eq", base: lines, ours: lines, theirs: lines, pick: "base" });
        continue;
      }
      const bLines = [], oLines = [], tLines = [];
      let changedO = false, changedT = false;
      for (;;) {
        if (gap(i)) {
          if (eO[i].ins.length) { add(oLines, eO[i].ins); changedO = true; }
          if (eT[i].ins.length) { add(tLines, eT[i].ins); changedT = true; }
        }
        gapDone = true;
        if (!line(i)) break;
        bLines.push(base[i]);
        if (eO[i].keep) oLines.push(base[i]); else changedO = true;
        if (eT[i].keep) tLines.push(base[i]); else changedT = true;
        i++;
        gapDone = false;
      }

      let kind = "ours", pick = "ours";
      if (!changedO) kind = pick = "theirs";
      else if (changedT) {
        if (arrEq(oLines, tLines)) kind = "both-same";
        else kind = pick = "conflict";
      }
      hunks.push({ id: id++, kind, base: bLines, ours: oLines, theirs: tLines, pick });
    }
    return { overflow: false, hunks, conflicts: hunks.filter(h => h.kind === "conflict").length };
  }

  const chosen = h => h.pick === "both" ? [...h.ours, ...h.theirs] : h[h.pick] || null;

  // Merged result as edits of the ours text (one CodeMirror transaction: cursor, bookmarks and untouched lines stay). Every conflict must be picked.
  function changes(hunks, oursText) {
    const lines = split(oursText), n = lines.length, starts = [0], out = [];
    lines.forEach((l, i) => starts.push(starts[i] + l.length + 1));
    const len = oursText.length;
    let i = 0;
    for (const h of hunks) {
      const next = i + h.ours.length, neu = chosen(h);
      if (!neu) throw new Error("unresolved conflict");
      if (!arrEq(neu, h.ours)) {
        const text = neu.join("\n");
        if (h.ours.length && neu.length) out.push({ from: starts[i], to: starts[next] - 1, insert: text });
        else if (neu.length) out.push(i < n ? { from: starts[i], to: starts[i], insert: text + "\n" } : { from: len, to: len, insert: (n ? "\n" : "") + text });
        else out.push(next < n ? { from: starts[i], to: starts[next], insert: "" } : { from: Math.max(0, starts[i] - 1), to: len, insert: "" });
      }
      i = next;
    }
    return out;
  }

  function render(hunks, labels = { ours: "OURS", theirs: "THEIRS" }) {
    const out = [];
    for (const h of hunks) {
      const lines = chosen(h);
      if (lines) add(out, lines);
      else { out.push("<<<<<<< " + labels.ours); add(out, h.ours); out.push("======="); add(out, h.theirs); out.push(">>>>>>> " + labels.theirs); }
    }
    return out.join("\n");
  }

  return { merge, changes, render };
})();
