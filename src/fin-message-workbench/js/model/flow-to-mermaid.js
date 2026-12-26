// Pure flow-to-Mermaid sequenceDiagram generator (no DOM): converts FinFlow reconciliation groups into Mermaid sequenceDiagram syntax.
// FinFlowMermaid.render(groups, opts?) → { code, groupCount, stepCount, totalGroups, totalSteps, truncated, tooMany }.
const FinFlowMermaid = (() => {
  const LIMITS = { maxLinkGroups: 20, maxLinkSteps: 80, maxCopyGroups: 100, maxCopySteps: 400 };
  const IS_BIC8 = /^[A-Z]{6}[A-Z0-9]{2}$/;
  const SAFE_SUB = /^[A-Za-z0-9]{1,6}$/;

  // Mermaid sequenceDiagram treats #, ;, : and angle brackets as syntax/entities; single-pass map avoids double-escaping.
  const ESC_MAP = { "#": "#35;", ";": "#59;", ":": "#58;", "<": "#60;", ">": "#62;", '"': "#34;" };
  function escapeLabel(s) {
    return String(s == null ? "" : s)
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim()
      .replace(/[#;:<>"]/g, ch => ESC_MAP[ch]);
  }

  function vsdBicSet() {
    return new Set(FinCatalog.profiles().flatMap(p => p.vsdBics).concat("VSDSVN18"));
  }

  function counterpartyLabel(profileId) {
    const p = FinCatalog.profile(profileId);
    const prefix = profileId === "ccp" ? "CCP" : "VSD";
    return p && p.vsdBic ? `${prefix} (${p.vsdBic})` : prefix;
  }

  function memberBicFrom(groups, messages, scrub) {
    if (!Array.isArray(messages) || !messages.length) return "";
    const vsd = vsdBicSet(), found = new Set();
    for (const g of groups) {
      for (const s of g.steps) {
        const m = messages[s.index];
        if (!m) continue;
        const cands = [m.b1 && m.b1.bic8, m.b2 && m.b2.receiver.slice(0, 8), m.b2 && m.b2.sender.slice(0, 8)];
        for (const raw of cands) {
          if (!raw) continue;
          const b = scrub ? scrub(raw).slice(0, 8) : raw;
          if (IS_BIC8.test(b) && !vsd.has(b)) found.add(b);
        }
      }
    }
    return found.size === 1 ? [...found][0] : "";
  }

  function subFromMsg(msg) {
    if (!msg || !Array.isArray(msg.fields)) return "";
    const f = msg.fields.find(x => x.tag === "12");
    const v = f ? f.value.trim() : "";
    return SAFE_SUB.test(v) ? v : "";
  }

  function stepArrow(step, msg, vId) {
    if (step.role === "ack") return `${vId}-->>M`;
    if (step.role === "nak") return `${vId}--xM`;
    const isVsdCopy = step.role === "echo" || !!(msg && msg.b2 && msg.b2.io === "I" && msg.b2.mir);
    if (isVsdCopy) return `${vId}-->>M`;
    if (step.io === "I") return `M->>${vId}`;
    return `${vId}->>M`;
  }

  function stepLabel(step, msg, li, mask, scrub) {
    const n = step.index + 1;
    const errTag = step.errors > 0 ? ` [✖ ${step.errors} ${li ? (step.errors === 1 ? "error" : "errors") : "lỗi"}]` : "";
    if (step.role === "ack") return `#${n} ACK${errTag}`;
    if (step.role === "nak") {
      const code = step.nakCode ? ` [${step.nakCode}]` : "";
      const mean = step.nakMeaning ? step.nakMeaning[li] : "";
      const rawReason = !mask && step.nakReason ? (scrub ? scrub(step.nakReason) : step.nakReason).trim() : "";
      const detail = [mean, rawReason].filter(Boolean).join(" — ");
      return `#${n} NAK${code}${detail ? " — " + detail : ""}`;
    }
    const t = step.typeId ? FinCatalog.type(step.typeId) : null;
    const mt = t ? `MT${t.mt}` : (msg && msg.b2 && msg.b2.mt ? `MT${msg.b2.mt}` : String(step.mt || "?").replace(/^[IO]/, "MT"));
    const sub = t && t.sub ? t.sub : subFromMsg(msg);
    const name = t ? t.name[li] : (li ? "Unknown type" : "Không rõ loại");
    const echoTag = step.role === "echo" ? (li ? " (echo)" : " (bản sao)") : "";
    return `#${n} ${mt}${sub ? ` :12:${sub}` : ""} — ${name}${echoTag}${errTag}`;
  }

  function missingLabel(m, li) {
    if (m.kind === "ack") return li ? `✖ Missing: ACK/NAK for #${m.forIndex + 1}` : `✖ Thiếu: ACK/NAK cho #${m.forIndex + 1}`;
    if (m.kind === "echo") return li ? `✖ Missing: echoed original for ACK #${m.forIndex + 1}` : `✖ Thiếu: bản sao điện gốc cho ACK #${m.forIndex + 1}`;
    const t = m.typeId ? FinCatalog.type(m.typeId) : null;
    const step = t ? `MT${t.mt}${t.sub ? ` :12:${t.sub}` : ""} — ${t.name[li]}` : (m.typeId || "?");
    return li ? `✖ Missing: ${step}` : `✖ Thiếu: ${step}`;
  }

  function render(groups, opts = {}) {
    const list = Array.isArray(groups) ? groups.filter(Boolean) : (groups ? [groups] : []);
    if (!list.length) return { code: "", groupCount: 0, stepCount: 0, totalGroups: 0, totalSteps: 0, truncated: false, tooMany: false };

    const li = opts.lang === "en" ? 1 : 0;
    const mask = !!opts.mask;
    const scrub = typeof opts.scrub === "function" ? opts.scrub : null;
    const messages = Array.isArray(opts.messages) ? opts.messages : null;
    const maxGroups = Number.isFinite(opts.maxGroups) ? opts.maxGroups : LIMITS.maxCopyGroups;
    const maxSteps = Number.isFinite(opts.maxSteps) ? opts.maxSteps : LIMITS.maxCopySteps;

    const totalGroups = list.length;
    const totalSteps = list.reduce((sum, g) => sum + (g.steps ? g.steps.length : 0), 0);
    const tooMany = totalGroups > LIMITS.maxLinkGroups || totalSteps > LIMITS.maxLinkSteps;

    const picked = [];
    let stepCount = 0;
    for (const g of list) {
      const len = g.steps ? g.steps.length : 0;
      if (picked.length >= maxGroups || (picked.length > 0 && stepCount + len > maxSteps)) break;
      picked.push(g);
      stepCount += len;
    }
    const truncated = picked.length < totalGroups;

    const profiles = [...new Set(picked.map(g => g.profile || opts.profile || "bond"))];
    const singleProfile = profiles.length === 1;
    const vIdOf = p => (singleProfile ? "V" : `V_${p}`);

    const mBic = mask ? "" : memberBicFrom(picked, messages, scrub);
    const memberLabel = li ? (mBic ? `Member (${mBic})` : "Member") : (mBic ? `Thành viên (${mBic})` : "Thành viên");

    const lines = ["sequenceDiagram", `    participant M as ${escapeLabel(memberLabel)}`];
    for (const p of profiles) lines.push(`    participant ${vIdOf(p)} as ${escapeLabel(counterpartyLabel(p))}`);

    picked.forEach((g, gi) => {
      const vId = vIdOf(g.profile || opts.profile || "bond");
      const rawKey = scrub ? scrub(g.key || "") : (g.key || "");
      const gLabel = Array.isArray(g.label) ? (g.label[li] || g.label[0] || "") : "";
      const gTitle = mask
        ? `${li ? "Group" : "Nhóm"} #${gi + 1}${gLabel ? " — " + gLabel : ""}`
        : [rawKey, gLabel].filter(Boolean).join(" — ");
      lines.push(`    Note over M,${vId}: ${escapeLabel(gTitle)}`);

      for (const s of (Array.isArray(g.steps) ? g.steps : [])) {
        const msg = messages ? messages[s.index] : null;
        const arrow = stepArrow(s, msg, vId);
        const label = escapeLabel(stepLabel(s, msg, li, mask, scrub));
        if (s.role === "nak") {
          lines.push("    rect rgb(254, 226, 226)");
          lines.push(`        ${arrow}: ${label}`);
          lines.push("    end");
        } else {
          lines.push(`    ${arrow}: ${label}`);
        }
      }

      const mismatches = (g.issues || []).filter(x => x.kind === "value-mismatch");
      if (mismatches.length) {
        const fields = [...new Set(mismatches.map(x => x.field || (x.ruleId === "fin.x-flow-rejected" ? "REJT" : "?")))].join(", ");
        const noteTxt = li ? `≠ Mismatch: ${fields}` : `≠ Lệch giá trị: ${fields}`;
        lines.push("    rect rgb(254, 243, 199)");
        lines.push(`        Note over M,${vId}: ${escapeLabel(noteTxt)}`);
        lines.push("    end");
      }

      if (g.missing && g.missing.length) {
        lines.push("    rect rgb(254, 226, 226)");
        for (const m of g.missing) lines.push(`        Note over M,${vId}: ${escapeLabel(missingLabel(m, li))}`);
        lines.push("    end");
      }
    });

    if (truncated) {
      const left = totalGroups - picked.length;
      const lastV = vIdOf(picked[picked.length - 1].profile || opts.profile || "bond");
      const tail = li ? `… ${left} more group(s) omitted` : `… còn ${left} nhóm chưa hiện`;
      lines.push(`    Note over M,${lastV}: ${escapeLabel(tail)}`);
    }

    return { code: lines.join("\n"), groupCount: picked.length, stepCount, totalGroups, totalSteps, truncated, tooMany };
  }

  return { render, escapeLabel, LIMITS };
})();
