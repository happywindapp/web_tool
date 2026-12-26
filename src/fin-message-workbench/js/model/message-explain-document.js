// Pure builder for a human-readable single-message explanation document (Markdown copy + print/PDF sheet).
// Reuses FinExplain (header, fields, summary, nak) and FinFormats.seq; skips 16R/16S lines and groups by sequence path.
const FinExplainDoc = (() => {
  const pick = (pair, l) => (Array.isArray(pair) ? pair[l] || pair[0] || "" : pair || "");
  const cleanFile = s => String(s || "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);

  const LBL = {
    seqRoot: ["Trường dữ liệu", "Fields"],
    header: ["Header block 1/2", "Header block 1/2"],
    issues: ["Lỗi & cảnh báo", "Issues & warnings"],
    noIssues: ["Không có lỗi hay cảnh báo.", "No errors or warnings."],
    unverified: ["chưa đối chiếu mẫu thật", "not verified against real samples"],
    masked: ["Dữ liệu đã che", "Data masked"],
    ackStatus: ["Trạng thái ACK/NAK", "ACK/NAK status"],
    ackReason: ["Lý do", "Reason"],
    colField: ["Field", "Field"],
    colName: ["Tên trường", "Field name"],
    colValue: ["Giá trị", "Value"],
    colMeaning: ["Ý nghĩa", "Meaning"],
    colLevel: ["Mức", "Level"],
    colPos: ["Vị trí", "Pos"],
    colMsg: ["Nội dung", "Message"],
    err: ["Lỗi", "Error"],
    warn: ["Cảnh báo", "Warning"],
    decoded: ["Giải telex", "Decoded"],
  };

  function mdCell(s) {
    return String(s == null ? "" : s)
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\|/g, "\\|")
      .replace(/\r\n|\r|\n/g, "<br>");
  }

  function fileStem(msg, chk) {
    const idr = chk && chk.identity ? chk.identity : {};
    if (msg && msg.kind === "ack") {
      const a = msg.ack || {};
      const st = a.status === "NAK" ? "NAK" : "ACK";
      const ref = (a.time || "").replace(/\D+/g, "").slice(0, 14) || String((msg.index || 0) + 1);
      return cleanFile(`${st}_${ref}`) || st;
    }
    const v = FinIdentify.view(msg);
    const ref = (v.get("20") || v.get("20C::SEME") || v.get("20C::CORP") || v.get("20C::TRRF") || "").trim();
    const head = idr.mt ? `MT${idr.mt}${idr.sub ? "." + idr.sub : ""}` : (msg && msg.b2 && msg.b2.mt ? `MT${msg.b2.mt}` : "MT");
    return cleanFile(ref ? `${head}_${ref}` : `${head}_${(msg && msg.index || 0) + 1}`) || "MT_message";
  }

  function groupFields(msg, entries, l) {
    const groups = [];
    const stack = [];
    let current = null;

    const pushGroup = (seqPath, label) => {
      if (current && current.seq === seqPath && current.rows.length) return current;
      const g = { seq: seqPath, name: seqPath || pick(LBL.seqRoot, l), label, rows: [] };
      groups.push(g);
      current = g;
      return g;
    };

    for (const e of entries) {
      const f = e.f;
      if (f.tag === "16R") {
        const sName = f.value.trim();
        stack.push(sName);
        const info = FinFormats.seq(sName);
        pushGroup(stack.join(" / "), info ? pick(info, l) : "");
        continue;
      }
      if (f.tag === "16S") {
        const sName = f.value.trim();
        if (stack.length && stack[stack.length - 1] === sName) stack.pop();
        else {
          const idx = stack.lastIndexOf(sName);
          if (idx >= 0) stack.splice(idx, 1);
        }
        current = null;
        continue;
      }
      const seqPath = stack.join(" / ");
      if (!current) {
        const top = stack[stack.length - 1];
        const info = top ? FinFormats.seq(top) : null;
        pushGroup(seqPath, info ? pick(info, l) : "");
      }
      const key = e.key.includes("::") ? `:${e.key}` : `:${e.key}:`;
      const rawVal = f.value;
      const dec = f.text !== undefined ? f.text : VnTelex.decode(rawVal);
      const hasDecoded = dec !== rawVal && dec.trim().length > 0;
      const meanText = pick(e.mean, l) || "";
      const codeText = e.code ? pick(e.code, l) : "";
      const meaning = [codeText, hasDecoded ? `${pick(LBL.decoded, l)}: ${dec}` : ""].filter(Boolean).join(" · ");
      current.rows.push({
        seq: seqPath,
        key,
        name: meanText,
        value: hasDecoded ? dec : rawVal,
        rawValue: rawVal,
        decoded: hasDecoded ? dec : "",
        meaning: codeText || (meanText ? "" : ""),
        desc: codeText,
      });
    }
    return groups.filter(g => g.rows.length > 0);
  }

  function build(msg, chk, lang = "vi", opts = {}) {
    const l = lang === "en" ? 1 : 0;
    const idr = (chk && chk.identity) || { head: "", sub: "", type: null };
    const t = idr.type || null;
    const say = typeof opts.say === "function" ? opts.say : x => x.msg;
    const headCode = idr.head ? idr.head + (idr.sub ? "." + idr.sub : "") : (msg.b2 && msg.b2.mt ? `MT${msg.b2.mt}` : "MT");
    const typeName = t ? pick(t.name, l) : (msg.kind === "ack" ? "ACK / NAK" : headCode);
    const title = t && !t.ack ? `${headCode} — ${typeName}` : (msg.kind === "ack" ? `${(msg.ack && msg.ack.status) || "ACK/NAK"} — ${typeName}` : typeName);
    const summary = FinExplain.summary(msg, idr, lang);
    const headers = FinExplain.header(msg).map(h => ({
      label: pick(h.label, l),
      value: h.value,
      note: h.note ? pick(h.note, l) : "",
    }));
    const entries = FinExplain.fields(msg, t);
    const groups = groupFields(msg, entries, l);
    const rows = [];
    for (const g of groups) {
      for (const r of g.rows) {
        rows.push({
          seq: g.seq,
          key: r.key,
          name: r.name,
          value: r.value,
          rawValue: r.rawValue,
          decoded: r.decoded,
          meaning: r.meaning || r.name,
        });
      }
    }
    const issues = ((chk && chk.issues) || []).map(x => ({
      level: x.level,
      levelLabel: x.level === "error" ? pick(LBL.err, l) : pick(LBL.warn, l),
      line: x.line,
      col: x.col,
      ruleId: x.ruleId || "",
      msg: say(x),
    }));
    const ack = msg.kind === "ack" && msg.ack ? {
      status: msg.ack.status || "?",
      code: msg.ack.code || "",
      codeMeaning: msg.ack.code ? pick(FinExplain.nak(msg.ack.code), l) : "",
      reason: msg.ack.reason || "",
      time: msg.ack.time || "",
    } : null;

    return {
      lang: l ? "en" : "vi",
      title,
      head: headCode,
      fileStem: fileStem(msg, chk),
      summary,
      masked: !!opts.masked,
      unverified: !!(t && t.sampled === false),
      ack,
      headers,
      groups,
      rows,
      issues,
    };
  }

  function toMarkdown(doc) {
    const l = doc.lang === "en" ? 1 : 0;
    const lines = [`# ${doc.title}`, "", doc.summary];
    const tags = [];
    if (doc.masked) tags.push(pick(LBL.masked, l));
    if (doc.unverified) tags.push(pick(LBL.unverified, l));
    if (tags.length) lines.push("", `> ${tags.join(" · ")}`);

    if (doc.ack) {
      const nakPart = doc.ack.code ? ` \`${doc.ack.code}\` ${doc.ack.codeMeaning}`.trimEnd() : "";
      lines.push("", `## ${pick(LBL.ackStatus, l)}`, "", `- **${doc.ack.status}**${nakPart}${doc.ack.time ? ` (${doc.ack.time})` : ""}`);
      if (doc.ack.reason) lines.push(`- ${pick(LBL.ackReason, l)}: ${mdCell(doc.ack.reason)}`);
    }

    if (doc.headers.length) {
      lines.push("", `## ${pick(LBL.header, l)}`, "", `| ${pick(LBL.colName, l)} | ${pick(LBL.colValue, l)} | ${pick(LBL.colMeaning, l)} |`, "| --- | --- | --- |");
      for (const h of doc.headers) {
        lines.push(`| ${mdCell(h.label)} | ${mdCell(h.value)} | ${mdCell(h.note)} |`);
      }
    }

    for (const g of doc.groups) {
      const heading = g.seq ? (g.label ? `${g.seq} — ${g.label}` : g.seq) : g.name;
      lines.push("", `## ${heading}`, "", `| ${pick(LBL.colField, l)} | ${pick(LBL.colName, l)} | ${pick(LBL.colValue, l)} | ${pick(LBL.colMeaning, l)} |`, "| --- | --- | --- | --- |");
      for (const r of g.rows) {
        const val = r.decoded ? r.decoded : r.rawValue;
        const mean = r.meaning || "";
        lines.push(`| ${mdCell(r.key)} | ${mdCell(r.name)} | ${mdCell(val)} | ${mdCell(mean)} |`);
      }
    }

    lines.push("", `## ${pick(LBL.issues, l)}`, "");
    if (!doc.issues.length) {
      lines.push(pick(LBL.noIssues, l));
    } else {
      lines.push(`| ${pick(LBL.colLevel, l)} | ${pick(LBL.colPos, l)} | ${pick(LBL.colMsg, l)} |`, "| --- | --- | --- |");
      for (const x of doc.issues) {
        lines.push(`| ${mdCell(x.levelLabel)} | ${x.line}:${x.col} | ${mdCell(x.msg)} |`);
      }
    }
    return lines.join("\n") + "\n";
  }

  return { build, toMarkdown, mdCell, fileStem };
})();
