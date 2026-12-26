// Generates a Mermaid sequenceDiagram from FIX messages (chain/family or visible slice) and builds a Diagram Editor #pako: handoff link.
const FixMermaid = (() => {
  const MAX_STEPS = 80;
  const MAX_URL = 2e6;
  const MERMAID_CFG = '{\n  "theme": "default"\n}';
  const ADMIN = new Set(["0", "1", "2", "4", "5", "A"]);

  // Single-pass escape for Mermaid message labels (prevents syntax breakage on #, ;, :, <, >, ").
  const escLabel = s => String(s || "").replace(/[#;:<>"\r\n]/g, c => ({
    "#": "#35;", ";": "#59;", ":": "#58;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\r": " ", "\n": " ",
  }[c])).trim();
  const safeId = (s, idx) => "P" + idx + "_" + String(s || "NODE").replace(/[^A-Za-z0-9_]/g, "_").slice(0, 20);

  function render(msgs, indices, opts = {}) {
    const dict = opts.dict, deltas = opts.deltas || [];
    const chosen = [...indices].sort((a, b) => a - b);
    const total = chosen.length;
    const truncated = total > MAX_STEPS;
    const list = chosen.slice(0, MAX_STEPS);
    if (!list.length) return { code: "", stepCount: 0, total, truncated: false, tooMany: false };

    const participants = new Map();
    const pid = name => {
      const k = name || "UNKNOWN";
      if (!participants.has(k)) participants.set(k, safeId(k, participants.size + 1));
      return participants.get(k);
    };
    list.forEach(i => { const m = msgs[i]; if (m) { pid(m.get("49") || "SENDER"); pid(m.get("56") || "TARGET"); } });

    const lines = ["sequenceDiagram", "  autonumber"];
    for (const [label, id] of participants) lines.push(`  participant ${id} as ${escLabel(label)}`);

    for (const i of list) {
      const m = msgs[i];
      if (!m) continue;
      const from = pid(m.get("49") || "SENDER"), to = pid(m.get("56") || "TARGET");
      const name = FixDict.msgName(dict, m.type) || m.type;
      const id = m.get("11") || m.get("37") || m.get("171") || m.get("548") || "";
      const sym = m.get("55"), qty = m.get("32") || m.get("38"), px = m.get("31") || m.get("640") || m.get("44");
      const st = m.type === "8" ? FixStatus.text(dict, m, "150") : m.get("373") ? `err ${m.get("373")}` : "";
      const dt = deltas[i] !== null && deltas[i] !== undefined ? FixTime.delta(deltas[i]) : "";
      const parts = [`35=${m.type} ${name}`, sym, qty && px ? `${qty}@${px}` : qty, st, id, dt].filter(Boolean);
      const arrow = ADMIN.has(m.type) ? "-->>" : "->>";
      const bad = FixSession.isRej(m) || m.level === "error";
      if (bad) lines.push("  rect rgb(254, 226, 226)");
      lines.push(`  ${from}${arrow}${to}: ${escLabel(parts.join(" · "))}`);
      if (bad) lines.push("  end");
    }

    if (opts.order) {
      const last = msgs[list[list.length - 1]];
      const row = opts.order;
      const summary = [row.id, FixOrderExport.label(row.status), FixOrderExport.cell(row, "request"), row.reason,
        row.waitPeer && T("Sàn đã nhận, chờ đối ứng xác nhận"), row.pending && T("Chưa thấy phản hồi (ER/ACK) cho yêu cầu cuối")];
      if (last) lines.push(`  Note over ${pid(last.get("49") || "SENDER")},${pid(last.get("56") || "TARGET")}: ${escLabel(summary.filter(Boolean).join(" · "))}`);
    }

    return { code: lines.join("\n"), stepCount: list.length, total, truncated, tooMany: total > MAX_STEPS };
  }

  const payload = code => ({ code, mermaid: MERMAID_CFG, autoSync: true, updateDiagram: true });
  async function href(code) {
    if (!code) return null;
    const u = new URL("diagram-editor.html", location.href);
    u.hash = await ShareCodec.encode(payload(code));
    return u.href.length > MAX_URL ? null : u.href;
  }

  return { render, payload, href, MAX_STEPS, MAX_URL };
})();
