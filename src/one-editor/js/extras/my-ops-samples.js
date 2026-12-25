// Sample operations (the menu of the code bar) and the phase 31 demos: each opens the code in one view, fake data in the other, and tries it.
const MyOpsSamples = (() => {
  const CODE = {
    blank: `// @name  My operation
// @lang  Plain Text
// ctx: name, lang, lines, args, csv.parse(text, { header }), csv.stringify(rows)
// "// @args" fills ctx.args. It is saved with the code: no password or token there.
function run(text, ctx) {
  return ctx.lines.map(line => line.trim()).join("\\n");
}
`,
    utc: `// @name  UTC to +07:00
// @lang  Log
function run(text, ctx) {
  const utc = /\\b\\d{4}-\\d\\d-\\d\\d([T ])\\d\\d:\\d\\d:\\d\\d(?:[.,]\\d+)?Z/g;
  let n = 0;
  const out = text.replace(utc, (s, sep) => {
    const ms = Date.parse(s.replace(" ", "T").replace(",", "."));
    if (Number.isNaN(ms)) return s;
    n++;
    const fraction = /[.,]\\d+/.exec(s)?.[0] ?? "";
    return new Date(ms + 7 * 3600e3).toISOString().slice(0, 19).replace("T", sep) + fraction + "+07:00";
  });
  return { text: out, notes: [n + " timestamps changed"] };
}
`,
    json: `// @name  JSON inside log lines
// @lang  JSON
function run(text, ctx) {
  const found = [];
  for (const line of ctx.lines) {
    for (let at = line.search(/[{[]/); at >= 0;) {
      const end = close(line, at);
      let value;
      try { value = end > 0 ? JSON.parse(line.slice(at, end)) : undefined; } catch { value = undefined; }
      const isJson = value && typeof value === "object";
      if (isJson) found.push(value);
      const next = line.slice(isJson ? end : at + 1).search(/[{[]/);
      at = next < 0 ? -1 : next + (isJson ? end : at + 1);
    }
  }
  return { text: JSON.stringify(found, null, 2) + "\\n", notes: [found.length + " JSON values"] };
}

// Index after the bracket that closes the one at "from", 0 when it stays open.
function close(line, from) {
  let depth = 0, quoted = false;
  for (let i = from; i < line.length; i++) {
    const c = line[i];
    if (quoted) { if (c === "\\\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return i + 1;
  }
  return 0;
}
`,
    order: `// @name  Group lines by order id
// @lang  Log
// @args  ORD-\\d+
function run(text, ctx) {
  const id = new RegExp(ctx.args || "ORD-\\\\d+");
  const groups = new Map();
  for (const line of ctx.lines) {
    const key = id.exec(line)?.[0];
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }
  const parts = [...groups].map(([key, lines]) => "== " + key + " (" + lines.length + ") ==\\n" + lines.join("\\n"));
  return { text: parts.join("\\n\\n") + "\\n", notes: [groups.size + " orders"] };
}
`,
  };
  const BAD = {
    syntax: `// @name  Broken: syntax error
// The brace of "if" on line 4 is never closed properly.
function run(text, ctx) {
  if (text.length > 0 {
    return text;
  }
}
`,
    throws: `// @name  Broken: throws on line 5
function run(text, ctx) {
  const first = ctx.lines[0];
  console.log("first line:", first);
  return first.missing.toUpperCase();
}
`,
  };
  const LOG = `2026-12-25T02:15:03.120Z INFO  gateway  order ORD-1001 received {"orderId":"ORD-1001","side":"BUY","qty":500}
2026-12-25T02:15:03.480Z INFO  risk     order ORD-1002 received {"orderId":"ORD-1002","side":"SELL","qty":200}
2026-12-25T02:15:04.007Z INFO  risk     order ORD-1001 accepted {"orderId":"ORD-1001","limit":{"used":0.42}}
2026-12-25T02:15:04.950Z WARN  gateway  order ORD-1002 retry 1
2026-12-25T23:59:59.999Z ERROR gateway  order ORD-1002 rejected {"orderId":"ORD-1002","reason":"limit {daily}"}
`;
  const demo = (file, code) => ({
    payload: () => ({ v: 1, views: [[{ n: file + ".js", l: "JavaScript", t: code }], [{ n: "orders.log", l: "Log", t: LOG }]] }),
    after: () => setTimeout(() => [...document.querySelectorAll(".mo-bar button.main")].find(b => b.offsetParent)?.click(), 300),
  });
  return { code: k => CODE[k] || CODE.blank, demos: { "my-op-utc": demo("utc-to-plus-7", CODE.utc), "my-op-json": demo("json-in-log", CODE.json), "my-op-order": demo("group-by-order", CODE.order), "my-op-syntax": demo("broken-syntax", BAD.syntax), "my-op-throws": demo("broken-line-5", BAD.throws) } };
})();
Object.assign(PowerDemos, MyOpsSamples.demos);
