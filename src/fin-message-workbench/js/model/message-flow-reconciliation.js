// Flow reconciliation model (pure, no DOM): groups messages via FinChain and checks universal ACK/NAK/echo rules + catalog `flow` pairs.
// FinFlow.build(messages, opts?) → [{ key, refs, profile, label, steps:[{index, role, ...}], missing:[{id, kind, forIndex, typeId, by}], issues:[{kind, index, ...}], status:"ok"|"missing"|"error" }].
const FinFlow = (() => {
  const followCache = new Map();

  function followMap(profileId) {
    if (followCache.has(profileId)) return followCache.get(profileId);
    const map = new Map();
    for (const t of FinCatalog.types(profileId)) {
      if (!t.flow || !t.flow.after) continue;
      for (const parentId of [].concat(t.flow.after)) {
        if (!map.has(parentId)) map.set(parentId, []);
        map.get(parentId).push(t);
      }
    }
    followCache.set(profileId, map);
    return map;
  }

  const mtLabel = (m, idr) => {
    if (m.kind === "ack") return m.ack && m.ack.status ? m.ack.status : "F21";
    const t = idr && idr.type;
    if (t) return (t.dir === "out" ? "I" : "O") + t.mt + (t.sub ? "." + t.sub : "");
    return (idr && idr.head ? idr.head + (idr.sub ? "." + idr.sub : "") : (m.b2 ? m.b2.io + m.b2.mt : "?"));
  };

  const normBody = m => (m && m.fields ? m.fields.map(f => `${f.tag}:${f.qual}:${f.value.trim()}`).join("|") : "");
  const countErrors = issues => (issues || []).filter(x => x.level === "error").length;
  const countWarns = issues => (issues || []).filter(x => x.level === "warn").length;

  function toUtcMs(y, mo, d, h, mi, s) {
    const dt = Date.UTC(y, mo - 1, d, h, mi, s || 0);
    return Number.isFinite(dt) ? dt : null;
  }

  // Best-effort message timestamp in UTC ms (ACK 177 → 98C::TRAD → Block 2 outputDate+outputTime / MIR date+inputTime).
  function timestampMs(m) {
    if (!m) return null;
    if (m.kind === "ack" && m.ack && m.ack.time) {
      const t = m.ack.time.trim();
      const a = /^(\d{4})(\d{2})(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/.exec(t);
      if (a) return toUtcMs(+a[1], +a[2], +a[3], +a[4], +a[5], +a[6]);
      const b = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(t);
      if (b) return toUtcMs(2000 + +b[1], +b[2], +b[3], +b[4], +b[5], 0);
    }
    const f98c = (m.fields || []).find(f => f.tag === "98C" && /^\d{14}/.test(f.value.trim()));
    if (f98c) {
      const s = f98c.value.trim();
      return toUtcMs(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14));
    }
    const b2 = m.b2;
    if (b2 && /^\d{6}$/.test(b2.outputDate || "") && /^\d{4}$/.test(b2.outputTime || "")) {
      const d = b2.outputDate, tm = b2.outputTime;
      return toUtcMs(2000 + +d.slice(0, 2), +d.slice(2, 4), +d.slice(4, 6), +tm.slice(0, 2), +tm.slice(2, 4), 0);
    }
    if (b2 && b2.mir && /^\d{6}/.test(b2.mir) && /^\d{4}$/.test(b2.inputTime || "")) {
      const d = b2.mir.slice(0, 6), tm = b2.inputTime;
      return toUtcMs(2000 + +d.slice(0, 2), +d.slice(2, 4), +d.slice(4, 6), +tm.slice(0, 2), +tm.slice(2, 4), 0);
    }
    return null;
  }

  function formatDuration(sec) {
    if (sec === null || sec === undefined || sec < 0 || !Number.isFinite(sec)) return "";
    const s = Math.round(sec);
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m${s % 60 ? `${s % 60}s` : ""}`;
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return `${h}h${m ? `${m}m` : ""}`;
  }

  function guessProfile(group, messages, opts) {
    if (opts && opts.profile) return opts.profile;
    for (const i of group) {
      const m = messages[i];
      const src = m.kind === "ack" && m.ack && m.ack.echoIndex >= 0 ? messages[m.ack.echoIndex] : m;
      const p = FinIdentify.profileByBic(src);
      if (p) return p;
    }
    return "bond";
  }

  function roleOf(m, idr, isEcho, fMap) {
    if (m.kind === "ack") return m.ack && m.ack.status === "NAK" ? "nak" : "ack";
    if (isEcho) return "echo";
    const t = idr && idr.type;
    if (!t) return "unknown";
    if (t.flow) {
      if (t.flow.closes && t.flow.optional) return t.mt === "198" || t.mt === "548" || t.sub === "000" ? "reject" : "cancel";
      if (t.flow.closes) return "result";
      if (t.flow.optional) return "update";
      return t.dir === "out" ? "confirm" : "step";
    }
    return fMap.has(t.id) ? "start" : "notice";
  }

  function whenMatches(m, when) {
    if (!when) return true;
    const raw = FinIdentify.view(m).get(when.key);
    if (!raw || !raw.trim()) return true;
    return FinIdentify.codeOf(raw) === when.value;
  }

  function reconcileGroup(group, messages, opts) {
    const profile = guessProfile(group, messages, opts);
    const fMap = followMap(profile);
    const chks = opts && opts.chks;

    const idByIdx = new Map(), errByIdx = new Map(), warnByIdx = new Map();
    for (const i of group) {
      const m = messages[i], c = chks && chks[i];
      const idr = c && c.identity ? c.identity : FinIdentify.identify(m, profile);
      const iss = c && c.issues ? c.issues : m.issues;
      idByIdx.set(i, idr);
      errByIdx.set(i, countErrors(iss));
      warnByIdx.set(i, countWarns(iss));
    }

    // Match ACK/NAK to their echo and to any separately-loaded original outbound message with the same own ref or body.
    const ackBySent = new Map(), isEcho = new Set(), pairedOrigOfEcho = new Map(), nakkedSent = new Set();
    for (const i of group) {
      const m = messages[i];
      if (m.kind !== "ack" || !m.ack || m.ack.echoIndex < 0) continue;
      const eIdx = m.ack.echoIndex, echo = messages[eIdx];
      if (!echo) continue;
      isEcho.add(eIdx);
      ackBySent.set(eIdx, i);
      if (m.ack.status === "NAK") nakkedSent.add(eIdx);
      const eRef = FinChain.primaryOwnRef(echo), eMt = echo.b2 ? echo.b2.mt : "", eBody = eRef ? "" : normBody(echo);
      for (const j of group) {
        if (j === i || j === eIdx || ackBySent.has(j)) continue;
        const cand = messages[j];
        if (cand.kind !== "msg" || !cand.b2 || cand.b2.io !== "I" || cand.ackIndex >= 0) continue;
        const cRef = FinChain.primaryOwnRef(cand);
        const same = (eRef && cRef && eRef === cRef) || (!eRef && eMt && cand.b2.mt === eMt && normBody(cand) === eBody);
        if (same) {
          ackBySent.set(j, i);
          pairedOrigOfEcho.set(eIdx, j);
          if (m.ack.status === "NAK") nakkedSent.add(j);
          break;
        }
      }
    }

    const missing = [], issues = [], seenMissing = new Set();
    const pushMissing = item => {
      const sig = `${item.kind}:${item.id}:${item.kind === "step" ? "" : item.forIndex}`;
      if (seenMissing.has(sig)) return;
      seenMissing.add(sig);
      missing.push(item);
    };

    // Universal rules: (1) outbound I without ACK/NAK, (2) NAK with code + meaning, (3) ACK without echo, (4) validator/parser errors, (5) cross-message value mismatch.
    for (const i of group) {
      const m = messages[i], errCount = errByIdx.get(i) || 0;
      if (errCount > 0) issues.push({ kind: "msg-error", index: i, code: "", reason: "", meaning: null, count: errCount });
      const iss = (chks && chks[i] && chks[i].issues) || [];
      for (const x of iss) {
        if (x.ruleId === "fin.x-flow-value" || x.ruleId === "fin.x-flow-rejected") {
          issues.push({ kind: "value-mismatch", index: i, ruleId: x.ruleId, field: x.field || "", msg: x.msg, params: x.params, count: 1 });
        }
      }
      if (m.kind === "ack" && m.ack) {
        if (m.ack.status === "NAK") {
          issues.push({ kind: "nak", index: i, code: m.ack.code || "", reason: m.ack.reason || "", meaning: m.ack.code ? FinFormats.nak(m.ack.code) : null, count: 1 });
        } else if (m.ack.status === "ACK" && m.ack.echoIndex < 0) {
          pushMissing({ id: "ack-no-echo", kind: "echo", forIndex: i, typeId: null, by: "" });
        }
        continue;
      }
      // Outbound copy returned by VSD with MIR (fin.b2-input-mir) is a VSD copy, not an unacked outbound message.
      if (m.kind === "msg" && m.b2 && m.b2.io === "I" && !m.b2.mir && !isEcho.has(i) && !ackBySent.has(i)) {
        pushMissing({ id: "ack", kind: "ack", forIndex: i, typeId: null, by: "20" });
      }
    }

    // Business flow pairs declared in catalog `flow: { after, by, optional?, closes?, when? }`.
    const presentTypes = new Set(), rejectedTypes = new Set(), rejectedPrevs = new Set();
    for (const i of group) {
      const m = messages[i], idr = idByIdx.get(i);
      if (m.kind === "ack" || !idr || !idr.type || nakkedSent.has(i)) continue;
      presentTypes.add(idr.type.id);
      const v = FinIdentify.view(m), stat = v.get("25D::STAT");
      if (stat && FinIdentify.codeOf(stat) === "REJT") {
        rejectedTypes.add(idr.type.id);
        const prev = (v.get("20C::PREV") || "").trim();
        if (prev) rejectedPrevs.add(prev);
      }
    }

    const checkedParents = new Set();
    for (const i of group) {
      const m = messages[i], idr = idByIdx.get(i);
      if (m.kind === "ack" || !idr || !idr.type || nakkedSent.has(i)) continue;
      if (isEcho.has(i) && pairedOrigOfEcho.has(i)) continue;
      const pid = idr.type.id, children = fMap.get(pid);
      if (!children || !children.length) continue;
      const v = FinIdentify.view(m), seme = (v.get("20C::SEME") || "").trim();
      const parentKey = `${pid}:${v.get("22H::BUSE") || ""}:${seme}`;
      if (checkedParents.has(parentKey)) continue;
      checkedParents.add(parentKey);
      const closed = children.some(c =>
        (c.flow.closes && whenMatches(m, c.flow.when) && presentTypes.has(c.id))
        || (rejectedTypes.has(c.id) && (!seme || !rejectedPrevs.size || rejectedPrevs.has(seme)))
      );
      if (closed) continue;
      for (const c of children) {
        if (c.flow.optional || !whenMatches(m, c.flow.when)) continue;
        if (!presentTypes.has(c.id)) pushMissing({ id: c.id, kind: "step", forIndex: i, typeId: c.id, by: c.flow.by });
      }
    }

    const refs = [...new Set(group.flatMap(i => FinChain.refsOf(messages[i]).map(r => r.ref)))];
    const key = FinChain.groupKey(group, messages);
    const steps = group.map(i => {
      const m = messages[i], idr = idByIdx.get(i), t = idr && idr.type, a = m.kind === "ack" ? m.ack : null;
      return {
        index: i, role: roleOf(m, idr, isEcho.has(i), fMap), typeId: t ? t.id : null,
        io: m.kind === "ack" ? "A" : (m.b2 ? m.b2.io : ""), mt: mtLabel(m, idr), ref: FinChain.primaryOwnRef(m),
        ackStatus: a ? a.status : "", nakCode: a ? a.code : "", nakReason: a ? a.reason : "",
        nakMeaning: a && a.code ? FinFormats.nak(a.code) : null,
        errors: errByIdx.get(i) || 0, warns: warnByIdx.get(i) || 0,
      };
    });

    const lead = steps.find(s => s.typeId && s.role !== "ack" && s.role !== "nak" && s.role !== "echo")
      || steps.find(s => s.typeId) || steps[0];
    const leadType = lead && lead.typeId ? FinCatalog.type(lead.typeId) : null;
    const label = leadType ? leadType.name : lead && lead.role === "nak" ? ["NAK (không có bản sao)", "NAK (no echo)"] : lead && lead.role === "ack" ? ["ACK (không có bản sao)", "ACK (no echo)"] : ["Không rõ loại", "Unknown type"];

    let ackLatencySec = null;
    for (const [sentIdx, ackIdx] of ackBySent) {
      const t0 = timestampMs(messages[sentIdx]), t1 = timestampMs(messages[ackIdx]);
      if (t0 !== null && t1 !== null && t1 >= t0) {
        const diff = (t1 - t0) / 1000;
        if (ackLatencySec === null || diff > ackLatencySec) ackLatencySec = diff;
      }
    }
    const times = group.map(i => timestampMs(messages[i])).filter(t => t !== null);
    const spanSec = times.length >= 2 ? (Math.max(...times) - Math.min(...times)) / 1000 : null;
    const hasError = issues.some(x => x.kind === "msg-error" || x.kind === "nak");
    const hasMismatch = issues.some(x => x.kind === "value-mismatch");
    const status = hasError ? "error" : hasMismatch ? "mismatch" : missing.length ? "missing" : "ok";
    const rejected = steps.some(s => s.role === "reject");
    return { key, refs, profile, label, steps, missing, issues, ackLatencySec, spanSec, rejected, status };
  }

  function build(messages, opts = {}) {
    if (!Array.isArray(messages) || !messages.length) return [];
    const linked = opts.chains && Array.isArray(opts.chains.groups) ? opts.chains : FinChain.link(messages);
    return linked.groups.map(g => reconcileGroup(g, messages, opts));
  }

  function summary(groups) {
    let ok = 0, missing = 0, mismatch = 0, error = 0;
    for (const g of groups) { if (g.status === "ok") ok++; else if (g.status === "missing") missing++; else if (g.status === "mismatch") mismatch++; else error++; }
    return { total: groups.length, ok, missing, mismatch, error };
  }

  return { build, summary, followMap, timestampMs, formatDuration };
})();
