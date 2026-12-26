const FixDoctor = (() => {
  const low = /too\s+low\b.*?\bexpecting\s*[:=]?\s*(\d+).*?\breceived\s*[:=]?\s*(\d+)/i;
  const side = () => ({ gaps: [], long: [], beats: 0, tests: new Map(), resends: new Map(), logons: [], sent: [], cursor: 0 });
  function check({ msgs, copyOf = FixCopies.find(msgs), dict, latency = FixLatency.pair(msgs, { dict, copyOf }),
    events = FixSession.diagnose(msgs).events }) {
    const directions = new Map(), findings = [], notChecked = [], groups = new Map();
    const venue = dict.dialect === "venue" && FixVenue.idOf(msgs);
    let end = -Infinity, has369 = false, missing = false, incomplete = false;
    function add(code, i, tag, key, params = {}) {
      const m = msgs[i], direction = [m.get("49"), m.get("56")].join(" → ");
      const id = code + "|" + direction;
      if (!groups.has(id)) {
        const row = { code, direction, i, issues: [] };
        groups.set(id, row);
        findings.push(row);
      }
      groups.get(id).issues.push({ code, i, tag, key, params, level: "warn" });
    }
    function trackPeer(s, peer, m, t, i) {
      const k = +m.get("369");
      if (!/^\d+$/.test(m.get("369"))) return;
      has369 = true;
      if (s.k !== k) Object.assign(s, { k, start: t, count: 0, reported: false });
      s.count++;
      while (peer.cursor < peer.sent.length && peer.sent[peer.cursor].t <= t - 5000) {
        peer.latest = peer.sent[peer.cursor++].seq;
      }
      if (!s.reported && s.count >= 3 && t - s.start >= 60000 && peer.latest > k) {
        add("peer-not-processing", i, "369", "369 vẫn là {k} sau {n} message trong {seconds} giây. Đã gửi đến số {seq}.",
          { k, n: s.count, seconds: (t - s.start) / 1000, seq: peer.latest });
        s.reported = true;
      }
    }
    msgs.forEach((m, i) => {
      if (copyOf[i] >= 0) return;
      const from = m.get("49"), to = m.get("56"), type = m.type;
      const t = latency.times ? latency.times[i] : FixTime.ms(m.get("52"));
      if (t !== null) end = Math.max(end, t);
      if (!from || !to) { missing = true; return; }
      const dir = from + " → " + to, reverse = to + " → " + from;
      if (!directions.has(dir)) directions.set(dir, side());
      if (!directions.has(reverse)) directions.set(reverse, side());
      const s = directions.get(dir), peer = directions.get(reverse);
      s.active = true;
      if (type === "A" && +m.get("108") > 0) s.hb = +m.get("108");
      if (type === "0") {
        s.beats++;
        peer.tests.delete(m.get("112"));
      }
      if (t === null || !m.get("34")) incomplete = true;
      if (t !== null && s.prev != null && t >= s.prev) {
        const gap = t - s.prev;
        s.gaps.push(gap);
        if (s.hb && gap > 2400 * s.hb) s.long.push({ i, seconds: gap / 1000, from: s.last, to: m.get("52") });
      }
      s.prev = t;
      s.last = m.get("52");
      if (type === "5") {
        s.prev = peer.prev = null;
        const text = m.get("58") || "", match = low.exec(text);
        if (match) add("seq-too-low", i, "58", "Bên kia chờ {a}, ta gửi {b}.", { a: match[1], b: match[2] });
        else if (text) notChecked.push({ i, direction: dir, key: "Không xác định được nguyên nhân Logout #{n}. Tag 58 ghi “{text}”.", params: { n: i + 1, text } });
        else notChecked.push({ direction: dir, key: "Không kiểm được lý do Logout vì thiếu 58." });
      }
      if (type === "A" || type === "5") {
        if (peer.logons.length) peer.logons = [];
        else if (type === "A") s.logons.push({ i, t });
      }
      if (type === "4") peer.resends.clear();
      if (m.get("43") === "Y") peer.resends.delete(m.get("34"));
      if (type === "1" || type === "2") {
        const map = type === "1" ? s.tests : s.resends, id = m.get(type === "1" ? "112" : "7");
        if (!id) notChecked.push({ direction: dir, key: "Không đối chiếu được yêu cầu #{n} vì thiếu 112 hoặc 7.", params: { n: i + 1 } });
        else {
          if (!map.has(id)) map.set(id, []);
          map.get(id).push({ i, t, id });
        }
      }
      if (dict.dialect === "venue" && t !== null) {
        if (type === "A" && m.get("141") === "Y") Object.assign(s, { sent: [], cursor: 0, latest: null });
        if (m.get("43") !== "Y" && +m.get("34") > 0) s.sent.push({ t, seq: +m.get("34") });
        if (!venue || from === venue) trackPeer(s, peer, m, t, i);
      }
    });
    for (const [direction, s] of directions) {
      if (!s.active) continue;
      const skip = key => notChecked.push({ direction, key });
      const gaps = s.gaps.sort((a, b) => a - b), mid = Math.floor(gaps.length / 2);
      const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
      if (s.beats < 3) skip("Không kiểm im lặng vì log có dưới 3 heartbeat.");
      else if (!s.hb) skip("Không kiểm im lặng vì thiếu HeartBtInt (108) hợp lệ.");
      else if (!(median <= 1500 * s.hb)) skip("Không kiểm im lặng vì không đủ khoảng đo hoặc trung vị vượt 1,5 × 108.");
      else for (const p of s.long) add("silence", p.i, "52", "Im lặng {seconds} giây từ {from} đến {to} UTC.", p);
      let cut = false;
      function open({ i, t, id }, code, tag, key) {
        if (t === null || end - t < 10000) cut = true;
        else add(code, i, tag, key, { id, n: i + 1 });
      }
      for (const list of s.tests.values()) for (const r of list)
        open(r, "test-request-open", "112", "Không có heartbeat trả lời 112={id}.");
      for (const list of s.resends.values()) for (const r of list)
        open(r, "resend-open", "7", "Chưa thấy SequenceReset hoặc gửi lại từ số {id}.");
      for (const r of s.logons) open(r, "logon-open", "35", "Logon #{n} chưa nhận được Logon hoặc Logout.");
      if (cut) skip("Không kết luận yêu cầu chưa được trả lời vì thiếu giờ hoặc còn dưới 10 giây cuối log.");
    }
    for (const e of events) if (e.code === "seq-reset") add(e.code, e.i, e.tag, e.key, e.params);
    for (const p of latency.negative) if (p.ms >= 1000)
      add("clock-skew", p.response, "52", "Phản hồi sớm hơn yêu cầu #{n} ít nhất {ms} ms.", { n: p.request + 1, ms: p.ms });
    if (!latency.skewed && !latency.pairs.length) notChecked.push({ key: "Không kiểm lệch đồng hồ vì không ghép được yêu cầu và phản hồi có giờ gửi." });
    if (!has369) notChecked.push({ key: "Không kiểm tiến độ xử lý vì cần Server Sàn và tag 369 hợp lệ." });
    if (missing) notChecked.push({ key: "Bỏ qua message thiếu 49 hoặc 56 vì không xác định được chiều gửi." });
    if (incomplete) notChecked.push({ key: "Thiếu 34 hoặc 52 nên không kiểm đầy đủ số thứ tự và thời gian." });
    for (const row of findings) {
      row.issues.sort((a, b) => a.i - b.i);
      row.i = row.issues[0].i;
      if (row.code === "seq-too-low" && row.issues.length >= 2) {
        row.code = "logon-loop";
        for (const issue of row.issues) issue.code = row.code;
      }
    }
    return { findings: findings.sort((a, b) => a.i - b.i), notChecked };
  }
  return { check };
})();
