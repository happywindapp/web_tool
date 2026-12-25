// "file:line" places in a log or stack trace line (.NET, Java, Go, Node / TS, Python, any path with a code extension) → { from, to, path, line, col, fn, kind }. Every scan is linear in the line length.
const SourceLoc = (() => {
  const MAX = 2000, BACK = 400;
  const EXT = "cshtml|razor|csproj|cs|vb|fs|java|kts|kt|scala|groovy|go|svelte|vue|mjs|cjs|jsx|js|mts|cts|tsx|ts|pyx|py|rb|php|rs|cpp|cxx|cc|c|hpp|hxx|hh|h|swift|mm|m|dart|lua|pl|pm|exs|ex|erl|hs|clj|sql|bash|sh|psm1|ps1|html|scss|less|css|yaml|yml|json|toml|xml|proto|tf";
  const HIT = new RegExp("\\.(" + EXT + "):(\\d{1,7})(?::(\\d{1,6}))?(?!\\w|:\\d|\\.\\d)", "gi"), NET = /:line (\d{1,7})(?!\w)/g, PY = /File "([^"]{1,1000})", line (\d{1,7})(?:, in ([^\s,]{1,200}))?/g;
  const PATH_CHAR = /[\p{L}\p{N}_\-./\\@~+$%#]/u;
  // Endings that are also top-level domains: "api.demo.sh:443" is a server unless the text looks like a path.
  const DOMAIN = /^(?:rs|sh|py|pl|cc|pm|cs|ml|mm|tf)$/i;

  // <PlaceAsync>d__5.MoveNext, <>c.<Place>b__0, Outer$Inner.run, OrderService.place → the plain function name; "" when it has none.
  function plain(name) {
    const gen = /<(\w+)>[a-z]__/.exec(name);
    if (gen) return gen[1];
    const s = name.replace(/\(.*$/, "").replace(/(?:\.func\d+|\.\d+|-fm)+$/, "").replace(/\[[^\]]*\]|`\d+/g, ""), last = s.split(/[.:/#]/).pop().replace(/^lambda\$(\w+)\$\d+$/, "$1");
    return /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(last) && !/^(?:anonymous|new|eval|module)$/.test(last) && !/\.c?ctor$|<c?l?init>$/.test(s) ? last : "";
  }

  function clean(p) {
    let s = p.replace(/^file:\/+(?=[A-Za-z]:)/i, "").replace(/^file:\/\//i, "").replace(/^webpack(?:-internal)?:\/+(?:[\w-]+\/)?/i, "");
    if (/%[0-9A-F]{2}/i.test(s)) try { s = decodeURIComponent(s); } catch { /* a plain % in a name */ }
    return s.replace(/\\/g, "/").replace(/^(?:\.\.?\/)+/, "");
  }

  // Start of the path that ends at `end`; -1 = not a file (URL, server name).
  function pathStart(s, end, stop) {
    const min = Math.max(0, end - BACK, stop);
    let i = end;
    while (i > min && PATH_CHAR.test(s[i - 1])) i--;
    if (i > min && s[i - 1] === ":") {
      const scheme = /(?:^|[^A-Za-z])([A-Za-z][A-Za-z-]*)$/.exec(s.slice(Math.max(0, i - 24), i - 1))?.[1] || "";
      if (scheme.length === 1 && /^[\\/]/.test(s.slice(i, i + 1))) { i -= 2; if (/^file:\/\/\/$/i.test(s.slice(Math.max(0, i - 8), i))) i -= 8; }
      else if (/^(?:file|webpack|webpack-internal)$/i.test(scheme) && s.startsWith("//", i)) return i - 1 - scheme.length;
      // The rest of a URL: http://localhost:5173/src/a.ts:42:17.
      else if (s.startsWith("//", i) || /[A-Za-z][A-Za-z+.-]*:\/\/[^\s"'<>()]*$/.test(s.slice(Math.max(0, i - 200), i))) return -1;
    }
    // A path with spaces is only read whole between brackets or quotes: "(C:\My Code\a.ts:4:2)".
    if (i > min && s[i - 1] === " ") for (let j = i - 1; j >= min; j--) if (s[j] === "(" || s[j] === '"') { if (/^(?:[A-Za-z]:[\\/]|\/|file:\/\/)/.test(s.slice(j + 1, j + 9))) return j + 1; break; }
    return i;
  }

  // line: text of one line (or a window of it); prev: the line above, where Go writes the function name.
  function spots(line, prev = "") {
    const s = String(line), out = [];
    const add = (from, to, raw, ln, col, fn, kind) => { const path = clean(raw); if (+ln > 0 && path && !out.some(x => from < x.to && to > x.from)) out.push({ from, to, path, line: +ln, col: col ? +col : 0, fn: fn || "", kind }); };
    if (s.includes(":line ")) for (const m of s.matchAll(NET)) {
      const lead = s.slice(Math.max(0, m.index - 1000), m.index), cut = lead.lastIndexOf(" in "), base = m.index - lead.length;
      if (cut < 0) continue;
      const raw = lead.slice(cut + 4), head = lead.slice(0, cut), at = head.lastIndexOf("at ");
      if (/[\\/]|\.\w+$/.test(raw) && raw.trim()) add(base + cut + 4, m.index + m[0].length, raw.trim(), m[1], 0, at < 0 ? "" : plain(head.slice(at + 3)), "net");
    }
    if (s.includes('File "')) for (const m of s.matchAll(PY)) if (!/^<.*>$/.test(m[1])) add(m.index + 6, m.index + m[0].length - (m[3] ? m[3].length + 5 : 0), m[1], m[2], 0, m[3] && !m[3].startsWith("<") ? m[3] : "", "py");
    let stop = 0;
    for (const m of s.matchAll(HIT)) {
      const from = pathStart(s, m.index, stop), to = m.index + m[0].length;
      stop = to;
      if (from < 0 || from >= m.index) continue;
      const raw = s.slice(from, m.index + 1 + m[1].length), name = raw.split(/[\\/]/).pop();
      if (DOMAIN.test(m[1]) && name === raw && raw.split(".").length > 2) continue;
      const head = s.slice(Math.max(0, from - BACK), from), call = /(?:^|\s)at (?:async )?(?:new )?([^\s(]+)(?: \[as [^\]]*\])? ?\($/.exec(head);
      if (/^(?:java|kt|scala|groovy)$/i.test(m[1]) && name === raw && call) {
        const full = call[1].slice(call[1].lastIndexOf("/") + 1), pack = full.split(".").slice(0, -2).filter(x => /^[a-z_][\w]*$/.test(x));
        add(from, to, [...pack, raw].join("/"), m[2], 0, plain(full), "java");
      } else if (/^go$/i.test(m[1])) {
        const up = String(prev).slice(0, MAX), call2 = /^\s+\S/.test(s) && from === s.search(/\S/) ? /^(?:created by )?(\S+?)(?:\((?:[^()]|\([^()]*\))*\))?(?: in goroutine \d+)?\s*$/.exec(up) : null;
        add(from, to, raw, m[2], m[3], call2 && call2[1].includes(".") ? plain(call2[1].replace(/\(\*?(\w+)\)/g, "$1")) : "", "go");
      } else add(from, to, raw, m[2], m[3], call ? plain(call[1]) : "", call ? "js" : "any");
    }
    return out.sort((a, b) => a.from - b.from);
  }

  // The place under column `at` of a line, looking only at the 2,000 characters around it.
  function find(line, at, prev = "") {
    const from = Math.max(0, at - MAX / 2), hit = spots(line.slice(from, from + MAX), prev).find(x => x.from + from <= at && at <= x.to + from);
    return hit ? { ...hit, from: hit.from + from, to: hit.to + from } : null;
  }

  // How many folders / names at the end of both paths are the same (1 = file name only).
  function tail(a, b) {
    const x = a.toLowerCase().split("/").filter(Boolean), y = b.toLowerCase().split("/").filter(Boolean);
    let n = 0;
    while (n < x.length && n < y.length && x.at(-1 - n) === y.at(-1 - n)) n++;
    return n;
  }
  // files [{ path }] with the same name → the ones sharing the longest end of the path.
  function best(path, files) {
    const rated = files.map(f => ({ f, n: tail(path, f.path) })).filter(x => x.n), top = Math.max(0, ...rated.map(x => x.n));
    return { score: top, files: rated.filter(x => x.n === top).map(x => x.f), all: rated.sort((x, y) => y.n - x.n).map(x => x.f) };
  }

  // Does function fn really hold this line? false only when the source clearly says no. syms = SymbolExtract rows [name, kind, line, col].
  function holds(text, fn, line, syms) {
    if (!fn) return true;
    const name = fn.replace(/^(?:get|set|add|remove)_/, "");
    const lines = text.split("\n"), word = new RegExp("(?<![\\p{L}\\p{N}_$])" + name.replace(/\$/g, "\\$") + "(?![\\p{L}\\p{N}_$])", "u");
    if (!word.test(text)) return false;
    const own = syms.filter(s => s[0] === name && /^(?:function|method|func|procedure|class|const|property)$/.test(s[1]));
    if (!own.length) return true;
    const indent = n => /^\s*/.exec(lines[n - 1] || "")[0].replace(/\t/g, "    ").length;
    return own.some(d => d[2] <= line && !syms.some(o => o[2] > d[2] && o[2] <= line && /^(?:function|method|func|procedure|class)$/.test(o[1]) && indent(o[2]) <= indent(d[2])));
  }

  return { MAX, spots, find, best, tail, holds, plain };
})();
if (typeof module !== "undefined") module.exports = { SourceLoc };
