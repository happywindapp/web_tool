// Query parser for the #q search box: supports negation (!35=0, -55=ABC), numeric comparisons (38>1000, 44<=99000),
// tag presence (has:373, !has:58), tag=value (quoted or unquoted), and free-text terms. Zero user-supplied RegExp (ReDoS-safe).
const FixQuery = (() => {
  const NUM = /^-?(\d+\.?\d*|\.\d+)$/;

  function tokenize(raw) {
    const s = String(raw || "").trim(), out = [];
    let cur = "", q = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === q) q = ""; else cur += c; }
      else if (c === '"' || c === "'") q = c;
      else if (/\s/.test(c)) { if (cur) { out.push(cur); cur = ""; } }
      else cur += c;
    }
    if (cur) out.push(cur);
    return out;
  }

  function parse(raw) {
    return tokenize(raw).map(tok => {
      let neg = false, t = tok;
      if ((t.startsWith("!") || t.startsWith("-")) && t.length > 1) { neg = true; t = t.slice(1); }
      const hasM = /^has:(\d+)$/i.exec(t);
      if (hasM) return { kind: "has", tag: hasM[1], neg };
      const cmpM = /^(\d+)(>=|<=|>|<)(.+)$/.exec(t);
      if (cmpM && NUM.test(cmpM[3])) return { kind: "cmp", tag: cmpM[1], op: cmpM[2], n: Number(cmpM[3]), neg };
      const eqM = /^(\d+)=(.*)$/.exec(t);
      if (eqM) return { kind: "eq", tag: eqM[1], v: eqM[2].toLowerCase(), neg };
      return { kind: "text", v: t.toLowerCase(), neg };
    });
  }

  function testOne(m, hay, term) {
    let ok = false;
    if (term.kind === "has") ok = m.all(term.tag).length > 0;
    else if (term.kind === "cmp") {
      ok = m.all(term.tag).some(v => {
        if (!NUM.test(v)) return false;
        const x = Number(v);
        if (term.op === ">") return x > term.n;
        if (term.op === ">=") return x >= term.n;
        if (term.op === "<") return x < term.n;
        return x <= term.n;
      });
    } else if (term.kind === "eq") ok = m.all(term.tag).some(v => v.toLowerCase().includes(term.v));
    else ok = hay.includes(term.v);
    return term.neg ? !ok : ok;
  }

  function match(m, terms) {
    if (!terms.length) return true;
    const hay = (m.prefix + " " + m.raw).toLowerCase();
    return terms.every(t => testOne(m, hay, t));
  }

  return { parse, match };
})();
