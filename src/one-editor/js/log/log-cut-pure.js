// Cutting a log by time, pure (node test; runs in the scan worker): time format, first / last time and whether the file is in time order (64 samples), binary search of the byte range, exact sink, times typed by the user.
function logCutFactory(Chunk, M) {
  const DAY = 86400000, SLACK = 60000, SAMPLES = 64, KB = 1024, SMALL = 50 * 1048576, STEP = 65536;

  const inHead = (p, l) => p.re.exec(p.head ? l.slice(0, p.head) : l);
  // Time of a log line; a date inside an indented or quoted text far right of the usual column (SQL, JSON under an event) is no new event.
  function stampOf(p, line) {
    const ts = M.stamp(p, line, 0);
    if (isNaN(ts) || !(p.col >= 0)) return ts;
    const { index } = inHead(p, line);
    return index > p.col + 8 && (/^\s/.test(line) || /['"]/.test(line[index - 1])) ? NaN : ts;
  }
  // Most common column of the time in the sample lines.
  function colOf(p, list) {
    const n = new Map();
    if (p.epoch || p.id === "fix") return -1;
    for (const l of list) if (!isNaN(M.stamp(p, l, 0))) { const { index } = inHead(p, l); n.set(index, (n.get(index) || 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  }
  const formatOf = i => ({ ...M.AUTO.find(x => x.id === i.fmt), col: i.col });

  // Stamped lines of a byte block that starts at a line; stops at the first when one is enough.
  function* stamped(bytes, enc, p, a = 0) {
    while (a < bytes.length) {
      const b = Chunk.firstBreak(bytes, enc, a) || bytes.length, line = Chunk.decode(bytes.subarray(a, Math.min(b, a + 4096)), enc), ts = stampOf(p, line);
      if (!isNaN(ts)) yield { off: a, ts, line };
      a = b;
    }
  }

  // First stamped line starting at / after byte at (before end) → { off, ts, line } | null.
  async function probe(src, p, at, end = src.file.size) {
    const u = Chunk.unit(src.enc);
    for (let s = at > 0 ? at - u : 0, want = 16 * KB; s < end; want = Math.min(want * 4, 4096 * KB)) {
      const bytes = await Chunk.read(src.file, s, Math.min(end, s + want)), last = s + bytes.length >= end;
      if (!bytes.length) return null;
      const a = s < at ? Chunk.firstBreak(bytes, src.enc) : 0, b = last ? bytes.length : Chunk.lastBreak(bytes, src.enc);
      if (s >= at || a) for (const x of stamped(bytes.subarray(0, b), src.enc, p, a)) return { ...x, off: s + x.off };
      if (last) return null;
      // Nothing in this block (a long stack trace): go on after its last whole line.
      if (want >= 4096 * KB) { s += b || bytes.length & ~1; at = s; }
    }
    return null;
  }

  async function lastStamp(src, p) {
    const { file, enc } = src;
    for (let w = 64 * KB; ; w *= 8) {
      const s = Chunk.even(Math.max(0, file.size - w)), bytes = await Chunk.read(file, s, file.size), a = s ? Chunk.firstBreak(bytes, enc) : 0;
      let hit = null;
      if (!s || a) for (const x of stamped(bytes, enc, p, a)) hit = x;
      if (hit || !s || w > 4096 * KB) return hit;
    }
  }

  const lines = async (src, at) => { const b = await Chunk.read(src.file, at, at + 256 * KB); return Chunk.decode(b.subarray(at ? Chunk.firstBreak(b, src.enc) : 0), src.enc).split("\n"); };
  const zoneOf = (p, line) => { const z = p.map?.[7] ? p.re.exec(line.slice(0, p.head || undefined))?.[p.map[7]] : ""; return !z || z === "Z" ? 0 : (z[0] === "-" ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(-2)); };

  // src: { file, enc } → { fmt, first, last, dateless, zone (minutes), order: "sorted" | "unsorted" | "midnight" } | null when no time is found.
  async function info(src) {
    const { file } = src;
    let list = await lines(src, 0), p = M.detect(list);
    if (!p && file.size > 512 * KB) p = M.detect(list = await lines(src, Chunk.even(Math.floor(file.size / 2))));
    if (!p) return null;
    p = { ...p, col: colOf(p, list) };
    const first = await probe(src, p, 0), last = await lastStamp(src, p);
    if (!first || !last) return null;
    const dateless = !p.epoch && !p.map[0], out = { fmt: p.id, col: p.col, first: first.ts, last: last.ts, dateless, zone: zoneOf(p, first.line), order: "sorted" };
    let top = first.ts;
    const check = ts => { if (ts < top - SLACK) out.order = dateless && top - ts > DAY / 2 ? "midnight" : out.order === "midnight" ? "midnight" : "unsorted"; top = Math.max(top, ts); };
    for (let k = 1; k < SAMPLES; k++) { const x = await probe(src, p, Chunk.even(Math.floor(file.size * k / SAMPLES))); if (x) check(x.ts); }
    check(last.ts);
    return out;
  }

  // In time order: lo = an event before target (at most STEP bytes before the first one at / after it), end = start of a later event, or the file end: never inside the untimed lines of an event.
  async function seek(src, p, target) {
    let lo = 0, hi = src.file.size, end = hi;
    while (hi - lo > STEP) {
      const mid = Chunk.even(Math.floor((lo + hi) / 2)), x = await probe(src, p, mid, hi);
      if (x && x.ts < target) lo = x.off; else { hi = mid; if (x) end = x.off; }
    }
    return { lo, end };
  }

  // Byte range to read for [from, to] (a small file: all of it, so no stray line is missed) + the size the cut will have (null: unknown, the whole file has to be read).
  async function plan(src, i, from, to, small = SMALL, whole = false) {
    if (whole || i.order !== "sorted" || i.dateless && to < from) return { from: 0, to: src.file.size, est: null };
    const p = formatOf(i), a = await seek(src, p, from), b = await seek(src, p, to + 1);
    const est = Math.max(0, b.lo - a.lo);
    if (src.file.size <= small) return { from: 0, to: src.file.size, est };
    // Wider by a minute on both sides: lines a little out of order are still found by the exact pass.
    return { from: (await seek(src, p, from - SLACK)).lo, to: (await seek(src, p, to + SLACK)).end, est };
  }

  const inside = (t, i, from, to) => !i.dateless ? t >= from && t <= to : (t %= DAY, from <= to ? t >= from && t <= to : t >= from || t <= to);

  // Keeps the events of [from, to] with the untimed lines under them; o.max characters, then only the size is counted (all: no limit, text taken by take()).
  function sink(i, from, to, o) {
    const p = formatOf(i), parts = [];
    let on = false, seen = o.from > 0, before = [], out = [], events = 0, count = 0, chars = 0, total = 0, full = false;
    const add = l => { count++; total += l.length + 1; if (full || !o.all && total > o.max) { if (!full) { full = true; parts.length = 0; out = []; } return; } chars += l.length + 1; out.push(l); };
    return {
      push(list) {
        for (const l of list) {
          const t = stampOf(p, l);
          if (!isNaN(t)) {
            on = inside(t, i, from, to);
            // Lines above the first event of the file belong to it.
            if (!seen) { seen = true; if (on) before.forEach(add); before = null; }
            if (on) events++;
          } else if (!seen && before.length < 1000) before.push((" " + l).slice(1));
          if (on) add(l);
        }
        if (out.length) parts.push(out.join("\n") + "\n");
        out = [];
      },
      take() { const t = parts.join(""); parts.length = 0; chars = 0; return t; },
      get size() { return chars; }, get hits() { return events; },
      done: () => ({ events, count, chars: total, full, text: parts.join("") }),
    };
  }

  const two = n => String(n).padStart(2, "0");
  // Time in the log's own style and zone.
  function show(ms, i) {
    const d = new Date(ms + i.zone * 60000), t = two(d.getUTCHours()) + ":" + two(d.getUTCMinutes()) + ":" + two(d.getUTCSeconds()), y = d.getUTCFullYear(), m = two(d.getUTCMonth() + 1), a = two(d.getUTCDate());
    return i.dateless ? t : i.fmt === "dmy" ? a + "/" + m + "/" + y + " " + t : i.fmt === "fix" ? "" + y + m + a + "-" + t : y + "-" + m + "-" + a + " " + t;
  }

  // What the user typed (the log's style, yyyy-mm-dd / dd/mm/yyyy with a time, or a time only: day of `near`) → ms | NaN; end: the whole second / fraction counts.
  function parse(s, i, near, end = false) {
    const m = /^\s*(?:(\d{4})-?(\d\d)-?(\d\d)[ T-]+|(\d\d?)\/(\d\d?)\/(\d{4})[ T]+)?(\d\d?):(\d\d)(?::(\d\d)(?:[.,](\d{1,9}))?)?\s*(Z|[+-]\d\d:?\d\d)?\s*$/.exec(s || "");
    let ms;
    if (/^\s*\d{13}\s*$/.test(s || "")) return +s;
    if (!m || +m[7] > 23 || +m[8] > 59 || +(m[9] || 0) > 59) return NaN;
    const zone = m[11] ? zoneOf({ re: /(.+)/, map: [0, 0, 0, 0, 0, 0, 0, 1] }, m[11]) : i.zone;
    const [y, mo, d] = m[1] ? [+m[1], +m[2], +m[3]] : m[4] ? [+m[6], +m[5], +m[4]] : [];
    if (i.dateless) ms = 0;
    else if (y) { ms = Date.UTC(y, mo - 1, d); if (new Date(ms).getUTCMonth() !== mo - 1) return NaN; ms -= zone * 60000; }
    else ms = Math.floor((near + zone * 60000) / DAY) * DAY - zone * 60000;
    const frac = m[10] ? +("0." + m[10]) * 1000 : 0;
    return ms + ((+m[7] * 60 + +m[8]) * 60 + +(m[9] || 0)) * 1000 + frac + (end ? m[10] ? 1000 / 10 ** m[10].length - 0.001 : 999.999 : 0);
  }

  return { info, plan, sink, show, parse, probe, stamp: (i, line) => stampOf(formatOf(i), line), DAY };
}
const LogCut = logCutFactory(BigLogChunk, LogMerge);
