// Sinh & chấm điểm các dãy số SIM theo mẫu (vd 0912.xxx.688, tối đa 4 ký tự đại diện x/*/? = 10.000 tổ hợp), chạy theo mẻ không đơ UI.
const SimPattern = (() => {
  const MAX_WILD = 4;

  function parsePattern(raw) {
    let s = String(raw || "").replace(/[\s.\-()]/g, "");
    if (!s) return { error: "Nhập mẫu số SIM (vd: 0912 xxx 688)." };
    if (s.startsWith("+84")) s = "0" + s.slice(3);
    else if (s.startsWith("84") && s.length === 11) s = "0" + s.slice(2);
    if (!/^[0-9xX*?]+$/.test(s)) return { error: "Mẫu chỉ gồm chữ số 0–9 và ký tự đại diện x, *, ?." };
    if (s.length !== 10) return { error: "Mẫu số SIM cần đúng 10 ký tự (sau khi bỏ dấu cách/chấm/gạch)." };
    if (s[0] !== "0") return { error: "Số di động Việt Nam phải bắt đầu bằng số 0." };
    const wildIdx = [];
    const base = [];
    for (let i = 0; i < 10; i++) {
      if (/[xX*?]/.test(s[i])) { wildIdx.push(i); base.push(0); }
      else base.push(+s[i]);
    }
    if (wildIdx.length === 0) return { error: "Hãy nhập ít nhất 1 ký tự x hoặc * để tìm tổ hợp." };
    if (wildIdx.length > MAX_WILD) return { error: "Tối đa {n} ký tự đại diện (10.000 tổ hợp).", params: { n: MAX_WILD } };
    return { pattern: s.toUpperCase().replace(/[*?]/g, "X"), base, wildIdx, total: Math.pow(10, wildIdx.length) };
  }

  function createJob(parsed, opts = {}) {
    return {
      base: parsed.base,
      wildIdx: parsed.wildIdx,
      total: parsed.total,
      cursor: 0,
      done: false,
      matched: 0,
      top: [],
      limit: opts.limit || 30,
      excludeHung: opts.excludeHung !== false,
      avoidBadTail: opts.avoidBadTail !== false,
      matchUseful: !!opts.matchUseful,
      minScore: Number.isFinite(opts.minScore) ? opts.minScore : 7,
      chart: opts.chart || null,
      pillars: opts.pillars || null,
      year: opts.year || new Date().getFullYear(),
    };
  }

  function insertTop(top, entry, limit) {
    if (top.length >= limit) {
      const last = top[top.length - 1];
      if (entry.res.score < last.res.score || (entry.res.score === last.res.score && entry.res.raw <= last.res.raw)) return;
    }
    top.push(entry);
    top.sort((a, b) => b.res.score - a.res.score || b.res.raw - a.res.raw);
    if (top.length > limit) top.pop();
  }

  // Process up to budgetMs or maxChunk combinations per frame so UI stays responsive.
  function step(job, budgetMs = 12, maxChunk = 400) {
    if (job.done) return job;
    const t0 = Date.now(), wLen = job.wildIdx.length;
    const end = Math.min(job.total, job.cursor + maxChunk);
    while (job.cursor < end) {
      let n = job.cursor++;
      const digits = job.base.slice();
      for (let j = wLen - 1; j >= 0; j--) { digits[job.wildIdx[j]] = n % 10; n = Math.floor(n / 10); }
      const text = digits.join("");
      if (job.avoidBadTail && (text.endsWith("49") || text.endsWith("53"))) continue;
      const res = SimScore.evaluate({ text, digits, chart: job.chart, pillars: job.pillars, year: job.year });
      if (job.excludeHung && res.capped) continue;
      if (res.score < job.minScore) continue;
      if (job.matchUseful && res.bazi && res.el !== res.bazi.useful && res.el !== res.bazi.favor) continue;
      job.matched++;
      insertTop(job.top, { sim: text, res }, job.limit);
      if ((job.cursor & 63) === 0 && Date.now() - t0 >= budgetMs) break;
    }
    if (job.cursor >= job.total) job.done = true;
    return job;
  }

  return { MAX_WILD, parsePattern, createJob, step };
})();
