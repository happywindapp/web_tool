// Pure helpers for read-only Git Log & Git Blame: format commit metadata, compute blame attribution from commit snapshots (oldest → newest).
const GitLogBlamePure = (() => {
  const shortOid = oid => String(oid || "").slice(0, 7);

  function formatDate(sec) {
    if (!sec) return "";
    const d = new Date(sec * 1000), p = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function shortDate(sec) {
    if (!sec) return "";
    const d = new Date(sec * 1000), p = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  const splitLines = text => {
    const s = String(text || "").replace(/\r\n/g, "\n");
    return s.length ? (s.endsWith("\n") ? s.slice(0, -1).split("\n") : s.split("\n")) : [];
  };

  // snapshots: array of { oid, author, time, message, text } ordered NEWEST first (as returned by git.log).
  // Walks from oldest → newest using line diff so each surviving line keeps the commit that last introduced it.
  function blame(snapshots, diffFn) {
    const list = (snapshots || []).slice().reverse();
    if (!list.length) return [];
    let owners = [];
    let prevLines = [];
    for (const snap of list) {
      const curLines = splitLines(snap.text);
      if (!prevLines.length) {
        owners = curLines.map(() => snap);
      } else {
        const ops = diffFn(prevLines, curLines);
        if (!ops) {
          owners = curLines.map(() => snap);
        } else {
          const next = [];
          for (const op of ops) {
            if (op.op === "eq") next.push(owners[op.a] || snap);
            else if (op.op === "ins") next.push(snap);
          }
          owners = next;
        }
      }
      prevLines = curLines;
    }
    return prevLines.map((text, i) => {
      const s = owners[i] || list.at(-1);
      return { line: i + 1, oid: s.oid, short: shortOid(s.oid), author: s.author || "?", time: s.time || 0, date: shortDate(s.time), message: String(s.message || "").split("\n")[0], text };
    });
  }

  return { shortOid, formatDate, shortDate, splitLines, blame };
})();
