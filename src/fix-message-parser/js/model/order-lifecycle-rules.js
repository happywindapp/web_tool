const FixOrderRules = (() => {
  const { num } = FixStatus;
  const labels = {
    "dup-exec": "Trùng ExecID", "cum-jump": "CumQty tăng sai", "cum-down": "CumQty giảm",
    overfill: "Khớp vượt số lượng đặt", "after-end": "Diễn biến sau khi kết thúc", "er-mismatch": "Phản hồi khác yêu cầu",
  };
  const messages = {
    "dup-exec": "Trùng ExecID (17)={id} với message #{prev}, dễ ghi sổ hai lần",
    "cum-jump": "CumQty (14) từ {from} lên {to} nhưng lần này chỉ khớp {last}, có thể thiếu một ER",
    "cum-down": "CumQty (14) giảm từ {from} xuống {to}",
    overfill: "Khớp {cum}, vượt số lượng đặt {qty}",
    "after-end": "Còn diễn biến sau khi lệnh đã {state}",
    "er-mismatch": "{name} ({tag}) trong phản hồi là {er}, yêu cầu gửi {req}",
  };
  const placements = new Set(["D", "s", "S", "AJ"]);
  const endings = new Map([["3", "xong trong ngày"], ["2", "khớp đủ"], ["4", "huỷ"], ["8", "bị từ chối"], ["C", "hết hạn"]]);
  const numeric = new Set(["38", "44", "640"]);
  const body = m => JSON.stringify(m.fields.filter(f => f.section === "body").map(f => [f.tag, f.value]));

  function check({ msgs, chain, dict, copyOf = FixCopies.repeats(msgs), off = [] }) {
    const venue = dict.dialect === "venue", server = venue && FixVenue.idOf(msgs);
    const disabled = new Set(off), issues = [], groups = new Map();
    const { list, unknown } = FixCopies.order(msgs, copyOf);
    for (const i of list) {
      const m = msgs[i], replay = FixCopies.isReplay(m), unplaced = unknown.has(i);
      const reject = m.type === "3" || m.type === "j", quote = venue && m.type === "AI";
      if (!reject && !quote && m.type !== "8" && !FixLatency.requests.has(m.type)) continue;
      const root = chain.root[i], cl = m.get("11"), exec = m.get("150"), ord = m.get("39");
      if (!groups.has(root)) groups.set(root, { requests: new Map(), fills: new Map(), execs: new Set(), qty: null, cum: null });
      const s = groups.get(root), request = s.requests.get(cl);
      const warn = (code, tag, params) => {
        if (!disabled.has(code) && !unplaced) issues.push({ i, level: "warn", code, key: messages[code], params, tag });
      };
      if (unplaced && (reject || quote)) continue;
      if (reject) {
        if (m.get("45") && s.placed?.has(m.get("45"))) s.end = endings.get("8");
        continue;
      }
      if (quote) {
        if (m.get("537") === "3") s.end = endings.get("4");
        if (m.get("537") === "1" && s.end) warn("after-end", "537", { state: T(s.end) });
        continue;
      }
      const echo = venue && m.type === "s" && ((server && m.get("49") === server) || /\b(IN|incoming|received)\b/i.test(m.prefix));
      if (!echo && m.type !== "8") {
        if (replay && request) continue;
        if (cl) s.requests.set(cl, m);
        if (placements.has(m.type)) {
          s.qty = num(m.get("38"));
          if (m.get("34")) (s.placed ??= new Set()).add(m.get("34"));
        } else s.placed?.delete(m.get("34"));
        continue;
      }
      if (request) {
        const tags = echo ? ["55", "38", "640"] : venue ? ["55", "54"] : ["55", "54", "1"];
        if (!echo && ["0", "5"].includes(exec)) tags.push("38", "44");
        for (const tag of tags) {
          const req = request.get(tag), er = m.get(tag);
          if (!req || !er || req === er || (numeric.has(tag) && num(req) !== null && num(req) === num(er))) continue;
          warn("er-mismatch", tag, { tag, name: FixDict.name(dict, tag), er, req });
        }
      }
      if (echo) {
        if (s.end) warn("after-end", "35", { state: T(s.end) });
        continue;
      }
      const id = m.get("17"), day = (m.get("122") || m.get("52")).slice(0, 8);
      if (replay && (!id || s.execs.has(id))) continue;
      s.execs.add(id);
      if (s.endDay && day !== s.endDay) s.end = s.endDay = null;
      const approval = venue && exec === "5" && ord === "A";
      const denied = venue && ["9", "10", "C", "4"].includes(ord);
      if (exec === "5" && !approval && !denied && ord !== "8") s.qty = num(request?.get("38")) ?? num(m.get("38")) ?? s.qty;
      if (!approval && !denied) s.qty ??= num(m.get("38"));
      const fill = FixStatus.isFill(dict, m);
      let duplicate = false;
      if (fill && id && /^\d{8}$/.test(day)) {
        const key = day + id, prev = s.fills.get(key);
        if (prev !== undefined) {
          if (unknown.has(prev) || body(msgs[prev]) === body(m)) continue;
          duplicate = true;
          warn("dup-exec", "17", { id, prev: prev + 1 });
        } else s.fills.set(key, i);
      }
      const correction = ["G", "H"].includes(exec);
      const cum = !venue || exec === "3" ? num(m.get("14")) : null;
      if (cum !== null) {
        const from = s.cum, last = num(m.get("32"));
        if (unplaced && !correction && from !== null && cum < from) continue;
        if (from !== null && !correction) {
          if (cum < from) warn("cum-down", "14", { from, to: cum });
          else if (fill && !duplicate && Math.abs(from + last - cum) > Number.EPSILON * Math.max(cum, from + last))
            warn("cum-jump", "14", { from, to: cum, last });
        }
        if (s.qty !== null && cum > s.qty) warn("overfill", "14", { cum, qty: s.qty });
        s.cum = cum;
      }
      if (approval || denied || ["D", "I"].includes(exec)) continue;
      if ((ord === "8" || (venue && exec === "8")) && request && !placements.has(request.type)) continue;
      const status = !venue || ord === "8" ? ord : exec === "3" ? "2" : exec;
      const active = venue ? status === "0" : ["0", "1", "5", "6", "A", "E"].includes(status);
      if (s.end && !duplicate && !correction && (fill || active))
        warn("after-end", venue ? "150" : "39", { state: T(s.end) });
      if (correction && active) s.end = null;
      if (endings.has(status) && (!venue || ["2", "4", "8"].includes(status))) {
        s.end = endings.get(status);
        s.endDay = status === "3" ? day : null;
      }
    }
    return issues.sort((a, b) => a.i - b.i);
  }
  return { labels, check };
})();
