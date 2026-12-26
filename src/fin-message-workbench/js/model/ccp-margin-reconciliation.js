// Pure CCP margin reconciliation (903, 911 hint, 910, 900, 913 + in-memory CSV attachments); no DOM, N2 reported neutrally without error severity.
const FinCcpMargin = (() => {
  const VSD_BICS = new Set(["VSDSVN01", "VSDSVN02", "VSDSVN03", "VSDSVN18", "VSDCCP68"]);
  const pad = (n, w) => String(n).padStart(w, "0");

  const field = (m, tag, qual) => (m && m.fields || []).find(f => f.tag === tag && (qual === undefined || f.qual === qual));
  const val = (m, tag, qual) => { const f = field(m, tag, qual); return f ? f.text.trim() : ""; };

  function normDate(s) {
    const t = String(s || "").trim();
    if (/^\d{8}/.test(t)) return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
    if (/^\d{6}$/.test(t)) return `20${t.slice(0, 2)}-${t.slice(2, 4)}-${t.slice(4, 6)}`;
    return "";
  }

  function parse32A(m) {
    const f = field(m, "32A");
    if (!f) return { date: "", ccy: "", amount: null };
    const sub = f.subfields || [];
    if (sub.length >= 3) {
      return { date: normDate(sub[0]), ccy: sub[1], amount: FinCcpCsv.decParse(sub[2].replace(/,$/, "")) };
    }
    const r = /^(\d{6})([A-Z]{3})([\d,.-]+)$/.exec(f.text.trim());
    return r ? { date: normDate(r[1]), ccy: r[2], amount: FinCcpCsv.decParse(r[3].replace(/,$/, "")) } : { date: "", ccy: "", amount: null };
  }

  const baseAccount = acc => {
    const parts = String(acc || "").trim().toUpperCase().split(".").filter(Boolean);
    if (parts.length >= 2) return `${parts[0]}.${parts[1]}`;
    return parts[0] || "";
  };

  function createMasker(enabled) {
    if (!enabled) {
      return {
        bic: s => s,
        acct: s => s,
        code: s => s,
        ref: s => s,
        file: s => s,
      };
    }
    const bics = new Map(), accts = new Map(), codes = new Map(), refs = new Map(), files = new Map();
    const mapToken = (map, key, make) => {
      const k = String(key || "").trim();
      if (!k) return "";
      if (!map.has(k)) map.set(k, make(map.size + 1));
      return map.get(k);
    };
    const maskBic = b => {
      const up = String(b || "").trim().toUpperCase();
      if (!up || VSD_BICS.has(up.slice(0, 8)) || up.startsWith("VSDDEM")) return up;
      return mapToken(bics, up.slice(0, 8), n => n === 1 ? "VSDDEMXX" : `VSDDEM${pad(n - 1, 2)}`);
    };
    const maskAcct = s => {
      const t = String(s || "").trim();
      if (!t) return "";
      const parts = t.split(".");
      const b = /^[A-Z]{6}[A-Z0-9]{2}/.test(parts[0]) ? maskBic(parts[0]) : mapToken(accts, parts[0], n => `ACC${pad(n, 4)}`);
      if (parts.length === 1) return b;
      const type = parts[1];
      if (parts.length === 2) return `${b}.${type}`;
      const tail = parts.slice(2).join(".");
      return `${b}.${type}.${mapToken(accts, tail, n => `ACC${pad(n, 4)}`)}`;
    };
    return {
      bic: maskBic,
      acct: maskAcct,
      code: s => mapToken(codes, s, n => `MEM${pad(n, 2)}`),
      ref: s => mapToken(refs, s, n => `REF${pad(n, 4)}`),
      file: name => mapToken(files, name, n => `CCP-CSV-${pad(n, 2)}.csv`),
    };
  }

  function extractMsgInfo(msgs) {
    const out = { m903: [], m911: [], m910: [], m900: [], m913: [] };
    for (let i = 0; i < (msgs || []).length; i++) {
      const m = msgs[i];
      if (!m || m.kind === "ack") continue;
      // Skip ACK echoes so each business message appears once in the day table.
      if (m.ackIndex >= 0) continue;
      const idr = FinIdentify.identify(m, "ccp");
      const id = idr && idr.type ? idr.type.id : "";
      if (id === "ccp.mt598.903") {
        const a32 = parse32A(m);
        const date = normDate(val(m, "98A", "PREP")) || a32.date;
        out.m903.push({ msgIndex: i, ref: val(m, "20"), date, account: val(m, "59"), baseAccount: baseAccount(val(m, "59")), amount: a32.amount && a32.amount.ok ? a32.amount : null, ccy: a32.ccy || "VND" });
      } else if (id === "ccp.mt598.911") {
        const spro = val(m, "70E", "SPRO").split(/\r?\n/).map(s => s.trim());
        const amt = FinCcpCsv.decParse(spro[3] || "");
        out.m911.push({
          msgIndex: i, ref: val(m, "20"),
          date: normDate(spro[1]) || normDate(val(m, "98A", "PREP")),
          account: spro[2] || "", baseAccount: baseAccount(spro[2] || ""),
          amount: amt.ok ? amt : null, ccy: "VND", flag: spro[4] || "",
        });
      } else if (id === "ccp.mt910.margdepo") {
        const a32 = parse32A(m);
        out.m910.push({ msgIndex: i, ref: val(m, "20"), date: a32.date, account: val(m, "25"), baseAccount: baseAccount(val(m, "25")), amount: a32.amount && a32.amount.ok ? a32.amount : null, ccy: a32.ccy || "VND" });
      } else if (id === "ccp.mt900.margwith") {
        const a32 = parse32A(m);
        out.m900.push({ msgIndex: i, ref: val(m, "20"), date: a32.date, account: val(m, "25"), baseAccount: baseAccount(val(m, "25")), amount: a32.amount && a32.amount.ok ? a32.amount : null, ccy: a32.ccy || "VND" });
      } else if (id === "ccp.mt598.913") {
        const a32 = parse32A(m);
        const date = normDate(val(m, "98A", "PREP")) || a32.date;
        out.m913.push({ msgIndex: i, ref: val(m, "20"), date, account: val(m, "59"), baseAccount: baseAccount(val(m, "59")), amount: a32.amount && a32.amount.ok ? a32.amount : null, ccy: a32.ccy || "VND" });
      }
    }
    return out;
  }

  function sumCol(rows, col) {
    let total = null, complete = rows.length > 0;
    for (const r of rows) {
      const d = r.nums && r.nums[col];
      if (!d || !d.ok) { complete = false; continue; }
      total = total ? FinCcpCsv.decAdd(total, d) : d;
    }
    return complete ? total : null;
  }

  // N2: neutrally report whether :32A: matches CSV sum, a single row, both, or neither — never assign an error/warn level.
  function compare32A(msgAmt, parsed, col, acctCol) {
    const sum = sumCol(parsed.rows, col);
    if (!msgAmt || !msgAmt.ok) return { matchMode: "none", sum: sum ? FinCcpCsv.decToString(sum) : "", amt32a: "", matchedAccounts: [], matchedLines: [] };
    const sumMatch = !!(sum && FinCcpCsv.decEq(msgAmt, sum));
    const rowHits = parsed.rows.filter(r => r.nums && r.nums[col] && FinCcpCsv.decEq(msgAmt, r.nums[col]));
    const matchedAccounts = rowHits.map(r => r.values[acctCol] || "");
    const matchedLines = rowHits.map(r => r.line);
    const matchMode = sumMatch && rowHits.length ? "both" : sumMatch ? "sum" : rowHits.length ? "row" : "none";
    return {
      matchMode,
      sum: sum ? FinCcpCsv.decToString(sum) : "",
      amt32a: FinCcpCsv.decToString(msgAmt),
      matchedAccounts,
      matchedLines,
    };
  }

  function build(msgs, attachments, opts = {}) {
    const mask = createMasker(!!opts.masked);
    const info = extractMsgInfo(msgs);
    const m903ByRef = new Map(info.m903.filter(x => x.ref).map(x => [x.ref, x]));
    const m913ByRef = new Map(info.m913.filter(x => x.ref).map(x => [x.ref, x]));

    const files = [];
    const csvBy903 = new Map();
    const csvBy913 = new Map();

    const parsedAtts = [];
    for (const att of attachments || []) {
      const parsed = att.parsed || FinCcpCsv.parse(att.name, att.text);
      if (parsed && parsed.kind) parsedAtts.push({ att, parsed });
    }

    for (const { att, parsed } of parsedAtts) {
      const is913 = parsed.kind === "913";
      const target = is913 ? m913ByRef.get(parsed.ref) : m903ByRef.get(parsed.ref);
      const col = is913 ? "SO_DU_CUOI_NGAY" : "TONG_NVKQ";
      const acctCol = is913 ? "LOAI_TK" : "SO_TK";
      const cmp = target ? compare32A(target.amount, parsed, col, acctCol) : { matchMode: "unlinked", sum: sumCol(parsed.rows, col) ? FinCcpCsv.decToString(sumCol(parsed.rows, col)) : "", amt32a: "", matchedAccounts: [], matchedLines: [] };
      const sumIssues = parsed.issues.filter(x => x.ruleId === "ccp.csv-903-sum" || x.ruleId === "ccp.csv-913-balance").length;
      const maskedRows = parsed.rows.map(r => {
        const values = { ...r.values };
        if (opts.masked) {
          if ("MA_TVBT" in values) values.MA_TVBT = mask.code(values.MA_TVBT);
          if ("MA_NHLKTT" in values && values.MA_NHLKTT) values.MA_NHLKTT = mask.code(values.MA_NHLKTT);
          if ("SO_TK" in values) values.SO_TK = mask.acct(values.SO_TK);
        }
        return { line: r.line, values, issues: r.issues };
      });
      const rec = {
        name: mask.file(att.name),
        rawName: opts.masked ? "" : att.name,
        kind: parsed.kind,
        ref: mask.ref(parsed.ref),
        msgIndex: target ? target.msgIndex : -1,
        headers: parsed.headers,
        rows: maskedRows,
        rowCount: parsed.rows.length,
        issues: parsed.issues,
        issueCount: parsed.issues.length,
        isUnverified: is913,
        checks: {
          ...cmp,
          matchedAccounts: cmp.matchedAccounts.map(a => (is913 ? a : mask.acct(a))),
          rowIssueCount: parsed.issues.length,
          sumIssueCount: sumIssues,
          isUnverified: is913,
        },
      };
      files.push(rec);
      if (target) {
        const bucket = is913 ? csvBy913 : csvBy903;
        if (!bucket.has(target.msgIndex)) bucket.set(target.msgIndex, []);
        bucket.get(target.msgIndex).push(rec);
      }
    }

    // Hint-only links: 903 ↔ 911 (date + baseAccount + amount; no SWIFT tag links them).
    const links = [];
    const hint911ByIdx = new Map();
    for (const m911 of info.m911) {
      let best = null;
      for (const m903 of info.m903) {
        const sameDate = !!(m911.date && m903.date && m911.date === m903.date);
        const sameAcct = !!(m911.baseAccount && m903.baseAccount && m911.baseAccount === m903.baseAccount);
        const sameAmt = !!(m911.amount && m903.amount && FinCcpCsv.decEq(m911.amount, m903.amount));
        if (sameDate && sameAcct && sameAmt) { best = { from903: m903.msgIndex, to911: m911.msgIndex, basis: "exact", hint: true }; break; }
        if (sameDate && sameAcct && m911.amount && csvBy903.has(m903.msgIndex)) {
          const hitCsv = parsedAtts.some(({ parsed }) =>
            parsed.kind === "903" && parsed.ref === m903.ref &&
            parsed.rows.some(r => baseAccount(r.values.SO_TK) === m911.baseAccount && r.nums.TONG_NVKQ && FinCcpCsv.decEq(r.nums.TONG_NVKQ, m911.amount))
          );
          if (hitCsv && !best) best = { from903: m903.msgIndex, to911: m911.msgIndex, basis: "csv-row", hint: true };
        }
      }
      if (best) { links.push(best); hint911ByIdx.set(m911.msgIndex, best); }
    }

    // Group into the "Ký quỹ theo ngày" table keyed by (date, baseAccount).
    const dayMap = new Map();
    const ensure = (date, rawAcct) => {
      const k = `${date}|${rawAcct}`;
      if (!dayMap.has(k)) {
        dayMap.set(k, {
          date,
          rawAccount: rawAcct,
          account: mask.acct(rawAcct),
          obligation: [],
          confirmed: [],
          deposited: [],
          withdrawn: [],
          closing: [],
        });
      }
      return dayMap.get(k);
    };

    const itemOf = (x, extra = {}) => ({
      msgIndex: x.msgIndex,
      ref: mask.ref(x.ref),
      amount: x.amount ? FinCcpCsv.decToString(x.amount) : "",
      ccy: x.ccy || "VND",
      ...extra,
    });

    for (const x of info.m903) {
      const att = csvBy903.get(x.msgIndex) || [];
      ensure(x.date, x.baseAccount).obligation.push(itemOf(x, {
        hasCsv: att.length > 0,
        matchMode: att[0] ? att[0].checks.matchMode : "",
        issueCount: att.reduce((a, f) => a + f.issueCount, 0),
      }));
    }
    for (const x of info.m911) {
      const lnk = hint911ByIdx.get(x.msgIndex);
      ensure(x.date, x.baseAccount).confirmed.push(itemOf(x, {
        flag: x.flag,
        hint: !!lnk,
        suggestedFrom903: lnk ? lnk.from903 : -1,
        basis: lnk ? lnk.basis : "",
      }));
    }
    for (const x of info.m910) ensure(x.date, x.baseAccount).deposited.push(itemOf(x));
    for (const x of info.m900) ensure(x.date, x.baseAccount).withdrawn.push(itemOf(x));

    for (const x of info.m913) {
      const att = csvBy913.get(x.msgIndex) || [];
      const item = itemOf(x, {
        hasCsv: att.length > 0,
        unverified: true,
        matchMode: att[0] ? att[0].checks.matchMode : "",
        scope: mask.acct(x.baseAccount),
      });
      // Attach member-level 913 onto matching day account rows when no typed row exists yet; otherwise create its own row.
      const sameDayRows = [...dayMap.values()].filter(d => d.date === x.date && (!x.baseAccount || d.rawAccount === x.baseAccount || d.rawAccount.startsWith(x.baseAccount + ".")));
      if (sameDayRows.length) sameDayRows.forEach(d => d.closing.push({ ...item, memberScope: !x.baseAccount.includes(".") }));
      else ensure(x.date, x.baseAccount).closing.push(item);
    }

    const days = [...dayMap.values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.account.localeCompare(b.account))
      .map(({ rawAccount, ...rest }) => rest);

    const linked903 = files.filter(f => f.kind === "903" && f.msgIndex >= 0).length;
    const linked913 = files.filter(f => f.kind === "913" && f.msgIndex >= 0).length;

    return {
      days,
      files,
      links,
      stats: {
        totalFiles: files.length,
        linked903,
        linked913,
        unlinkedFiles: files.filter(f => f.msgIndex < 0).length,
        hintLinks: links.length,
        issueCount: files.reduce((a, f) => a + f.issueCount, 0),
        m903Count: info.m903.length,
        m913Count: info.m913.length,
      },
    };
  }

  return { build, baseAccount };
})();
