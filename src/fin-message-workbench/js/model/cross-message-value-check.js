// Cross-message value reconciliation (pure, no DOM): compares child flow messages with their parent via catalog `flow.check` + `reply.map`.
// FinValueCheck.apply(msgs, chks) → chks (pushes `fin.x-flow-value` / `fin.x-flow-rejected` warn issues directly onto child messages).
const FinValueCheck = (() => {
  const IS_REF_KEY = /^(?:.*\/)?(?:20|21|20C::(?:RELA|PREV|TRRF|CORP|PCTI))$/;
  const SKIP_TAGS = new Set(["16R", "16S"]);

  function readFieldsWithPos(msg) {
    if (!msg || !msg.fields) return [];
    const lines = (msg.raw || "").split("\n"), out = [];
    for (const f of msg.fields) {
      if (SKIP_TAGS.has(f.tag)) continue;
      const k = f.pos.line - msg.pos.line;
      const from = k === 0 ? f.pos.col - msg.pos.col : f.pos.col - 1;
      const first = (lines[k] || "").slice(from).replace(/\r$/, "");
      const p = FinCatalog.parseLine(first);
      const key = p ? p.key : f.tag + (f.qual ? "::" + f.qual : "");
      const rest = f.lines.slice(1).map(l => l.raw);
      const value = (p ? [p.value].concat(rest).join("\n") : f.value).replace(/[ \t]+$/gm, "");
      out.push({ key, path: f.seq || "", value, line: f.pos.line, col: f.pos.col });
    }
    return out;
  }

  function validYmd(s) {
    if (!/^\d{8}$/.test(s)) return false;
    const y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function parseQty(raw) {
    const first = String(raw || "").split(/\r?\n/)[0].trim();
    const m = /^([A-Z]{4})\/([\d,]+(?:\.\d+)?)$/.exec(first);
    if (!m) return null;
    const n = Number(m[2].replace(",", "."));
    return Number.isFinite(n) ? { type: m[1], num: n, disp: first } : null;
  }

  function parseSec(raw) {
    const first = String(raw || "").split(/\r?\n/)[0].trim();
    if (!first) return null;
    const isin12 = /^ISIN\s+([A-Z0-9]{12})$/.exec(first);
    if (isin12) return { kind: "isin", val: isin12[1], disp: first };
    const isinShort = /^ISIN\s+(\S+)$/.exec(first);
    if (isinShort) return { kind: "local", val: isinShort[1], disp: first };
    const slash = first.lastIndexOf("/");
    const val = slash >= 0 ? first.slice(slash + 1).trim() : first;
    return val ? { kind: "local", val, disp: first } : null;
  }

  function parse32A(raw) {
    const first = String(raw || "").split(/\r?\n/)[0].trim();
    const m = /^\d{6}([A-Z]{3})([\d,]+)$/.exec(first);
    if (!m) return null;
    const amt = Number(m[2].replace(",", "."));
    return Number.isFinite(amt) ? { ccy: m[1], amt, disp: `${m[1]}${m[2]}` } : null;
  }

  const tagOf = spec => {
    const k = spec.split("/").pop();
    return k.split("::")[0];
  };

  // Returns { comparable: boolean, equal: boolean, dstDisp, srcDisp }.
  function compareField(spec, dstRaw, srcRaw) {
    const tag = tagOf(spec);
    if (tag === "98A" || tag === "98C") {
      const a = String(dstRaw || "").trim().slice(0, 8), b = String(srcRaw || "").trim().slice(0, 8);
      if (!validYmd(a) || !validYmd(b)) return { comparable: false, equal: true };
      return { comparable: true, equal: a === b, dstDisp: a, srcDisp: b };
    }
    if (tag === "36B") {
      const a = parseQty(dstRaw), b = parseQty(srcRaw);
      if (!a || !b || a.type !== b.type) return { comparable: false, equal: true };
      return { comparable: true, equal: Math.abs(a.num - b.num) < 1e-9, dstDisp: a.disp, srcDisp: b.disp };
    }
    if (tag === "35B") {
      const a = parseSec(dstRaw), b = parseSec(srcRaw);
      if (!a || !b || a.kind !== b.kind) return { comparable: false, equal: true };
      return { comparable: true, equal: a.val === b.val, dstDisp: a.disp, srcDisp: b.disp };
    }
    if (tag === "32A") {
      const a = parse32A(dstRaw), b = parse32A(srcRaw);
      if (!a || !b) return { comparable: false, equal: true };
      return { comparable: true, equal: a.ccy === b.ccy && Math.abs(a.amt - b.amt) < 1e-6, dstDisp: a.disp, srcDisp: b.disp };
    }
    const a = String(dstRaw || "").trim(), b = String(srcRaw || "").trim();
    if (!a || !b) return { comparable: false, equal: true };
    return { comparable: true, equal: a === b, dstDisp: a, srcDisp: b };
  }

  const ownRefOf = items => {
    const f = items.find(it => it.key === "20C::SEME" || it.key === "20");
    return f ? f.value.trim() : "";
  };

  function findNakked(msgs, itemsOf) {
    const nakked = new Set(), nakkedRefs = new Set();
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (m && m.kind === "ack" && m.ack && m.ack.status === "NAK" && m.ack.echoIndex >= 0) {
        nakked.add(m.ack.echoIndex);
        const ref = ownRefOf(itemsOf(m.ack.echoIndex));
        if (ref) nakkedRefs.add(ref);
      }
    }
    if (nakkedRefs.size) {
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        if (!m || m.kind !== "msg" || !m.b2 || m.b2.io !== "I" || nakked.has(i)) continue;
        const ref = ownRefOf(itemsOf(i));
        if (ref && nakkedRefs.has(ref)) nakked.add(i);
      }
    }
    return nakked;
  }

  function buildRules(profileId) {
    const rules = [];
    for (const t of FinCatalog.types(profileId)) {
      if (!t.flow || !t.flow.check || !t.flow.after) continue;
      for (const parentId of [].concat(t.flow.after)) {
        const pt = FinCatalog.type(parentId);
        const rep = pt && Array.isArray(pt.reply) ? pt.reply.find(r => r.to === t.id) : null;
        if (!rep || !rep.map) continue;
        const refPairs = [], valPairs = [];
        for (const [dstSpec, srcSpec] of Object.entries(rep.map)) {
          if (IS_REF_KEY.test(dstSpec)) refPairs.push([dstSpec, srcSpec]);
          else valPairs.push([dstSpec, srcSpec]);
        }
        if (!refPairs.length || !valPairs.length) continue;
        // Include sibling *.corr message types (e.g. carbon.mt518.corr for carbon.mt518.newm).
        const corrId = parentId.replace(/\.newm$/, ".corr");
        const parentIds = corrId !== parentId && FinCatalog.type(corrId) ? [parentId, corrId] : [parentId];
        rules.push({ childId: t.id, parentIds, refPairs, valPairs, when: t.flow.when || null });
      }
    }
    return rules;
  }

  const ruleCache = new Map();
  const getRules = p => { if (!ruleCache.has(p)) ruleCache.set(p, buildRules(p)); return ruleCache.get(p); };

  function pushUnique(chk, issue) {
    if (!chk.issues.some(x => x.ruleId === issue.ruleId && x.field === issue.field && x.line === issue.line)) {
      chk.issues.push(issue);
    }
  }

  function apply(msgs, chks) {
    if (!Array.isArray(msgs) || !msgs.length || !Array.isArray(chks)) return chks;
    const itemsCache = new Map();
    const itemsOf = i => {
      if (!itemsCache.has(i)) itemsCache.set(i, readFieldsWithPos(msgs[i]));
      return itemsCache.get(i);
    };
    const nakked = findNakked(msgs, itemsOf);

    // Index outbound REJT confirmations (e.g. 598.222 / 598.305 with 25D::STAT//REJT) by RELA / TRRF.
    const rejtByRef = new Map();
    // Index candidate parent messages by `${profile}\0${parentTypeId}\0${srcRefSpec}\0${refVal}`.
    const parentsByKey = new Map();
    const neededParentSpecs = new Map(); // parentTypeId -> Set(srcRefSpec)
    const rulesByProfile = new Map();

    for (let i = 0; i < msgs.length; i++) {
      const id = chks[i] && chks[i].identity;
      const p = id && id.profile;
      if (p && !rulesByProfile.has(p)) {
        const rs = getRules(p);
        rulesByProfile.set(p, rs);
        for (const r of rs) {
          for (const pid of r.parentIds) {
            if (!neededParentSpecs.has(pid)) neededParentSpecs.set(pid, new Set());
            for (const [, srcRef] of r.refPairs) neededParentSpecs.get(pid).add(srcRef);
          }
        }
      }
    }

    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i], chk = chks[i];
      if (!m || m.kind === "ack" || m.ackIndex >= 0 || nakked.has(i)) continue;
      const idr = chk && chk.identity, t = idr && idr.type;
      if (!t) continue;
      const p = idr.profile;

      const specs = neededParentSpecs.get(t.id);
      if (specs) {
        const items = itemsOf(i);
        for (const srcRef of specs) {
          const hit = items.find(it => FinReply.matchSpec(it, srcRef));
          const val = hit ? hit.value.trim() : "";
          if (!val) continue;
          const k = `${p}\0${t.id}\0${srcRef}\0${val}`;
          if (!parentsByKey.has(k)) parentsByKey.set(k, []);
          parentsByKey.get(k).push(i);
        }
      }

      if (t.dir === "out") {
        const items = itemsOf(i);
        const stat = items.find(it => it.key === "25D::STAT");
        if (stat && FinIdentify.codeOf(stat.value) === "REJT") {
          for (const it of items) {
            if ((it.key === "20C::RELA" || it.key === "20C::TRRF") && it.value.trim()) {
              const rk = `${p}\0${it.value.trim()}`;
              if (!rejtByRef.has(rk)) rejtByRef.set(rk, i);
            }
          }
        }
      }
    }

    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i], chk = chks[i];
      if (!m || m.kind === "ack" || m.ackIndex >= 0 || nakked.has(i)) continue;
      const idr = chk && chk.identity, t = idr && idr.type;
      if (!t) continue;
      const p = idr.profile;
      const rules = (rulesByProfile.get(p) || []).filter(r => r.childId === t.id);
      if (!rules.length) continue;

      const childItems = itemsOf(i);

      // Check rejected confirmation followed by settlement posting (544/546).
      if (t.mt === "544" || t.mt === "546") {
        const rela = childItems.find(it => it.key === "20C::RELA");
        const rv = rela ? rela.value.trim() : "";
        const rk = `${p}\0${rv}`;
        if (rv && rejtByRef.has(rk)) {
          const ri = rejtByRef.get(rk);
          pushUnique(chk, {
            level: "warn",
            line: rela ? rela.line : m.pos.line,
            col: rela ? rela.col : m.pos.col,
            ruleId: "fin.x-flow-rejected",
            field: "REJT",
            msg: "Đã gửi xác nhận từ chối (REJT) ở điện #{n} nhưng vẫn có điện thanh toán",
            params: { n: ri + 1 },
          });
        }
      }

      for (const r of rules) {
        const candSet = new Set();
        for (const [dstRef, srcRef] of r.refPairs) {
          const cHit = childItems.find(it => FinReply.matchSpec(it, dstRef));
          const val = cHit ? cHit.value.trim() : "";
          if (!val) continue;
          for (const pid of r.parentIds) {
            const list = parentsByKey.get(`${p}\0${pid}\0${srcRef}\0${val}`);
            if (list) for (const pi of list) if (pi !== i) candSet.add(pi);
          }
        }
        const cands = [...candSet].filter(pi => FinReply.whenMatches(itemsOf(pi), r.when));
        if (!cands.length) continue;

        // Rank parents: fewest mismatches first; ties favor nearest preceding message (highest idx < i).
        let best = null;
        for (const pi of cands) {
          const pItems = itemsOf(pi), diffs = [];
          for (const [dstSpec, srcSpec] of r.valPairs) {
            const cIt = childItems.find(it => FinReply.matchSpec(it, dstSpec));
            const pIt = pItems.find(it => FinReply.matchSpec(it, srcSpec));
            if (!cIt || !pIt) continue;
            const cmp = compareField(dstSpec, cIt.value, pIt.value);
            if (cmp.comparable && !cmp.equal) {
              diffs.push({ dstSpec, srcSpec, cIt, cmp });
            }
          }
          const precedes = pi < i ? 1 : 0;
          const rankDist = pi < i ? pi : -pi;
          if (!best
            || diffs.length < best.diffs.length
            || (diffs.length === best.diffs.length && precedes > best.precedes)
            || (diffs.length === best.diffs.length && precedes === best.precedes && rankDist > best.rankDist)) {
            best = { pi, diffs, precedes, rankDist };
          }
        }

        if (best && best.diffs.length) {
          for (const d of best.diffs) {
            const key = d.dstSpec.split("/").pop();
            const srcKey = d.srcSpec.split("/").pop();
            pushUnique(chk, {
              level: "warn",
              line: d.cIt.line,
              col: d.cIt.col,
              ruleId: "fin.x-flow-value",
              field: key,
              msg: "Giá trị :{key}: ({value}) khác :{srcKey}: ({srcValue}) của điện #{n}",
              params: { key, value: d.cmp.dstDisp, srcKey, srcValue: d.cmp.srcDisp, n: best.pi + 1 },
            });
          }
        }
      }
    }
    return chks;
  }

  return { apply, compareField, parseQty, parseSec, parse32A, validYmd };
})();
