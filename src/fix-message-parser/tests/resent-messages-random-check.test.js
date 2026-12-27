// A log whose ERs were lost and resent (43=Y), or repeated, must read exactly like the intact log, real defects included.
const test = require("node:test");
const assert = require("node:assert/strict");
const run = require("./load-fix-parser-modules")();
const { FixLog, FixDict, FixCheck, FixChain, FixSession, FixOrders, FixOrderRules, DEMOS } =
  run("({ FixLog, FixDict, FixCheck, FixChain, FixSession, FixOrders, FixOrderRules, DEMOS })");

let seed = 1;
const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 * n | 0;
const pick = list => list[rnd(list.length)];
const pad = n => String(n).padStart(2, "0");
const at = s => "20261028-02:" + pad(s / 60 | 0) + ":" + pad(s % 60) + ".000";

function read(lines, venue) {
  const dict = FixDict.get(venue ? "venue" : "fix44"), msgs = FixLog.extract(lines.join("\n")).items.map(it => FixCheck.analyse(it, dict));
  const chain = FixChain.link(msgs), session = FixSession.diagnose(msgs), copyOf = session.repeats;
  const latency = FixSession.latencies(msgs, chain, dict, session.copyOf), t = FixSession.totals(msgs, msgs.keys(), dict, copyOf);
  const rows = FixOrders.build({ msgs, chain, dict, copyOf, latency }).map(r => [r.id, r.status, r.request, r.action, r.orderQty, r.price, r.cumQty, r.avgPx, r.leavesQty, r.amends, r.rejects.length, r.reason, r.peer, r.venueId, r.lastStatus].join(" ; "));
  const rules = FixOrderRules.check({ msgs, chain, dict, copyOf }).map(x => x.code + " 34=" + msgs[x.i].get("34"));
  return { rows: Array.from(rows).sort(), rules: Array.from(rules).sort(), totals: [t.mode, t.count, t.buyQty, t.buyVal, t.sellQty, t.sellVal].join(" ; ") };
}

// original: tag 122 as the standard says; copied: the engine puts the resend time there; missing: no 122.
const resend = (line, after, tag122 = "original") => {
  const time = l => /\|52=([^|]+)/.exec(l)[1];
  return line.replace(/\|52=[^|]+/, "|43=Y" + (tag122 === "missing" ? "" : "|122=" + time(tag122 === "copied" ? after : line)) + "|52=" + time(after));
};

function damage(log, inbound, mode, tag122 = pick(["original", "copied", "missing"])) {
  if (mode === "repeat") return log.flatMap(l => rnd(3) ? [l] : [l, l]);
  if (mode === "resend all") return [...log, ...log.slice(rnd(log.length)).filter(inbound).map(l => resend(l, log.at(-1), tag122))];
  const ers = Array.from(log.keys()).filter(i => inbound(log[i]));
  if (ers.length < 2) return log;
  const from = rnd(ers.length - 1), lost = ers.slice(from, from + 1 + rnd(Math.min(3, ers.length - 1 - from)));
  const back = pick(ers.slice(from + lost.length));
  return log.flatMap((l, i) => lost.includes(i) ? [] : i === back ? [l, ...lost.map(j => resend(log[j], l, tag122))] : [l]);
}

function orders(defects) {
  const log = [];
  let sent = 1, received = 1, time = 0, exec = 0;
  const out = (type, body) => log.push("35=" + type + "|34=" + sent++ + "|49=B|56=X|52=" + at(++time) + "|" + body);
  const back = (type, body) => log.push("35=" + type + "|34=" + received++ + "|49=X|56=B|52=" + at(++time) + "|" + body);
  const cum = o => o.fills.reduce((sum, f) => sum + f.qty, 0);
  const er = (o, type, status, more = "") => {
    const id = "E" + ++exec, total = cum(o) + (defects && !rnd(8) ? 100 * (1 + rnd(9)) : 0);
    back("8", "11=" + o.id + "|37=N" + o.side + "|17=" + id + "|150=" + type + "|39=" + status + "|14=" + total + "|151=" + (status === 4 ? 0 : o.qty - cum(o)) + "|" + more + "54=" + o.side + "|");
    return id;
  };
  const book = [1, 2].map(side => ({ side, id: "O" + side + "a", steps: 0, qty: 1000, fills: [], done: false }));
  for (const o of book) {
    out("D", "11=" + o.id + "|38=1000|44=10|54=" + o.side + "|");
    o.done = !rnd(12);
    er(o, o.done ? "8" : "0", o.done ? 8 : 0);
  }
  const state = o => cum(o) >= o.qty ? 2 : cum(o) ? 1 : 0;
  for (let n = 5 + rnd(9); n--;) {
    const o = pick(book), left = o.qty - cum(o), act = rnd(12), traded = o.fills.filter(f => f.qty);
    if (o.done) continue;
    if (act < 5 && left > 0) {
      const f = { qty: Math.min(left, 100 * (1 + rnd(4))) };
      o.fills.push(f);
      f.id = er(o, "F", state(o), "32=" + f.qty + "|31=1" + rnd(3) + "|");
    } else if (act < 8 && traded.length) {
      const f = pick(traded), ref = "19=" + f.id + "|";
      f.qty = act === 5 ? 0 : Math.max(100, f.qty - 100);
      f.id = er(o, f.qty ? "G" : "H", state(o), ref + (f.qty ? "32=" + f.qty + "|31=10|" : ""));
    } else if (left > 0) {
      const cancel = act > 9, next = "O" + o.side + "abcdefghijklmnop"[++o.steps], ids = "11=" + next + "|41=" + o.id + "|";
      out(cancel ? "F" : "G", ids + "38=" + (o.qty + (cancel ? 0 : 500)) + "|44=1" + o.steps + "|54=" + o.side + "|");
      if (!rnd(3)) { back("9", ids + "39=" + state(o) + "|434=" + (cancel ? 1 : 2) + "|58=late|"); continue; }
      const orig = "41=" + o.id + "|";
      o.id = next;
      o.done = cancel;
      if (!cancel) o.qty += 500;
      er(o, cancel ? "4" : "5", cancel ? 4 : state(o), orig);
    }
  }
  return log;
}

for (const defects of [false, true]) {
  test("FIX 4.4, random orders " + (defects ? "with wrong CumQty: every warning survives" : "without defects: no warning"), () => {
    seed = 7;
    for (let n = 0; n < 900; n++) {
      const log = orders(defects), mode = ["lost", "resend all", "repeat"][n % 3], intact = read(log), damaged = damage(log, l => l.includes("|49=X|"), mode);
      if (!defects) assert.deepEqual(intact.rules, [], log.join("\n"));
      assert.deepEqual(read(damaged), intact, mode + "\n" + damaged.join("\n"));
    }
  });
}

test("34 starts again during the day, or the log spans two days: 122 still finds the place", () => {
  seed = 5;
  for (let n = 0; n < 600; n++) {
    const from = {}, whole = orders(false), cut = 2 + rnd(whole.length - 2);
    const log = whole.map((l, i) => {
      if (i < cut) return l;
      if (n % 2) return l.replace("|52=20261028", "|52=20261029");
      const sender = /\|49=(.)/.exec(l)[1], seq = +/\|34=(\d+)/.exec(l)[1];
      from[sender] ??= seq - 1;
      return l.replace(/\|34=\d+/, "|34=" + (seq - from[sender]));
    });
    const damaged = damage(log, l => l.includes("|49=X|"), "lost", "original");
    assert.deepEqual(read(damaged), read(log), damaged.join("\n"));
  }
});

for (const key of ["bcgd", "bcgd-day", "ttdt"]) {
  test("Server Sàn, sample " + key + " with lost and repeated messages", () => {
    seed = 3;
    const log = DEMOS.text(key).replace(/\x01/g, "|").split("\n").filter(l => l.includes("8=FIX")), intact = read(log, true);
    const venue = /\|49=([^|]+)/.exec(log.find(l => l.includes("|35=8|")))[1];
    for (let n = 0; n < 150; n++) {
      const mode = ["lost", "resend all", "repeat"][n % 3], damaged = damage(log, l => l.includes("|49=" + venue + "|") && /\|35=(8|s|AI|3)\|/.test(l), mode);
      assert.deepEqual(read(damaged, true), intact, mode + "\n" + damaged.join("\n"));
    }
  });
}
