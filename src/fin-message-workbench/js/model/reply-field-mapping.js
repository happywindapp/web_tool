// Pure reply & NAK-resend mapping (no DOM): catalog `reply` rules + FinCatalog.parseLine source extraction + member BIC guard + NAK 405 field hints.
const FinReply = (() => {
  const DEMO_BIC = "VSDDEMXX";
  const bicOk = b => /^[A-Z]{6}[A-Z0-9]{2}$/.test(b || "");
  const bumpRef = ref => {
    if (typeof FinCompose !== "undefined" && FinCompose.nextRef) return FinCompose.nextRef(ref);
    const m = /^(.*?)(\d+)$/.exec(ref || "");
    if (!m) return (ref || "") + "1";
    const n = String(BigInt(m[2]) + 1n);
    return m[1] + (n.length > m[2].length ? n : n.padStart(m[2].length, "0"));
  };

  // Extract block-4 fields from a parsed message via FinCatalog.parseLine so single-colon dialects match catalog keys.
  function readFields(msg) {
    if (!msg || !msg.fields) return [];
    const lines = (msg.raw || "").split("\n"), out = [];
    for (const f of msg.fields) {
      if (f.tag === "16R" || f.tag === "16S") continue;
      const k = f.pos.line - msg.pos.line;
      const from = k === 0 ? f.pos.col - msg.pos.col : f.pos.col - 1;
      const first = (lines[k] || "").slice(from).replace(/\r$/, "");
      const p = FinCatalog.parseLine(first);
      const key = p ? p.key : f.tag + (f.qual ? "::" + f.qual : "");
      const rest = f.lines.slice(1).map(l => l.raw);
      const value = (p ? [p.value].concat(rest).join("\n") : f.value).replace(/[ \t]+$/gm, "");
      out.push({ key, path: f.seq || "", value });
    }
    return out;
  }

  const matchSpec = (item, spec) => {
    if (!spec.includes("/")) return item.key === spec;
    const k = spec.lastIndexOf("/"), seq = spec.slice(0, k), key = spec.slice(k + 1);
    return item.key === key && (item.path === seq || item.path.endsWith("/" + seq));
  };

  const whenMatches = (items, when) => {
    if (!when) return true;
    const hit = items.find(it => matchSpec(it, when.key));
    if (!hit || !hit.value.trim()) return true;
    return FinIdentify.codeOf(hit.value) === when.value;
  };

  function sourceMemberBic(msg, profile) {
    const vsd = new Set((profile && profile.vsdBics) || []);
    const cands = [msg.b1 && msg.b1.bic8, msg.b2 && msg.b2.sender && msg.b2.sender.slice(0, 8), msg.b2 && msg.b2.receiver && msg.b2.receiver.slice(0, 8)];
    return cands.find(b => bicOk(b) && b !== DEMO_BIC && !vsd.has(b)) || "";
  }

  // Keep user's ⚙ member BIC normalized to DEMO_BIC (never persisted raw); never copy a foreign member BIC from the source message.
  function sanitizeValue(dstField, rawVal, srcBic, memberBic, profile) {
    const own = bicOk((memberBic || "").slice(0, 8)) ? memberBic.slice(0, 8) : "";
    const vsd = new Set((profile && profile.vsdBics) || []);
    const isForeign = b => bicOk(b) && b !== DEMO_BIC && !vsd.has(b) && b !== own;
    let val = own && own !== DEMO_BIC ? rawVal.replaceAll(own, DEMO_BIC) : rawVal;
    const def = dstField.value || "";

    if (def === DEMO_BIC) {
      const b8 = val.trim().slice(0, 8);
      if (isForeign(b8)) return { skip: true, value: def };
    } else if (/^VSDDEMXX\./.test(def)) {
      const m = /^([A-Z]{6}[A-Z0-9]{2})(\..*)$/.exec(val.trim());
      if (m && isForeign(m[1])) val = DEMO_BIC + m[2];
    } else if (def.includes(DEMO_BIC)) {
      val = val.replace(/^([A-Z]{6}[A-Z0-9]{2})(\.(?:PM|CM|CS|PS|FS|R))$/gm, (all, b, suf) => (isForeign(b) ? DEMO_BIC + suf : all));
      val = val.replace(/(\/\/|\[)([A-Z]{6}[A-Z0-9]{2})(?=[\]\s/]|$)/g, (all, pre, b) => (isForeign(b) ? pre + DEMO_BIC : all));
    }
    if (srcBic && isForeign(srcBic) && val.includes(srcBic)) val = val.replaceAll(srcBic, DEMO_BIC);
    return { skip: false, value: val };
  }

  function options(msg, profileId, type) {
    if (!msg || msg.kind === "ack") return [];
    const t = type || FinIdentify.identify(msg, profileId).type;
    if (!t || !Array.isArray(t.reply) || !t.reply.length) return [];
    const items = readFields(msg), out = [];
    for (const r of t.reply) {
      if (!whenMatches(items, r.when)) continue;
      const target = FinCatalog.type(r.to);
      if (target) out.push({ to: r.to, target, map: r.map, ref: r.ref, when: r.when || null });
    }
    return out;
  }

  function allocateRef(dstFields, usedRefs) {
    const idx = dstFields.findIndex(f => f.key === "20" || f.key === "20C::SEME");
    if (idx < 0) return null;
    let cur = dstFields[idx].value.trim();
    for (let n = 0; n < 500 && usedRefs.has(cur); n++) cur = bumpRef(cur);
    return cur !== dstFields[idx].value ? { index: idx, value: cur } : null;
  }

  function buildReply(msg, targetId, opts = {}) {
    const profileId = opts.profileId || (FinCatalog.type(targetId) && FinCatalog.type(targetId).profile) || "bond";
    const srcType = opts.type || FinIdentify.identify(msg, profileId).type;
    if (!srcType) return null;
    const opt = options(msg, profileId, srcType).find(o => o.to === targetId)
      || (srcType.reply || []).map(r => ({ ...r, target: FinCatalog.type(r.to) })).find(r => r.to === targetId && r.target);
    if (!opt) return null;

    const target = opt.target, profile = FinCatalog.profile(target.profile);
    const srcItems = readFields(msg), dstFields = FinCatalog.fields(target);
    const srcBic = sourceMemberBic(msg, profile);
    const values = {}, mapped = [], skippedBic = [], usedRefs = new Set(opts.usedRefs || []);

    for (const it of srcItems) if ((it.key === "20" || it.key === "20C::SEME") && it.value.trim()) usedRefs.add(it.value.trim());

    for (const [dstSpec, srcSpec] of Object.entries(opt.map)) {
      const src = srcItems.find(it => matchSpec(it, srcSpec));
      const dstIdx = dstFields.findIndex(f => matchSpec(f, dstSpec));
      if (!src || !src.value.trim() || dstIdx < 0) continue;
      const dstField = dstFields[dstIdx];
      const res = sanitizeValue(dstField, src.value, srcBic, opts.memberBic || "", profile);
      if (res.skip) { skippedBic.push(dstIdx); continue; }
      if (res.value !== dstField.value) values[dstIdx] = res.value;
      mapped.push(dstIdx);
      if (dstField.key === "20C::PREV" || dstField.key === "20C::RELA" || dstField.key === "21") usedRefs.add(res.value.trim());
    }

    const fresh = allocateRef(dstFields, usedRefs);
    if (fresh) values[fresh.index] = fresh.value;

    return {
      type: target.id,
      state: { values, off: [], head: {}, nak: false },
      mapped,
      skippedBic,
      ref: opt.ref,
    };
  }

  // Highlight a field ONLY when NAK 405 unambiguously identifies it: T98 / REQUESTID ⇒ :20: (fallback 20C::SEME), [ADTXL<n>] ⇒ 70E::ADTX.
  function nakFields(nakMsg, targetType) {
    if (!nakMsg || nakMsg.kind !== "ack" || !nakMsg.ack || nakMsg.ack.status !== "NAK" || !targetType) return [];
    const sub405 = (nakMsg.system || []).find(s => s.tag === "405");
    const raw405 = (sub405 ? sub405.value : "") || nakMsg.ack.reason || "";
    const code = (nakMsg.ack.code || "").toUpperCase();
    const dstFields = FinCatalog.fields(targetType), hits = [];

    if (code === "T98" || /\b(?:T98|REQUESTID)\b/i.test(raw405)) {
      const idx = dstFields.findIndex(f => f.key === "20");
      const refIdx = idx >= 0 ? idx : dstFields.findIndex(f => f.key === "20C::SEME");
      if (refIdx >= 0) hits.push({ index: refIdx, key: dstFields[refIdx].key, code: code || "T98", reason: nakMsg.ack.reason || "", lineNo: 0 });
    }
    const adtx = /\[ADTXL(\d+)\]/i.exec(raw405);
    if (adtx) {
      const adtxIdx = dstFields.findIndex(f => f.key === "70E::ADTX");
      if (adtxIdx >= 0) hits.push({ index: adtxIdx, key: dstFields[adtxIdx].key, code: code || "NAK", reason: nakMsg.ack.reason || "", lineNo: +adtx[1] || 0 });
    }
    return hits;
  }

  function canResendNak(nakMsg, echoMsg, profileId) {
    if (!nakMsg || nakMsg.kind !== "ack" || !nakMsg.ack || nakMsg.ack.status !== "NAK" || !echoMsg || echoMsg.kind === "ack") return false;
    const t = FinIdentify.identify(echoMsg, profileId).type;
    return !!(t && !t.ack);
  }

  // Extracts any catalog-known non-ACK message into a Compose state (protecting member BIC and tracking dropped/defaulted fields).
  function buildEdit(msg, opts = {}) {
    if (!msg || msg.kind === "ack") return null;
    const profileId = opts.profileId || FinIdentify.profileByBic(msg) || "bond";
    const t = opts.type || FinIdentify.identify(msg, profileId).type;
    if (!t || t.ack) return null;

    const profile = FinCatalog.profile(t.profile);
    const srcItems = readFields(msg), dstFields = FinCatalog.fields(t);
    const srcBic = sourceMemberBic(msg, profile);
    const used = new Set(), values = {}, off = [], mapped = [], skippedBic = [];
    const countDst = key => dstFields.filter(f => f.key === key).length;

    dstFields.forEach((df, i) => {
      let sIdx = srcItems.findIndex((it, k) => !used.has(k) && it.key === df.key && it.path === df.path);
      if (sIdx < 0 && countDst(df.key) === 1) sIdx = srcItems.findIndex((it, k) => !used.has(k) && it.key === df.key);
      if (sIdx < 0) {
        if (df.mo === "O") off.push(i);
        return;
      }
      used.add(sIdx);
      const res = sanitizeValue(df, srcItems[sIdx].value, srcBic, opts.memberBic || "", profile);
      if (res.skip) { skippedBic.push(i); return; }
      if (res.value !== df.value) values[i] = res.value;
      mapped.push(i);
    });

    const dropped = srcItems.filter((it, k) => !used.has(k)).map(it => it.key);
    const defaulted = dstFields.map((df, i) => i).filter(i => dstFields[i].mo !== "O" && !mapped.includes(i) && !skippedBic.includes(i));
    return {
      type: t.id,
      state: { values, off, head: {}, nak: false },
      mapped,
      skippedBic,
      dropped,
      defaulted,
    };
  }

  function buildNakResend(nakMsg, echoMsg, opts = {}) {
    if (!nakMsg || nakMsg.kind !== "ack" || !nakMsg.ack || nakMsg.ack.status !== "NAK" || !echoMsg || echoMsg.kind === "ack") return null;
    const built = buildEdit(echoMsg, opts);
    if (!built) return null;
    const t = FinCatalog.type(built.type);
    return {
      ...built,
      nakHits: nakFields(nakMsg, t),
      nakCode: nakMsg.ack.code || "",
      nakReason: nakMsg.ack.reason || "",
    };
  }

  return { readFields, matchSpec, whenMatches, options, buildReply, nakFields, canResendNak, buildEdit, buildNakResend };
})();
