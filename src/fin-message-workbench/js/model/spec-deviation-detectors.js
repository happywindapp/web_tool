// Catalog dev/bug entries ⇒ per-message detector: the message follows the system (code) variant instead of the VSDC spec ⇒ warn with the entry id (decision 6).
// Detector(c) returns the FinItem(s) to point at, true (point at the message) or falsy. covers = parser/validator ruleIds on the same line that the warning explains.
const FinDevRules = (() => {
  const RECEIVER = c => (c.msg.b2 && c.msg.b2.io === "I" ? c.msg.b2.receiver.slice(0, 8) : "");
  const sub = c => (c.v.get("12") || "").trim();
  const empty = (c, key) => { const it = c.v.item(key); return it && it.value.trim() === "" ? it : null; };
  const eq = (c, key, value) => { const it = c.v.item(key); return it && it.value.trim() === value ? it : null; };
  const singleColon = (c, key) => c.v.items.filter(it => it.single && (it.key === key || (!key.includes("::") && it.f.tag === key)));

  // Keyed by the id without its profile prefix ("bond.dev.98c-fraction" ⇒ "dev.98c-fraction").
  const RULES = {
    "dev.char-92": { test: c => c.v.items.filter(it => it.value.includes("?_92?")) },
    "dev.ascii-only": { test: c => c.v.items.filter(it => FinFormatCheck.badChar(it.value)), covers: ["fin.charset", "fin.format"] },
    "dev.affm-bic": { test: c => eq(c, "95R::AFFM", "VSDSVN01") },
    "dev.98c-fraction": { test: c => c.v.all("98C::TRAD").find(it => /^\d{14}\.\d+$/.test(it.value.trim())), covers: ["fin.format"] },
    "dev.90b-deal-no-actu": { test: c => c.v.all("90B::DEAL").find(it => /^[A-Z]{3}\d[\d,]*$/.test(it.value.trim())), covers: ["fin.format"] },
    "dev.518-tpro": { test: c => !c.v.has("70E::SPRO") && c.v.item("70E::TPRO"), covers: ["fin.field-unexpected"] },
    "dev.22h-single-colon": { test: c => singleColon(c, "22H::ACCT"), covers: ["fin.qual-single-colon"] },
    "dev.70d-single-colon": { test: c => singleColon(c, "70D::REGI"), covers: ["fin.qual-single-colon"] },
    "dev.007-spro-single-colon": { test: c => singleColon(c, "70E::SPRO"), covers: ["fin.qual-single-colon"] },
    "dev.98a-single-colon": { test: c => singleColon(c, "98A"), covers: ["fin.qual-single-colon"] },
    "dev.001-missing-94d-city": { test: c => !c.v.has("94D::CITY") },
    "dev.201-itype-location": { test: c => c.v.item("95R::ITYP") },
    "dev.203-genl-fields": { test: c => !["94G::PTYP", "94G::JOBT", "94G::DAAS"].some(k => c.v.has(k)) },
    "dev.trade-confirm-subcode": { test: c => sub(c) !== "208" && c.v.item("12") },
    "dev.stat-qualifier": { test: c => !c.v.has("20C::STAT") && c.v.all("20C::RELA").find(it => it.f.seq.endsWith("STAT")) },
    "dev.010-spro-lines": { test: c => { const it = c.v.item("70E::SPRO"); return it && it.value.split("\n").length >= 6 ? it : null; } },
    "bug.010-77e-literal": { test: c => c.v.item("77E::CASH"), covers: ["fin.field-unexpected"] },
    "dev.540-95s-single-slash": { test: c => c.v.all("95S::ALTE").find(it => /^:95S::ALTE\/[^/]/.test(it.line)) },
    "dev.542-prev-on-newm": { test: c => (c.v.get("23G") || "").startsWith("NEWM") && c.v.item("20C::PREV") },
    "dev.custody-receiver": { test: c => RECEIVER(c) && RECEIVER(c) !== c.profile.vsdBic },
    "bug.close-account-bond-template": { test: c => RECEIVER(c) && RECEIVER(c) !== c.profile.vsdBic },
    "dev.546-empty-link": { test: c => empty(c, "13A::LINK"), covers: ["fin.empty-field"] },
    "dev.transfer-close-subcode": { test: c => sub(c) === "115" && c.v.item("12") },
    "dev.allocation-subcode": { test: c => ["308", "309"].includes(sub(c)) && c.v.item("12") },
    "bug.309-empty-reas": { test: c => empty(c, "70D::REAS"), covers: ["fin.empty-field"] },
    "dev.report-subcode": { test: c => sub(c) === "320" && c.v.item("12") },
    "dev.303-issu": { test: c => c.v.item("98A::ISSU") },
    "dev.005-77e": { test: c => eq(c, "77E", "TRADE") },
    "dev.006-missing-stat": { test: c => !c.v.has("20C::STAT") },
    "dev.567-link-598": { test: c => eq(c, "13A::LINK", "598") },
    "bug.005-006-stray-16s-stat": { test: c => c.msg.issues.some(x => x.ruleId === "fin.seq-unopened" && x.params.name === "STAT") },
  };

  // Not decidable from one message, or already reported by the parser under its own ruleId.
  const NOT_PER_MESSAGE = {
    "dev.b2-receiver-length": "fin.b2-receiver-11", "dev.ack-a21": "fin.ack-a21",
    "dev.fixed-isn-chk": "", "dev.003-no-template": "",
  };

  const short = id => id.slice(id.indexOf(".") + 1);

  // Keys named in the spec/code fragments of a dev entry (":70E::TPRO//", ":12:010 / :12:011", ":95R::ITYP trong REGDET").
  function fragmentKeys(s) {
    if (!/^[:]/.test(s || "")) return [];
    return s.split(/\s+(?=:)/).map(frag => {
      const m = /^:(\d\d[A-Z]?)::([A-Z0-9]{4})/.exec(frag);
      const p = m ? null : FinCatalog.parseLine(frag.split(/\s/)[0]);
      return m ? `${m[1]}::${m[2]}` : p ? p.key : "";
    }).filter(k => k && !k.startsWith("16"));
  }

  // [{dev, at: FinItem[], covers}] for the type's and profile's dev entries that match the message.
  function detect(msg, profile, type, v) {
    const c = { msg, profile, type, v }, out = [];
    for (const d of (profile.dev || []).concat(type ? type.dev || [] : [])) {
      const rule = RULES[short(d.id)];
      if (!rule) continue;
      const hit = rule.test(c), at = hit === true ? [] : [].concat(hit || []);
      if (hit && (hit === true || at.length)) out.push({ dev: d, at, covers: rule.covers || [] });
    }
    return out;
  }

  return { detect, fragmentKeys, short, has: id => !!RULES[short(id)] || short(id) in NOT_PER_MESSAGE };
})();
