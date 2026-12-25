// Whole-file scan of a large log, pure (node test; runs in a Blob Worker): a job reads line-whole blocks step by step, counts lines, keeps a sparse index and feeds a sink; it can go on in a newer copy of a file that only grew.
function bigLogScanFactory(Chunk) {
  const MB = 1048576, BLOCK = 4 * MB, MARK = MB, LONG = 16 * MB, SIGN = 4096;

  // sink: { push(lines, firstLineNumber), size? }; from must be a line start. → job
  const create = (file, sink, o = {}) => ({ file, sink, enc: o.enc || "utf-8", from: o.from || 0, pos: o.from || 0, end: Math.min(o.to ?? file.size, file.size), line: 1, lines: 0, marks: [], crlf: null, long: 0,
    block: o.block || BLOCK, want: o.block || BLOCK, head: null, tail: null });

  // ~1 MB pieces, each starting at a line: one index entry per piece, and no huge string to split.
  function feed(job, bytes, whole) {
    const { enc } = job;
    for (let a = 0; a < bytes.length;) {
      let b = bytes.length;
      if (b - a > MARK * 1.5) { const near = Chunk.lastBreak(bytes.subarray(a, a + MARK), enc), far = near ? 0 : Chunk.firstBreak(bytes.subarray(a + MARK), enc); if (near) b = a + near; else if (far) b = a + MARK + far; }
      const last = b === bytes.length, lines = Chunk.decode(bytes.subarray(a, b), enc).split("\n"), open = lines[lines.length - 1] !== "";
      if (!open) lines.pop();
      job.marks.push(job.pos + a, job.line);
      job.sink.push(lines, job.line);
      job.lines = job.line - 1 + lines.length;
      // A line longer than LONG is cut without a break: its rest keeps the same number.
      job.line += lines.length - (open && last && !whole ? 1 : 0);
      a = b;
    }
  }

  const hasCr = (b, enc) => { const i = Chunk.firstBreak(b, enc) - 2 * Chunk.unit(enc); return i >= 0 && (b[i] === 13 || b[i + Chunk.unit(enc) - 1] === 13); };

  // Reads blocks for about ms → { pos, end, done, changed? }; o.max: stop early once the sink holds that many characters.
  async function step(job, ms = 150, o = {}) {
    const t0 = Date.now(), state = extra => ({ pos: job.pos, end: job.end, done: job.pos >= job.end, ...extra });
    while (job.pos < job.end) {
      let bytes;
      try {
        job.head ??= await Chunk.read(job.file, 0, SIGN);
        bytes = await Chunk.read(job.file, job.pos, Math.min(job.end, job.pos + job.want));
      } catch (e) { return state({ changed: true, msg: e.message }); }
      if (!bytes.length) return state({ changed: true });
      const whole = job.pos + bytes.length >= job.end;
      let cut = bytes.length;
      if (!whole) {
        cut = Chunk.lastBreak(bytes, job.enc);
        if (!cut && job.want < LONG) { job.want = Math.min(LONG, job.want * 2); continue; }
        if (!cut) { cut = bytes.length & ~1; job.long++; }
      }
      const part = bytes.subarray(0, cut);
      job.crlf ??= hasCr(part, job.enc);
      feed(job, part, whole);
      job.tail = part.slice(-SIGN);
      job.pos += cut;
      job.want = job.block;
      if (Date.now() - t0 >= ms || o.max && job.sink.size >= o.max) break;
    }
    return state();
  }

  // The file on disk was written to: goes on in the new copy when what was read so far is still there. → false when it is another file now.
  async function resume(job, file) {
    if (file.size < job.end) return false;
    const same = async (sign, at) => { if (!sign) return true; const b = await Chunk.read(file, at, at + sign.length); return b.length === sign.length && b.every((x, i) => x === sign[i]); };
    try { if (!await same(job.head, 0) || !await same(job.tail, job.pos - (job.tail?.length || 0))) return false; } catch { return true; }
    job.file = file;
    // Smaller reads fit between two writes of a busy log.
    job.block = job.want = Math.max(MB / 4, job.block / 2);
    return true;
  }

  // Joined text of the kept lines; a flat copy, so a short match does not keep its whole block in memory.
  const own = s => (" " + s).slice(1);

  // Same rows as LineFilter.filter, line by line. o: { invert, ctx, rows (first rows kept as objects), maxLines, maxChars, all: true = no limit, text taken by take() }.
  function filterSink(test, o) {
    const ctx = o.invert ? 0 : Math.max(0, Math.min(o.ctx | 0, 50)), ring = [], rows = [], parts = [], showRows = o.rows ?? 5000;
    let out = [], last = 0, after = 0, hits = 0, kept = 0, chars = 0, full = false;
    const add = (n, t, hit) => {
      if (full || !o.all && (kept >= o.maxLines || chars + t.length > o.maxChars)) { full = true; return; }
      if (ctx && last && n > last + 1) { out.push("--"); if (rows.length < showRows) rows.push({ gap: true }); }
      last = n; kept++; chars += t.length + 1;
      out.push(t);
      if (rows.length < showRows) rows.push({ n, t: own(t), hit });
    };
    const flush = () => { if (out.length) parts.push(out.join("\n") + "\n"); out = []; };
    return {
      push(lines, first) {
        for (let i = 0; i < lines.length; i++) {
          const l = lines[i];
          if (test(l) !== !!o.invert) {
            hits++;
            if (ring.length) { for (const [n, t] of ring) add(n, t, false); ring.length = 0; }
            add(first + i, l, true);
            after = ctx;
          } else if (after) { after--; add(first + i, l, false); }
          else if (ctx) { ring.push([first + i, l]); if (ring.length > ctx) ring.shift(); }
        }
        for (const r of ring) r[1] = own(r[1]);
        flush();
      },
      take() { const t = parts.join(""); parts.length = 0; chars = 0; return t; },
      get size() { return chars; }, get hits() { return hits; },
      done: () => ({ hits, rows, kept, full, text: parts.join("") }),
    };
  }

  const nullSink = () => ({ push() {}, size: 0, hits: 0, done: () => ({}) });

  return { create, step, resume, filterSink, nullSink, own, BLOCK, LONG };
}
const BigLogScan = bigLogScanFactory(BigLogChunk);
