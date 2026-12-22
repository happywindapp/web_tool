// Masks a .fin text for share links: accounts, names/contact/ID, member BICs, optional amounts; same original ⇒ same mask so chains still link.
// Replacements are made at field positions of the original text, so blocks, tags and line structure stay intact.
const FinMask = (() => {
  const DEFAULTS = { account: true, name: true, bic: true, amount: false };
  const IS_BIC = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
  const SWEEP_MIN = 6;
  // Member BIC8s inside a field: whole value (95P, 52A, 95R party), prefix of "BIC.TYPE" accounts, "//BIC" or "[BIC]" in CCP 72 — never the business code.
  function bicsIn(it) {
    const first = it.value.split("\n")[0].trim();
    if (/^(95P|52A|95R::(BUYR|SELL))$/.test(it.key)) return IS_BIC.test(first) ? [first.slice(0, 8)] : [];
    if (/^(25|50K|59)$/.test(it.key)) { const b = first.split(".")[0]; return IS_BIC.test(b) ? [b.slice(0, 8)] : []; }
    if (it.key === "72") return [...it.value.matchAll(/(?:\/\/|\[)([A-Z]{6}[A-Z0-9]{2})(?:[A-Z0-9]{3})?(?=\]|\s|$)/g)].map(m => m[1]);
    return [];
  }
  // Free-text fields swept for masked values repeated in them (account inside 70E::ADTX, 70D::REAS…).
  const FREE_TEXT = /^(70[A-Z]?|72|77E|79)(::|$)/;
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pad = (n, w) => String(n).padStart(w, "0");
  const codeLike = s => /^[A-Z]{4}$/.test(s);
  const vsdBics = () => new Set(FinCatalog.profiles().flatMap(p => p.vsdBics).concat("VSDSVN18"));

  // Category of a field key ⇒ line masker (lines: raw value lines, first line after "QUAL//").
  function rules(token) {
    const each = (cat, make) => lines => lines.map(l => (l.trim() ? token(cat, l, make) : l));
    const digits = keep => lines => lines.map((l, i) => (i ? l : l.slice(0, keep) + l.slice(keep).replace(/\d+/g, d => "1" + "0".repeat(d.length - 1))));
    return [
      [/^97A/, "account", each("acct", n => "ACC" + pad(n, 7))],
      [/^70D::REGI$/, "account", each("acct", n => "ACC" + pad(n, 7))],
      [/^(25|50K|59)$/, "account", lines => lines.map(l => l.replace(/^([A-Z0-9]{8}\.[A-Z]+\.)(.+)$/, (_, head, rest) => head + token("acct", rest, n => "ACC" + pad(n, 7))))],
      [/^(95Q|70E::REGI|70D::DENC|94G::ADDR|94G::ISSU)/, "name", each("name", n => "MASKED TEXT " + n)],
      [/^94G::EMAI$/, "name", each("mail", n => `masked${n}(at)example.com`)],
      [/^94G::PHON$/, "name", each("phone", n => "09" + pad(n, 8))],
      [/^95S::ALTE$/, "name", lines => lines.map((l, i) => (i ? l : l.replace(/[^/]+$/, id => token("id", id, n => "ID" + pad(n, 10)))))],
      [/^(36B|90B|19A|32B)/, "amount", digits(0)],
      [/^32A$/, "amount", digits(9)],
    ];
  }

  function mask(text, options) {
    const opts = Object.assign({}, DEFAULTS, options), src = text || "";
    const maps = new Map();
    let count = 0;
    const token = (cat, original, make) => {
      if (codeLike(original.trim())) return original;
      if (!maps.has(cat)) maps.set(cat, new Map());
      const m = maps.get(cat);
      if (!m.has(original)) m.set(original, make(m.size + 1));
      return m.get(original);
    };
    const table = rules(token).filter(r => opts[r[1]]);
    const starts = FinSplit.lineIndex(src).starts;
    const edits = [], free = [], bics = new Set(), vsd = vsdBics();
    const offsetOf = pos => starts[pos.line - 1] + pos.col - 1;
    for (const m of FinBlocks.parse(src).messages) {
      if (opts.bic) for (const b of [m.b1 && m.b1.bic8, m.b2 && m.b2.receiver.slice(0, 8), m.b2 && m.b2.sender.slice(0, 8)]) if (b) bics.add(b);
      for (const it of FinIdentify.view(m).items) {
        if (opts.bic) for (const b of bicsIn(it)) bics.add(b);
        const rule = table.find(r => r[0].test(it.key));
        if (!rule) { if (FREE_TEXT.test(it.key)) free.push(...it.f.lines); continue; }
        const raws = it.f.lines.map(l => l.raw), next = rule[2](raws);
        it.f.lines.forEach((l, k) => { if (next[k] !== raws[k]) edits.push({ at: offsetOf(l.pos), len: raws[k].length, text: next[k] }); });
      }
    }
    count += edits.length;
    // Second pass, free-text lines only (never block 1/2 or dates): a masked value repeated there is masked too.
    const swept = new Map();
    for (const m of maps.values()) for (const [orig, masked] of m) if (orig.trim().length >= SWEEP_MIN) swept.set(orig.trim(), masked);
    if (swept.size) {
      const re = new RegExp([...swept.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join("|"), "g");
      for (const l of free) {
        const text = l.raw.replace(re, s => (count++, swept.get(s)));
        if (text !== l.raw) edits.push({ at: offsetOf(l.pos), len: l.raw.length, text });
      }
    }
    const chunks = [];
    let at = 0;
    for (const e of edits.sort((a, b) => a.at - b.at)) { chunks.push(src.slice(at, e.at), e.text); at = e.at + e.len; }
    chunks.push(src.slice(at));
    let out = chunks.join("");
    // Member BICs ⇒ fake VSDDEMXX, VSDDEM01…; fake ones already present are kept and never reused.
    let n = 0;
    const next = () => { let c; do c = "VSDDEM" + (n ? pad(n, 2) : "XX"), n++; while (bics.has(c)); return c; };
    const fakes = new Map([...bics].filter(b => /^[A-Z]{6}[A-Z0-9]{2}$/.test(b) && !vsd.has(b) && !b.startsWith("VSDDEM")).sort().map(b => [b, next()]));
    if (fakes.size) out = out.replace(new RegExp([...fakes.keys()].join("|"), "g"), b => (count++, fakes.get(b)));
    return { text: out, count };
  }

  return { mask, DEFAULTS };
})();
