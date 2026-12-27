const FixOrders = (() => {
  const { num } = FixStatus;
  const standard = new Map(Object.entries({ 0: "working", 1: "partial", 2: "filled", 3: "done", 4: "cancelled", 8: "rejected", C: "expired" }));
  const exchange = new Map(Object.entries({ 0: "working", 3: "filled", 4: "cancelled", 8: "rejected" }));
  const changes = new Set(["F", "G", "t", "u", "Z"]);
  const placements = new Set(["D", "s", "S", "AJ"]);
  const dead = new Set(["cancelled", "rejected", "expired"]);
  const price = m => num(m.get("640")) ?? num(m.get("44"));

  function build({ msgs, chain, dict, lifecycle = [], copyOf = FixCopies.repeats(msgs), latency = FixLatency.pair(msgs, { dict, copyOf }) }) {
    const venue = dict.dialect === "venue", server = venue && FixVenue.idOf(msgs);
    const groups = new Map(), rtt = new Map(), wait = new Map();
    const warnings = new Map();
    for (const { i } of lifecycle) {
      const root = chain.root[i];
      warnings.set(root, (warnings.get(root) || 0) + 1);
    }
    for (const p of latency.pairs) rtt.set(p.request, p.ms);
    for (const p of latency.waitPeer) wait.set(p.fill, p.ms);
    chain.root.forEach((root, i) => {
      if (copyOf[i] >= 0) return;
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(i);
    });
    const rows = [];
    for (const [root, ids] of groups) {
      const sent = i => placements.has(msgs[i].type) && (!venue ||
        (msgs[i].get("49") !== server && !(msgs[i].type === "s" && /\b(IN|incoming|received)\b/i.test(msgs[i].prefix))));
      const own = ids.find(sent);
      const first = own ?? ids.find(i => placements.has(msgs[i].type) || msgs[i].type === "AI")
        ?? ids.find(i => changes.has(msgs[i].type) || ["8", "9"].includes(msgs[i].type));
      if (first === undefined) continue;
      const src = msgs[first], side = src.get("54"), buy = side === "1";
      const report = venue && ["s", "t"].includes(src.type);
      const quote = venue && ["S", "AJ", "AI"].includes(src.type);
      const missing = changes.has(src.type) || src.type === "9";
      let lastReport;
      const row = {
        root, warnings: warnings.get(root) || 0, count: ids.length, time: src.get("52"), id: src.get("11") || src.get("117") || src.get("37"),
        type: src.type, side, account: src.get(report && buy ? "2" : "1"),
        peer: report ? src.get(buy ? "448" : "449") : "", symbol: "", parent: "", venueId: "",
        orderQty: missing ? null : num(src.get("38")), price: missing ? null : price(src),
        cumQty: 0, leavesQty: null, avgPx: null, amends: 0, rejects: [], reason: "",
        status: missing ? "missing" : "pending", request: "", action: "",
        lastStatus: "",
        latency: rtt.get(first) ?? null, peerMs: null, conflict: false,
      };
      const fills = new Map(), newer = new Map(), seen = new Map(), requests = new Map(), byId = new Map();
      let applied = null, reported = 0, latest = null, corrected = false, change = null, start = null, end = null;
      for (const i of ids) {
        const m = msgs[i], mt = m.type, cl = m.get("11"), ord = m.get("39"), exec = m.get("150");
        const time = latency.times ? latency.times[i] : FixTime.ms(m.get("52"));
        if (time !== null) { start ??= time; end = time; }
        row.parent ||= m.get("583");
        for (const field of m.fields) {
          if (field.tag !== "55") continue;
          const symbol = field.value;
          row.symbol ||= symbol;
          if (symbol && symbol !== row.symbol) row.conflict = true;
        }
        if (changes.has(mt) || sent(i)) {
          if (m.get("34")) requests.set(m.get("34"), m);
          if (changes.has(mt)) {
            change = m;
            if (cl) byId.set(cl, m);
            row.action = ["G", "t"].includes(mt) ? "amend" : "cancel";
            if (row.action === "amend") row.amends++;
            row.request = "pending";
            row.reason = "";
          } else if (i === own) row.status = "pending";
          continue;
        }
        if (venue && (mt === "s" || mt === "AI")) {
          row.venueId = m.get(mt === "s" ? "548" : "171") || row.venueId;
          if (mt === "AI") row.peer = m.get("4488") || row.peer;
          if (mt === "AI" && m.get("537") === "3") {
            row.status = "cancelled";
            row.request = "";
          } else if (mt === "s" || m.get("537") === "1") {
            row.status = own !== undefined && cl && src.get("11") === cl ? "peer" : "confirm";
          }
          continue;
        }
        const ref = (mt === "3" || mt === "j") && requests.get(m.get("45"));
        const target = cl ? byId.get(cl) : change;
        const matches = change && target === change;
        const denied = venue && mt === "8" && ["9", "10", "C", "4"].includes(ord);
        const reject = mt === "3" || mt === "j";
        if (mt === "9" || denied || reject || (mt === "8" && (ord === "8" || (venue && exec === "8")))) {
          const code = m.get("373") || m.get("103") || m.get("102") || "";
          const reason = m.get("58") || (code && venue && FixKnow.venueError(code)) || code;
          row.rejects.push({ i, code, reason });
          if (mt === "9" || denied || (reject && (ref ? changes.has(ref.type) : matches))) {
            if (change && (ref ? ref !== change : !matches)) continue;
            row.action ||= m.get("434") === "2" ? "amend" : "cancel";
            row.request = "rejected";
          } else row.status = "rejected";
          row.reason = reason;
          continue;
        }
        if (mt !== "8") continue;
        const fill = FixStatus.isFill(dict, m), id = m.get("17"), cum = num(m.get("14"));
        const correction = !venue && (exec === "G" || exec === "H"), late = FixCopies.isLate(m, seen);
        if (correction) {
          let ref = m.get("19");
          if (!late || !newer.has(ref)) {
            while (newer.has(ref)) ref = newer.get(ref);
            if (fills.has(ref)) fills.set(ref, { qty: 0, px: null });
            if (exec === "G") {
              fills.set(id || i, { qty: num(m.get("32")) ?? 0, px: num(m.get("31")) });
              newer.delete(id);
              if (ref && id && ref !== id) newer.set(ref, id);
            }
          }
          corrected = true;
        }
        if (target && exec === "5" && ord !== "A") {
          const requested = FixCopies.isReplay(m) && applied ? [...byId.values()] : null;
          if (!requested || requested.indexOf(target) >= requested.indexOf(applied)) {
            row.orderQty = num(target.get("38")) ?? row.orderQty;
            row.price = price(target) ?? row.price;
            applied = target;
          }
          if (matches) row.request = "";
        }
        if (late || (FixCopies.isReplay(m) && !correction && (dead.has(row.status) || row.status === "filled" || (!venue && cum !== null && cum < reported)))) {
          if (fill && id && !fills.has(id)) fills.set(id, { qty: num(m.get("32")), px: num(m.get("31")) });
          continue;
        }
        if (exec === "5" && ord === "A") {
          if (matches) row.request = "approval";
          continue;
        }
        if (fill && id && fills.has(id)) continue;
        const status = venue ? exchange.get(exec) : standard.get(ord);
        if (status) {
          row.status = status;
          lastReport = m;
          if (status === "cancelled") row.request = "";
        }
        if (!venue) row.venueId = m.get("37") || row.venueId;
        if (fill) {
          fills.set(id || i, { qty: num(m.get("32")), px: num(m.get("31")) });
          if (venue) row.venueId = m.get(buy ? "526" : "41") || row.venueId;
          if (quote) row.peer = m.get("448") || row.peer;
          row.peerMs = wait.get(i) ?? row.peerMs;
        }
        if (cum !== null || correction) latest = cum;
        reported = Math.max(reported, cum ?? 0);
        row.leavesQty = num(m.get("151"));
      }
      if (lastReport) row.lastStatus = ["150", "39"].map(tag => FixStatus.text(dict, lastReport, tag)).filter(Boolean).join(" / ");
      let total = 0, value = 0, priced = 0;
      for (const { qty, px } of fills.values()) {
        total += qty;
        if (px !== null) { value += qty * px; priced += qty; }
      }
      row.cumQty = corrected ? latest ?? total : Math.max(total, reported);
      row.avgPx = priced && row.cumQty ? value / priced : null;
      if (dead.has(row.status)) row.leavesQty = 0;
      row.leavesQty ??= row.orderQty === null ? null : Math.max(0, row.orderQty - row.cumQty);
      row.spanMs = start === null ? null : end - start;
      row.pending = row.status === "pending" || row.request === "pending";
      row.waitPeer = row.status === "peer" && !row.pending;
      rows.push(row);
    }
    return rows;
  }
  return { build };
})();
