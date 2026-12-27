const LogSources = (() => {
  const day = 86400000, hour = 3600000;
  const custom = ["yyyy/MM/dd HH:mm:ss.SSSSSS", "yyyyMMdd-HH:mm:ss.SSS"].map(fmt => ({ fmt, pattern: LogMerge.compile(fmt) }));
  const median = a => {
    a.sort((x, y) => x - y);
    return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
  };

  // JSON properties and indented text belong to the record above; their dates are data, not the log clock.
  const continued = line => /^\s*"[^"]*"\s*:|^\s+(?!(?:TRACE|VERBOSE|DEBUG|INFO|INFORMATION|NOTICE|WARN|WARNING|ERR|ERROR|SEVERE|CRITICAL|FATAL)\b)[^\s\d[]/i.test(line);

  // The stamp that starts first on a line wins it, so a FIX time quoted inside a log text does not outvote the log's own clock.
  function choose(prefixes) {
    const list = [...custom, ...LogMerge.AUTO.map(pattern => ({ pattern }))], votes = list.map(() => 0);
    let left = 2000;
    for (const line of prefixes) {
      let best = -1, start = Infinity;
      list.forEach(({ pattern: p }, k) => {
        const m = p.re.exec(p.head ? line.slice(0, p.head) : line);
        if (m && m.index < start && Number.isFinite(LogMerge.stamp(p, line, 0))) { best = k; start = m.index; }
      });
      if (best < 0) continue;
      votes[best]++;
      if (!--left) break;
    }
    const top = Math.max(...votes);
    return top ? list[votes.indexOf(top)] : null;
  }

  function inspect(s, byLine, zones) {
    const sent = s.numbers.map(n => byLine.get(n)?.sent ?? null);
    let prefixes = s.lines.map((line, i) => byLine.get(s.numbers[i])?.prefix ?? line);
    const records = prefixes.map(p => continued(p) ? "" : p), clock = choose(records), hit = clock || choose(prefixes);
    if (clock) prefixes = records;
    const pattern = hit?.pattern;
    const times = prefixes.map(p => pattern ? LogMerge.stamp(pattern, p, 0) : NaN);
    const dateless = pattern?.id === "time";
    const anchors = [];
    if (dateless) {
      const parsed = LogMerge.parseSource(prefixes.join("\n"), { fmt: "@time" });
      const raw = times.slice();
      const days = times.map((t, i) => Number.isFinite(t) ? Math.floor(parsed.ts[i] / day) : 0);
      sent.forEach((t, i) => { if (t !== null) anchors.push(i); });
      let k = 0;
      times.forEach((t, i) => {
        if (!anchors.length) { times[i] += days[i] * day; return; }
        while (k + 1 < anchors.length && Math.abs(anchors[k + 1] - i) < Math.abs(anchors[k] - i)) k++;
        const j = anchors[k];
        const anchor = Number.isFinite(raw[j]) ? raw[j] : t;
        const local = sent[j] + (zones.get(s.id) || 0) * hour;
        times[i] += day * (Math.round((local - anchor) / day) + days[i] - days[j]);
      });
    }
    const diffs = [];
    times.forEach((t, i) => {
      if (Number.isFinite(t) && sent[i] !== null) diffs.push(t - sent[i]);
    });
    const hasLog = times.some(Number.isFinite), timed = hasLog || sent.some(t => t !== null);
    const fixed = pattern?.epoch || (pattern?.id === "iso" && prefixes.some(p => pattern.re.exec(p)?.[8]));
    const center = diffs.length ? median(diffs) : null;
    const estimate = Math.round(center / 900000) / 4;
    const guess = fixed ? 0 : diffs.length >= 5 && Math.abs(estimate) <= 14 ? estimate : null;
    const zone = zones.get(s.id) ?? guess;
    const skew = zone !== null && center !== null ? center - zone * hour : null;
    const fmt = hasLog ? hit?.fmt || pattern.id : timed ? "52" : "";
    return { ...s, sent, times, timed, hasLog, fmt, guess, zone, skew, assumed: dateless && !anchors.length };
  }

  function prepare(text, msgs) {
    const byLine = new Map();
    for (const m of msgs || FixLog.extract(text).items) {
      if (byLine.has(m.line)) continue;
      const sent = m.get ? m.get("52") : m.delim && FixCodec.split(m.raw, m.delim).find(f => f.tag === "52")?.value;
      byLine.set(m.line, { prefix: m.prefix.replace(/^\[S\d+\] ?/, ""), sent: FixTime.ms(sent) });
    }
    const data = LogLabels.read(text);
    const seen = new Set(), duplicate = new Set();
    for (const s of data.sources) {
      if (seen.has(s.name)) duplicate.add(s.name);
      seen.add(s.name);
    }
    for (const s of data.sources) if (duplicate.has(s.name)) s.name = s.id + " · " + s.name;
    data.sources = data.sources.map(s => inspect(s, byLine, data.zones));
    return data;
  }

  function attach(text, msgs) {
    if (!/^\[S\d+\]|^\/\/ S\d+ = /m.test(text)) return false;
    const { sources } = prepare(text, msgs), rows = new Map();
    if (sources.filter(s => s.id).length < 2) return false;
    for (const s of sources) {
      s.numbers.forEach((n, i) => rows.set(n, { s, i }));
    }
    for (const m of msgs) {
      const row = rows.get(m.line);
      if (!row || !row.s.id) continue;
      const { s, i } = row;
      m.source = s.id;
      m.sourceName = s.name;
      if (Number.isFinite(s.times[i])) {
        m.logTime = s.times[i];
        if (s.zone !== null) m.logUtc = m.logTime - s.zone * hour;
      }
    }
    return true;
  }

  function merge(data) {
    const out = [...data.headers], zones = new Map(data.zones);
    const groups = [], ts = [], tail = [];
    const dated = data.sources.find(s => s.timed && !s.assumed);
    const base = dated && dated.times.map((t, i) => Number.isFinite(t) ? t - dated.zone * hour : dated.sent[i]).find(Number.isFinite);
    for (let s of data.sources) {
      if (s.id && s.zone !== null && (zones.has(s.id) || s.zone !== s.guess)) {
        zones.set(s.id, s.zone);
        if (s.fmt === "time") {
          const corrected = s.sent.map((t, i) => t !== null && Number.isFinite(s.times[i]) ? Math.round((t + s.zone * hour - s.times[i]) / day) : null);
          const shift = corrected.find(v => v !== null);
          if (shift) s = { ...s, times: s.times.map(t => t + shift * day) };
        }
      }
      const prefix = s.id ? "[" + s.id + "] " : "";
      let group = [], started = false;
      s.lines.forEach((line, i) => {
        const t = Number.isFinite(s.times[i]) ? s.times[i] - s.zone * hour + (s.assumed && base ? Math.floor(base / day) * day : 0) : s.sent[i];
        if (t !== null) {
          if (started) group = [];
          started = true;
          groups.push(group);
          ts.push(t);
        }
        group.push(prefix + line);
      });
      if (!s.timed) for (const line of group) tail.push(line);
    }
    for (const [id, h] of zones) out.push("// TZ " + id + " = " + LogLabels.offset(h));
    // Flatten groups in source order because LogMerge stores source indices in a byte.
    const order = LogMerge.merge([{ lines: groups, ts, head: new Uint8Array(ts.length).fill(1), lvl: [] }]);
    for (const i of order.gStart) for (const line of groups[i]) out.push(line);
    return out.concat(tail).join("\n");
  }
  return { prepare, attach, merge };
})();
