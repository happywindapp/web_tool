const LogLabels = (() => {
  const marker = /^\[(S\d+)\] ?/;
  const header = /^\/\/ (S\d+) = (.*)$/;
  const zone = /^\/\/ TZ (S\d+) = ([+-]?\d+(?:\.\d+)?)$/;
  const offset = h => (h >= 0 ? "+" : "") + h;
  function label(parts) {
    const names = [], rows = [];
    parts.forEach(({ name, text }, i) => {
      const id = "S" + (i + 1);
      names.push("// " + id + " = " + name.split(/[\\/]/).pop().replace(/[\r\n]/g, " "));
      for (const line of text.split(/\r\n?|\n/)) rows.push("[" + id + "] " + line);
    });
    return names.concat(rows).join("\n");
  }

  function read(text) {
    const sources = new Map(), headers = [], zones = new Map();
    function source(id) {
      if (!sources.has(id)) sources.set(id, { id, name: id, lines: [], numbers: [] });
      return sources.get(id);
    }
    let body = false;
    for (const [i, line] of text.split(/\r\n?|\n/).entries()) {
      const h = !body && header.exec(line), z = !body && zone.exec(line);
      if (h && !sources.has(h[1])) {
        source(h[1]).name = h[2] || h[1];
        headers.push(line);
      } else if (z && !zones.has(z[1]) && Math.abs(+z[2]) <= 14) {
        zones.set(z[1], +z[2]);
      } else {
        body = true;
        const m = marker.exec(line), s = source(m ? m[1] : "");
        s.lines.push(m ? line.slice(m[0].length) : line);
        s.numbers.push(i + 1);
      }
    }
    return { headers, zones, sources: [...sources.values()] };
  }
  return { label, read, offset };
})();
