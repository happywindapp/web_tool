// Phần lõi của trang đề (không DOM): bốc đề, danh sách câu sai, chấm và lưu bài.
const StudyExamCore = (() => {
  const DRILL_MAX = 50, PRACTICE_N = 20, PRACTICE_KEEP = 20, HMAX = 50, PASS = 5;
  const { qHash, isDue, bump } = StudyProgress;
  const { shuffle, orderOf } = StudyOptions, { match } = StudyExamParts;
  const rightCount = rec => rec.qs.filter((q, i) => rec.answers[i] === q.answer).length;
  const scoreOf = rec => Math.round(rightCount(rec) / rec.qs.length * 100) / 10;

  function create(code, bank = STUDY_DATA[code].bank) {
    const slug = code.toLowerCase(), KEY = `study.${slug}.exam`, HKEY = `study.${slug}.history`, WKEY = `study.${slug}.wrong`;
    const partList = StudyExamParts.list(code), multi = partList.length > 1, partById = id => partList.find(p => p.id === id);
    const groups = partList.flatMap(p => p.mix || [p]);
    const partOf = topic => match(partList, topic).id;
    const groupOf = topic => match(groups, topic);
    const keys = bank.map(qHash), keyMap = new Map(keys.map((k, i) => [k, i]));

    const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
    const history = () => { const h = read(HKEY); return Array.isArray(h) ? h : []; };
    const saveDraft = s => StudyProgress.saveDraft(KEY, s);
    // Tab khác có thể đang làm bài khác, chỉ xóa đúng bài của tab này.
    const clearDraft = s => { if (read(KEY)?.startAt === s.startAt) try { localStorage.removeItem(KEY); } catch { /* bị chặn */ } };
    function loadDraft() {
      const v = read(KEY);
      if (!v || !Array.isArray(v.ids) || !Array.isArray(v.order) || !v.ids.every((id, i) => bank[id] && bank[id].options.length === v.order[i].length)) return null;
      v.flags ||= v.ids.map(() => false);
      v.unsure ||= v.ids.map(() => false);
      v.struck ||= v.ids.map(() => []);
      v.notes ||= v.ids.map(() => "");
      v.timeSpent ||= v.ids.map(() => 0);
      if (multi && v.mode !== "drill" && v.mode !== "practice" && v.mode !== "custom") v.part = (partById(v.part) || partList[0]).id;
      return v;
    }

    // Ngân hàng đề đã đổi nên bài dở không mở lại được: gỡ đi để trang Ôn tập thôi gợi ý "Làm tiếp".
    function dropBrokenDraft() {
      if (read(KEY) === null || loadDraft()) return false;
      try { localStorage.removeItem(KEY); } catch { /* bị chặn */ }
      return true;
    }

    const saveWrong = map => StudyProgress.saveWrongMap(WKEY, map);
    const clearWrong = () => StudyProgress.clearWrongMap(WKEY);
    function loadWrong() {
      const existing = StudyProgress.readWrongMap(WKEY);
      if (existing !== null) return existing;
      const h = history();
      if (!h.length) return {};
      const map = Object.fromEntries(Object.entries(StudyProgress.deriveWrongMap(h)).filter(([k]) => keyMap.has(k)));
      saveWrong(map);
      return map;
    }

    function wrongIds(map = loadWrong(), scope = "all") {
      return Object.entries(map)
        .filter(([k, v]) => keyMap.has(k) && v && Number(v.miss) > 0 && (scope === "all" || partOf(bank[keyMap.get(k)].topic) === scope))
        .sort((a, b) => (isDue(b[1]) - isDue(a[1])) || (Boolean(a[1].unsure) - Boolean(b[1].unsure)) || (b[1].miss - a[1].miss) || ((a[1].streak || 0) - (b[1].streak || 0)) || ((b[1].lastAt || 0) - (a[1].lastAt || 0)))
        .map(([k]) => keyMap.get(k));
    }
    const dueIds = (ids, map) => ids.filter(id => isDue(map[keys[id]]));

    function recordWrong(id) {
      const map = loadWrong(), ts = Date.now();
      bump(map, keys[id], false, ts);
      saveWrong(map);
      if (typeof StudyCrossSync !== "undefined") StudyCrossSync.propagate(WKEY, [{ k: keys[id], ok: false }], ts);
      return map;
    }

    function updateWrong(rec) {
      const map = loadWrong(), ts = rec.endedAt || Date.now(), srs = StudyProgress.readSrs(WKEY), syncItems = [];
      let cleared = 0;
      for (let i = 0; i < rec.qs.length; i++) {
        const q = rec.qs[i], k = qHash(q);
        if (rec.mode === "practice" && rec.answers[i] == null) continue;
        const ok = rec.answers[i] != null && rec.answers[i] === q.answer, unsure = ok && Boolean(rec.unsure?.[i]);
        if (!keyMap.has(k)) continue;
        syncItems.push({ k, ok, unsure });
        if (unsure && !map[k] && srs[k]) StudyProgress.answerReinforce(WKEY, k, true, ts, true);
        else if (bump(map, k, ok, ts, unsure)) cleared++;
      }
      saveWrong(map);
      if (typeof StudyCrossSync !== "undefined") StudyCrossSync.propagate(WKEY, syncItems, ts);
      const ids = wrongIds(map);
      return { cleared, remaining: ids.length, waiting: ids.filter(id => !isDue(map[keys[id]], ts)).length };
    }

    function draft(mode, extra, ids, ms) {
      return { mode, ...extra, ids, order: ids.map(id => orderOf(bank[id])), answers: ids.map(() => null), flags: ids.map(() => false), unsure: ids.map(() => false), struck: ids.map(() => []), notes: ids.map(() => ""), timeSpent: ids.map(() => 0), cur: 0, startAt: Date.now(), endAt: Date.now() + ms };
    }

    function seenDays() {
      const { seen } = StudySeen.load();
      return id => keys[id] in seen ? StudySeen.lastDay(seen[keys[id]]) : undefined;
    }

    const pool = (list, x) => [...bank.keys()].filter(id => match(list, bank[id].topic) === x);
    function newExam(partId, preferNew = false) {
      const part = partById(partId), { count, minutes, mix } = part;
      const opts = { topicOf: id => bank[id].topic, seenDay: preferNew ? seenDays() : null, preferNew };
      const ids = mix ? shuffle(mix.flatMap(m => StudyPicker.exam(pool(groups, m), m.count, opts))) : StudyPicker.exam(pool(partList, part), count, opts);
      return draft("exam", multi ? { part: partId } : {}, ids, minutes * 60000);
    }

    // Chọn câu cho lượt ôn câu sai: ưu tiên câu đến hạn, không có thì lấy mọi câu trong danh sách.
    function drillPick(scope) {
      const map = loadWrong(), all = wrongIds(map, scope), due = dueIds(all, map);
      return { ids: (due.length ? due : all).slice(0, DRILL_MAX), due: due.length };
    }
    const newDrill = (scope, ids) => draft("drill", multi ? { part: scope } : {}, ids, Math.max(5, Math.ceil(ids.length * 1.2)) * 60000);

    function newPractice(topic) {
      const map = loadWrong(), due = new Set(dueIds(wrongIds(map), map));
      const ids = StudyPicker.practice([...bank.keys()].filter(id => !topic || bank[id].topic === topic), PRACTICE_N, { isDue: id => due.has(id), seenDay: seenDays() });
      return ids.length ? draft("practice", { topic }, ids, 864e5) : null;
    }

    function newCustom(ids, { mode = "custom", minutes = 30, label = "", custom = null } = {}) {
      if (!Array.isArray(ids) || !ids.length) return null;
      const ms = mode === "practice" ? 864e5 : Math.max(5, Number(minutes) || 30) * 60000;
      return draft(mode, { topic: label, ...(custom ? { custom } : {}) }, ids, ms);
    }

    // Kết quả lưu bản chụp nội dung câu hỏi để xem lại đúng như lúc thi dù ngân hàng đề thay đổi sau này.
    function submit(s) {
      const sent = history().find(r => r.startAt === s.startAt);
      if (sent) { clearDraft(s); return { rec: sent, saved: true, duplicate: true }; }
      const rec = { mode: s.mode || "exam", topic: s.topic, part: s.part, ...(s.custom ? { custom: s.custom } : {}), startAt: s.startAt, endedAt: s.pausedLeft != null ? Date.now() : Math.min(Date.now(), s.endAt), order: s.order, answers: s.answers, unsure: s.unsure.some((u, i) => u && s.answers[i] != null) ? s.unsure : undefined,
        timeSpent: Array.isArray(s.timeSpent) && s.timeSpent.some(t => t > 0) ? s.timeSpent.map(t => Math.round(t)) : undefined,
        qs: s.ids.map(id => { const { topic, q, options, answer, explain } = bank[id]; return { topic, q, options, answer, explain }; }) };
      const drillInfo = updateWrong(rec);
      if (rec.mode !== "exam") rec.drillSummary = drillInfo;
      StudySeen.record(s.ids.flatMap((id, i) => s.answers[i] == null ? [] : { k: keys[id], ok: s.answers[i] === bank[id].answer, unsure: s.unsure[i] }), rec.endedAt);
      // Ghi nhật ký trước lịch sử: trang Ôn tập mở ở tab khác bù số liệu từ lịch sử nên ghi sau sẽ bị đếm 2 lần.
      StudyActivity.recordExam(rec, scoreOf(rec));
      let ne = 0, np = 0;
      const saved = StudyProgress.saveHistory(HKEY, [rec, ...history()].filter(r => (r.mode === "practice" || r.mode === "custom") ? ++np <= PRACTICE_KEEP : ++ne <= HMAX));
      clearDraft(s);
      return { rec, saved };
    }

    // Tìm theo giờ làm bài vì tab khác có thể vừa thêm kết quả; gỡ khỏi lịch sử trước rồi mới trừ nhật ký ngày.
    function removeRecord(rec) {
      const all = history(), at = all.findIndex(x => x.startAt === rec.startAt && x.endedAt === rec.endedAt);
      if (at < 0) return;
      all.splice(at, 1);
      try { localStorage.setItem(HKEY, JSON.stringify(all)); } catch { return; }
      StudyActivity.recordExam(rec, scoreOf(rec), true);
    }

    const hydrate = rec => StudyProgress.hydrateRecord(rec, k => bank[keyMap.get(k)]);

    return { code, slug, bank, keys, partList, partById, multi, groups, groupOf, history, saveDraft, loadDraft, dropBrokenDraft, loadWrong, clearWrong, wrongIds, dueIds, recordWrong, newExam, drillPick, newDrill, newPractice, newCustom, submit, removeRecord, hydrate };
  }

  return { create, PASS, rightCount, scoreOf };
})();
