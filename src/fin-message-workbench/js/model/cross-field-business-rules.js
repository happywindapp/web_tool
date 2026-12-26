// Network-validated cross-field business rules and ISO check digits (ISIN / LEI).
// Each rule is { id, level, applies(msg), check(msg) => issues[] }; every rule runs only when its required fields exist.
const FinCrossRules = (() => {
  const PARTY_SIDE = { "541": "DEAG", "544": "DEAG", "543": "REAG", "546": "REAG" };
  const EPS = 1e-9;

  const issue = (level, at, ruleId, msg, params) => ({ level, line: at.line, col: at.col, ruleId, msg, params: params || {} });
  const firstLine = s => (s || "").split("\n")[0].trim();
  const parseDec = s => { const n = Number(s.replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
  const fmtNum = n => String(Math.round(n * 1e6) / 1e6);

  function date8(it) {
    const d = it ? firstLine(it.value).slice(0, 8) : "";
    return /^\d{8}$/.test(d) && FinFormatCheck.validDate(d) ? d : "";
  }

  // ISO 15022 19A leading "N" marks cash leg sign; compare magnitude against unsigned price × quantity.
  function parse19A(it) {
    const m = /^N?([A-Z]{3})([0-9]+(?:,[0-9]*)?)$/.exec(firstLine(it && it.value));
    const num = m ? parseDec(m[2]) : NaN;
    return Number.isFinite(num) ? { it, ccy: m[1], num } : null;
  }

  // Accepts SWIFT "ACTU/VND100000," and Bond dialect "VND100000"; skips PRCT and other non-ACTU price codes.
  function parse90B(it) {
    const m = /^(?:([A-Z0-9]{4})\/)?([A-Z]{3})([0-9]+(?:,[0-9]*)?)$/.exec(firstLine(it && it.value));
    if (!m || (m[1] && m[1] !== "ACTU")) return null;
    const num = parseDec(m[3]);
    return Number.isFinite(num) ? { it, ccy: m[2], num } : null;
  }

  function parse36BUnit(v) {
    const it = v.item("36B::CONF") || v.item("36B::SETT") || v.item("36B::ESTT") || v.items.find(x => x.f.tag === "36B");
    const m = /^([A-Z]{4})\/([0-9]+(?:,[0-9]*)?)$/.exec(firstLine(it && it.value));
    if (!m || m[1] !== "UNIT") return null;
    const num = parseDec(m[2]);
    return Number.isFinite(num) ? { it, num } : null;
  }

  function currenciesOf(v) {
    const out = [];
    for (const it of v.items) {
      const tag = it.f.tag, s = firstLine(it.value);
      const m = tag === "19A" ? /^N?([A-Z]{3})[0-9]/.exec(s)
        : tag === "90B" ? /^(?:(?!PRCT\/)[A-Z0-9]{4}\/)?([A-Z]{3})[0-9]/.exec(s)
        : tag === "32A" ? /^\d{6}([A-Z]{3})[0-9]/.exec(s) : null;
      if (m) out.push({ it, ccy: m[1] });
    }
    return out;
  }

  // Only 12-char ISIN candidates ("ISIN xxxxxxxxxxxx"): VSD Carbon MT546 puts 6/9-char local codes after "ISIN " (already flagged by fin.format).
  function isinItemsOf(v) {
    const out = [];
    for (const it of v.all("35B")) {
      const m = /^ISIN ([A-Z0-9]{12})$/.exec(firstLine(it.value));
      if (m) out.push({ it, code: m[1] });
    }
    return out;
  }

  function leiItemsOf(v) {
    const out = [];
    for (const it of v.items) {
      const first = firstLine(it.value);
      if (it.f.tag === "95L" || it.key.endsWith("::LEIC") || it.key.endsWith("::LEI")) {
        if (first) out.push({ it, code: first });
      } else if (it.f.tag === "95S") {
        const parts = first.split("/"), idx = parts.findIndex(p => p === "LEI" || p === "LEIC");
        const code = idx >= 0 && parts.length > idx + 1 ? parts[parts.length - 1].trim() : "";
        if (code) out.push({ it, code });
      } else {
        for (const m of it.value.matchAll(/(?:^|[\s/:])LEI\/([A-Z0-9]{20})(?![A-Z0-9])/g)) out.push({ it, code: m[1] });
      }
    }
    return out;
  }

  function settDatesOf(v) {
    const out = [];
    for (const key of ["98A::SETT", "98A::ESET"]) {
      for (const it of v.all(key)) {
        const d = date8(it);
        if (d) out.push({ it, key, d, iso: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` });
      }
    }
    return out;
  }

  const RULES = [
    {
      id: "fin.x-settle-before-trade",
      level: "error",
      applies(msg) {
        const v = FinIdentify.view(msg);
        return !!(date8(v.item("98A::SETT")) && date8(v.item("98A::TRAD") || v.item("98C::TRAD")));
      },
      check(msg) {
        const v = FinIdentify.view(msg), settItem = v.item("98A::SETT");
        const sett = date8(settItem), trad = date8(v.item("98A::TRAD") || v.item("98C::TRAD"));
        if (!sett || !trad || sett >= trad) return [];
        return [issue("error", settItem.f.valuePos, "fin.x-settle-before-trade",
          "Ngày thanh toán :98A::SETT: ({sett}) nhỏ hơn ngày giao dịch ({trad})", { sett, trad })];
      },
    },
    {
      id: "fin.x-amount",
      level: "warn",
      applies(msg) {
        const v = FinIdentify.view(msg);
        const amt = parse19A(v.item("19A::SETT")), price = parse90B(v.item("90B::DEAL")), qty = parse36BUnit(v);
        return !!(amt && price && qty && amt.ccy === price.ccy);
      },
      check(msg) {
        const v = FinIdentify.view(msg);
        const amt = parse19A(v.item("19A::SETT")), price = parse90B(v.item("90B::DEAL")), qty = parse36BUnit(v);
        if (!amt || !price || !qty || amt.ccy !== price.ccy) return [];
        const calc = price.num * qty.num;
        if (Math.abs(amt.num - calc) <= 1 + EPS) return [];
        return [issue("warn", amt.it.f.valuePos, "fin.x-amount",
          "Giá trị :19A::SETT: ({amt}) lệch với :90B::DEAL: × :36B: ({calc}) hơn 1 {ccy}",
          { amt: fmtNum(amt.num), calc: fmtNum(calc), ccy: amt.ccy })];
      },
    },
    {
      id: "fin.x-currency",
      level: "warn",
      applies(msg) { return currenciesOf(FinIdentify.view(msg)).length >= 2; },
      check(msg) {
        const list = currenciesOf(FinIdentify.view(msg)), out = [];
        if (list.length < 2) return out;
        for (let i = 1; i < list.length; i++) {
          if (list[i].ccy !== list[0].ccy) out.push(issue("warn", list[i].it.f.valuePos, "fin.x-currency",
            "Tiền tệ của :{key}: ({ccy}) khác với :{otherKey}: ({otherCcy}) trong cùng điện",
            { key: list[i].it.key, ccy: list[i].ccy, otherKey: list[0].it.key, otherCcy: list[0].ccy }));
        }
        return out;
      },
    },
    {
      id: "fin.x-party-side",
      level: "warn",
      applies(msg) {
        return !!(msg.b2 && PARTY_SIDE[msg.b2.mt] && FinIdentify.view(msg).items.some(it => it.f.seq === "SETDET" || it.f.seq.startsWith("SETDET/") || /(?:^|\/)SETPRTY$/.test(it.f.seq)));
      },
      check(msg) {
        const mt = msg.b2 && msg.b2.mt, want = PARTY_SIDE[mt];
        if (!want) return [];
        const v = FinIdentify.view(msg), inSetprty = v.items.filter(it => /(?:^|\/)SETPRTY$/.test(it.f.seq));
        if (inSetprty.some(it => /^95[A-Z]::/.test(it.key) && it.key.endsWith("::" + want))) return [];
        const opp = want === "DEAG" ? "REAG" : "DEAG";
        const anchor = inSetprty.find(it => /^95[A-Z]::/.test(it.key) && it.key.endsWith("::" + opp))
          || inSetprty[0] || v.items.find(it => it.f.seq === "SETDET" || it.f.seq.startsWith("SETDET/"));
        return anchor ? [issue("warn", anchor.f.pos, "fin.x-party-side",
          "MT{mt} phải có bên {want} trong sequence SETPRTY", { mt, want })] : [];
      },
    },
    {
      id: "fin.isin-check",
      level: "error",
      applies(msg) { return isinItemsOf(FinIdentify.view(msg)).length > 0; },
      check(msg) {
        return isinItemsOf(FinIdentify.view(msg)).filter(({ code }) => !FinFormatCheck.isinOk(code)).map(({ it, code }) =>
          issue("error", it.f.valuePos, "fin.isin-check", "Mã ISIN {code} trong :35B: sai chữ số kiểm tra (ISO 6166)", { code }));
      },
    },
    {
      id: "fin.lei-check",
      level: "warn",
      applies(msg) { return leiItemsOf(FinIdentify.view(msg)).length > 0; },
      check(msg) {
        return leiItemsOf(FinIdentify.view(msg)).filter(({ code }) => !FinFormatCheck.leiOk(code)).map(({ it, code }) =>
          issue("warn", it.f.valuePos, "fin.lei-check", "Mã LEI {code} trong :{key}: sai mã kiểm tra mod-97 (ISO 17442)", { code, key: it.key }));
      },
    },
    {
      id: "fin.x-closed-day",
      level: "warn",
      applies(msg) {
        return typeof TradingDays !== "undefined" && settDatesOf(FinIdentify.view(msg)).length > 0;
      },
      check(msg) {
        if (typeof TradingDays === "undefined") return [];
        const out = [];
        for (const { it, key, iso } of settDatesOf(FinIdentify.view(msg))) {
          const info = TradingDays.isTradingDay(iso);
          if (!info || info.ok) continue;
          if (info.estimated && info.reason !== "weekend") continue;
          if (info.reason === "weekend") {
            out.push(issue("warn", it.f.valuePos, "fin.x-closed-day",
              "Ngày thanh toán :{key}: ({date}) rơi vào cuối tuần", { key, date: iso }));
          } else if (info.reason === "exchange") {
            out.push(issue("warn", it.f.valuePos, "fin.x-closed-day",
              "Ngày thanh toán :{key}: ({date}) rơi vào ngày nghỉ sàn", { key, date: iso }));
          }
        }
        return out;
      },
    },
  ];

  function check(msg) {
    const out = [];
    for (const r of RULES) if (r.applies(msg)) out.push(...r.check(msg));
    return out;
  }

  return { RULES, check };
})();
