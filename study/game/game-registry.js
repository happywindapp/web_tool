// Danh mục 11 môn và 12 trò chơi ôn tập kèm điều kiện dữ liệu.
const GameRegistry = (() => {
  const EXAMS = [
    { code: "CBTTCK", title: "Cơ bản về chứng khoán và TTCK", twoPart: false },
    { code: "PL-CK-TTCK", title: "Pháp luật về chứng khoán và TTCK", twoPart: false },
    { code: "MG-DT-CK", title: "Môi giới và Tư vấn đầu tư CK", twoPart: false },
    { code: "PT-DT-CK", title: "Phân tích và đầu tư chứng khoán", twoPart: false },
    { code: "QLQ", title: "Quản lý quỹ và tài sản", twoPart: false },
    { code: "PS", title: "Chứng khoán phái sinh và TTCK phái sinh", twoPart: false },
    { code: "PT-BC-TC-DN", title: "Phân tích Báo cáo tài chính doanh nghiệp", twoPart: false },
    { code: "TVTC-BLPHCK", title: "Tư vấn Tài chính và Bảo lãnh phát hành CK", twoPart: false },
    { code: "CCHN-MGCK", title: "Chứng chỉ hành nghề Môi giới CK", twoPart: false },
    { code: "CCHN-QLQ", title: "Chứng chỉ hành nghề Quản lý quỹ", twoPart: true },
    { code: "CCHN-PTTC", title: "Chứng chỉ hành nghề Phân tích tài chính", twoPart: true }
  ];

  const hasArr = a => Array.isArray(a) && a.length > 0;
  const hasSwimlane = d => Array.isArray(d?.models) && d.models.some(m => m && m.type === "swimlane" && hasArr(m.steps));
  const NEG_RE = /(?:^|[^\p{L}])(không đúng|sai|ngoại trừ|không phải)(?:$|[^\p{L}])/iu;
  const CAPS_KHONG = /(?:^|[^\p{L}])KHÔNG(?:$|[^\p{L}])/u;
  const hasPath4 = (nodes, edges) => {
    if (!hasArr(nodes) || nodes.length < 4) return false;
    if (!hasArr(edges)) return true;
    const byId = new Set(nodes.map(n => n?.id).filter(Boolean));
    const adj = new Map([...byId].map(id => [id, []]));
    const indeg = new Map([...byId].map(id => [id, 0]));
    for (const e of edges) {
      if (!e || !byId.has(e.from) || !byId.has(e.to) || e.from === e.to) continue;
      adj.get(e.from).push(e.to);
      indeg.set(e.to, indeg.get(e.to) + 1);
    }
    const starts = [...byId].filter(id => indeg.get(id) === 0);
    if (!starts.length) starts.push([...byId][0]);
    const vis = new Set();
    let found = false, visits = 0;
    const dfs = (u, len) => {
      if (found || ++visits > 2000) return;
      if (len >= 4) { found = true; return; }
      for (const v of adj.get(u)) {
        if (vis.has(v)) continue;
        vis.add(v); dfs(v, len + 1); vis.delete(v);
        if (found) return;
      }
    };
    for (const s of starts) { vis.add(s); dfs(s, 1); vis.delete(s); if (found) return true; }
    return false;
  };
  const normNumValue = v => String(v ?? "").replace(/\s+/g, "").toLowerCase();
  const countUniqueNumbers = d => new Set((d?.diagram?.numbers || []).map(x => normNumValue(x?.value)).filter(Boolean)).size;
  const cleanTermName = name => {
    const base = String(name ?? "").split("(")[0].trim();
    if (!base || /[&/+]|\svs\s/i.test(base)) return "";
    const words = base.split(/\s+/).filter(Boolean);
    return words.length >= 1 && words.length <= 5 ? base : "";
  };
  const extractTerms = d => {
    const out = [];
    for (const t of (d?.diagram?.trees || [])) {
      for (const b of (t?.branches || [])) {
        for (const it of (b?.items || [])) {
          if (!it || !it.name || !it.note) continue;
          const answer = cleanTermName(it.name);
          if (answer) out.push({ answer, fullName: String(it.name).trim(), note: String(it.note).trim(), topic: t.topic || t.label || "", branch: b.name || "" });
        }
      }
    }
    return out;
  };
  const countTerms = d => extractTerms(d).length;

  const GAMES = [
    {
      id: "diagram-fill", no: 1, title: "Lấp sơ đồ", phase: "06",
      file: "game-diagram-fill.js", deps: ["game-diagram-fill-logic.js"], source: "Sơ đồ",
      desc: "Kéo thả nhãn vào các ô bị che trong lưu đồ, cây kiến thức và sơ đồ tư duy.",
      needs: d => {
        const g = d?.diagram || {};
        return (hasArr(g.flowcharts) || hasArr(g.trees) || !!g.mindmap || hasArr(g.fishbones))
          ? true : "Môn chưa có dữ liệu sơ đồ";
      }
    },
    {
      id: "process-sequence", no: 2, title: "Xếp quy trình", phase: "06", daily: true,
      file: "game-process-sequence.js", deps: ["game-process-sequence-logic.js"], source: "Lưu đồ",
      desc: "Sắp xếp lại các bước bị xáo trộn theo đúng trình tự quy trình nghiệp vụ.",
      needs: d => {
        const fc = d?.diagram?.flowcharts || [];
        const hasFc = fc.some(f => hasArr(f?.edges) && hasPath4(f?.nodes, f?.edges));
        const sw = (d?.models || []).filter(m => m && m.type === "swimlane");
        const hasSw = sw.some(m => hasPath4(m.steps, m.edges));
        return (hasFc || hasSw) ? true : "Môn chưa có quy trình 4–8 bước phù hợp";
      }
    },
    {
      id: "swimlane-sort", no: 3, title: "Phân làn", phase: "07", daily: true,
      file: "game-swimlane-sort.js", source: "Swimlane",
      desc: "Kéo từng bước công việc vào đúng làn chủ thể thực hiện.",
      needs: d => (typeof GameSwimlaneActors !== "undefined" ? GameSwimlaneActors.hasEnoughCards(d) : hasSwimlane(d))
        ? true : "Môn chưa đủ thẻ chủ thể (cần ≥ 8)"
    },
    {
      id: "venn-three-baskets", no: 4, title: "Ba giỏ phân loại", phase: "07", daily: true,
      file: "game-venn-three-baskets.js", source: "Venn",
      desc: "Phân loại đặc điểm vào đúng giỏ Trái, Chung hoặc Phải.",
      needs: d => hasArr(d?.diagram?.venns) ? true : "Môn chưa có sơ đồ Venn"
    },
    {
      id: "true-false-sprint", no: 5, title: "Đúng/Sai tốc độ", phase: "06", daily: true,
      file: "game-true-false-sprint.js", source: "Ngân hàng đề",
      desc: "Phán đoán nhanh phương án ghép với câu hỏi là Đúng hay Sai.",
      needs: d => {
        const ok = (d?.bank || []).filter(q =>
          q && !q.fixed && Array.isArray(q.options) && q.options.length >= 2 &&
          !NEG_RE.test(String(q.q || "")) && !CAPS_KHONG.test(String(q.q || ""))
        );
        return ok.length >= 5 ? true : "Ngân hàng đề chưa đủ câu hỏi phù hợp (cần ≥ 5)";
      }
    },
    {
      id: "weak-topic-boss", no: 6, title: "Hạ boss chủ đề yếu", phase: "06",
      file: "game-weak-topic-boss.js", deps: ["game-mcq-card.js"], source: "Câu hay sai",
      desc: "Đánh bại boss tại chủ đề hay sai nhất bằng chuỗi câu trả lời đúng.",
      needs: d => hasArr(d?.bank) ? true : "Môn chưa có ngân hàng câu hỏi"
    },
    {
      id: "knowledge-tower", no: 7, title: "Leo tháp", phase: "07",
      file: "game-knowledge-tower.js", deps: ["game-mcq-card.js"], source: "Ngân hàng đề",
      desc: "Chinh phục 15 tầng câu hỏi tăng dần độ khó cùng 3 quyền trợ giúp.",
      needs: d => (d?.bank || []).length >= 15 ? true : "Ngân hàng đề cần ít nhất 15 câu hỏi"
    },
    {
      id: "problem-type-recognize", no: 8, title: "Nhận dạng dạng bài", phase: "07", daily: true,
      file: "game-problem-type-recognize.js", source: "Nhận dạng bài",
      desc: "Đọc dữ kiện đề cho và đề hỏi để chọn đúng dạng bài tập tính toán.",
      needs: d => (d?.recognize?.items || []).length >= 4 ? true : "Môn chưa đủ dạng bài tính toán (cần ≥ 4)"
    },
    {
      id: "quick-calc", no: 10, title: "Tính nhanh", phase: "08",
      file: "game-quick-calc.js", deps: ["../data/exam-calculator-engine.js", "game-quick-calc-logic.js"], source: "Bài tập chứng khoán",
      desc: "Giải nhanh bài tập số liệu sinh ngẫu nhiên và xem lời giải từng bước.",
      needs: d => (d?.recognize?.items || []).some(it => it && it.id)
        ? true : "Môn chưa có dạng bài tính toán liên kết Bài tập chứng khoán"
    },
    {
      id: "matrix-grid", no: 11, title: "Ô ma trận", phase: "08", daily: true,
      file: "game-matrix-grid.js", deps: ["game-matrix-grid-logic.js"], source: "Ma trận so sánh",
      desc: "Kéo thả nội dung vào đúng ô trong bảng ma trận so sánh.",
      needs: d => hasArr(d?.diagram?.matrices) ? true : "Môn chưa có dữ liệu ma trận so sánh"
    },
    {
      id: "number-flip-match", no: 12, title: "Lật thẻ con số", phase: "08", daily: true,
      file: "game-number-flip-match.js", deps: ["game-number-flip-match-logic.js"], source: "Con số cần nhớ",
      desc: "Lật thẻ ghép đúng các mốc tỷ lệ, thời hạn, tiền tệ với ý nghĩa.",
      needs: d => countUniqueNumbers(d) >= 4 ? true : "Môn chưa đủ con số cần nhớ khác nhau (cần ≥ 4)"
    },
    {
      id: "term-guess", no: 13, title: "Đoán thuật ngữ", phase: "08", daily: true,
      file: "game-term-guess.js", deps: ["game-term-guess-logic.js"], source: "Cây kiến thức",
      desc: "Đọc mô tả để đoán thuật ngữ chuyên ngành ngắn và mở dần chữ cái.",
      needs: d => countTerms(d) >= 5 ? true : "Môn chưa đủ thuật ngữ ngắn trong cây kiến thức (cần ≥ 5)"
    }
  ];

  function examMeta(code) {
    const e = EXAMS.find(x => x.code === code);
    if (!e) return null;
    const slug = e.code.toLowerCase();
    return { ...e, slug, wkey: "study." + slug + ".wrong", gkey: "study." + slug + ".game" };
  }

  function gameById(id) {
    return GAMES.find(g => g.id === id) || null;
  }

  function checkGame(game, data) {
    const res = game && typeof game.needs === "function" ? game.needs(data) : true;
    return res === true ? { ok: true, reason: "" } : { ok: false, reason: String(res || "Thiếu dữ liệu") };
  }

  return { EXAMS, GAMES, examMeta, gameById, checkGame, countTerms, normNumValue, countUniqueNumbers, cleanTermName, extractTerms };
})();
