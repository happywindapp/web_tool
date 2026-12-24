// Pure history helpers over an injected reader (node test): commit walk in git log order (whole repo or one path), line blame through every parent.
// io: commit(oid) → { oid, parents, time, author, when, message } or null when the object is missing (shallow clone); file(commit, rel) → blob oid or null; lines(blobOid) → [text].
const GitLogBlamePure = (() => {
  const shortOid = oid => String(oid || "").slice(0, 7), pad = n => String(n).padStart(2, "0");

  function shortDate(sec) {
    if (!sec) return "";
    const d = new Date(sec * 1000);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function formatDate(sec) {
    if (!sec) return "";
    const d = new Date(sec * 1000);
    return shortDate(sec) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  const splitLines = text => {
    const s = String(text || "").replace(/\r\n/g, "\n");
    return s.length ? (s.endsWith("\n") ? s.slice(0, -1).split("\n") : s.split("\n")) : [];
  };

  // Newest committer date first; same date: first in, first out.
  function newest(queue) {
    let k = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].time > queue[k].time) k = i;
    return k;
  }
  const takeNewest = queue => queue.splice(newest(queue), 1)[0];

  // next(n, tick) → { commits, done, shallow }; interrupted (tick throws, or a newer next), the following call goes on without a gap; rel: only commits that change that file, following a parent with the same content like git log -- path.
  async function walker(io, head, rel = "") {
    const first = await io.commit(head), queue = first ? [first] : [], seen = new Set([head]);
    let visited = 0, shallow = !first, commits = [], turn = 0;
    async function next(n, tick) {
      const my = ++turn;
      while (queue.length && commits.length < n) {
        await tick?.(++visited);
        const c = queue[newest(queue)], parents = [];
        let gone = false;
        for (const p of c.parents) { const x = await io.commit(p); if (x) parents.push(x); else gone = true; }
        let follow = parents, show = true;
        if (rel) {
          const mine = await io.file(c, rel), theirs = await Promise.all(parents.map(p => io.file(p, rel))), same = theirs.indexOf(mine);
          if (same >= 0) { follow = [parents[same]]; show = false; } else show = !!mine || theirs.some(Boolean);
        }
        // Nothing is taken before every read of this commit is done.
        if (my !== turn) throw Object.assign(new Error("replaced"), { dead: true });
        queue.splice(queue.indexOf(c), 1);
        shallow ||= gone;
        if (show) commits.push(c);
        for (const p of follow) if (!seen.has(p.oid)) { seen.add(p.oid); queue.push(p); }
      }
      const out = commits;
      commits = [];
      return { commits: out, done: !queue.length, shallow };
    }
    return { next };
  }

  // Every line of rel at head → { line, text, oid, short, author, date, message, mark }; mark "?": the diff was too big to tell, "^": history cut there (limits, shallow clone), so maybe older.
  async function blame(io, head, rel, { diff, maxDiffs = 150, maxCommits = 5000, tick } = {}) {
    const top = await io.commit(head), blob = top && await io.file(top, rel);
    if (!blob) return null;
    const text = await io.lines(blob), owner = new Array(text.length), work = new Map([[head, text.map((_, i) => [i, i])]]), queue = [top];
    let diffs = 0, visited = 0;
    const own = (list, c, mark) => { for (const [i] of list) owner[i] = { c, mark }; };
    const pass = (p, list) => { if (!list.length) return; const w = work.get(p.oid); if (w) w.push(...list); else { work.set(p.oid, list); queue.push(p); } };
    while (queue.length) {
      const c = takeNewest(queue);
      let mine = work.get(c.oid);
      work.delete(c.oid);
      if (diffs >= maxDiffs || visited >= maxCommits) { own(mine, c, "^"); continue; }
      await tick?.(++visited);
      const here = await io.file(c, rel), parents = [];
      let cut = false;
      for (const p of c.parents) { const x = await io.commit(p); if (x) parents.push([x, await io.file(x, rel)]); else cut = true; }
      const same = parents.find(([, f]) => f === here);
      if (same) { pass(same[0], mine); continue; }
      const unsure = new Set();
      for (const [p, f] of parents) {
        if (!f || !mine.length) continue;
        diffs++;
        const from = new Map(), unk = new Set(), go = [], stay = [];
        for (const o of diff(await io.lines(f), await io.lines(here))) if (o.op === "eq") from.set(o.b, o.a); else if (o.unk) unk.add(o.b);
        for (const x of mine) if (from.has(x[1])) go.push([x[0], from.get(x[1])]); else { stay.push(x); if (unk.has(x[1])) unsure.add(x[0]); }
        pass(p, go);
        mine = stay;
      }
      own(mine.filter(x => !unsure.has(x[0])), c, cut ? "^" : "");
      own(mine.filter(x => unsure.has(x[0])), c, "?");
    }
    return text.map((t, i) => { const { c, mark } = owner[i]; return { line: i + 1, text: t, oid: c.oid, short: shortOid(c.oid), author: c.author || "?", date: shortDate(c.when), message: String(c.message || "").split("\n")[0], mark }; });
  }

  return { shortOid, formatDate, shortDate, splitLines, walker, blame };
})();
