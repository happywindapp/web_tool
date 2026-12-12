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
  const countTerms = d => (d?.diagram?.trees || []).reduce((n, t) =>
    n + (t?.branches || []).reduce((m, b) =>
      m + (b?.items || []).filter(it => it && it.name && it.note && it.name.trim().split(/\s+/).length <= 5).length, 0), 0);

  const GAMES = [
    {
      id: "diagram-fill", no: 1, title: "Lấp sơ đồ", phase: "06", file: null, source: "Sơ đồ",
      desc: "Kéo thả nhãn vào các ô bị che trong lưu đồ, cây kiến thức và sơ đồ tư duy.",
      needs: d => {
        const g = d?.diagram || {};
        return (hasArr(g.flowcharts) || hasArr(g.trees) || !!g.mindmap || hasArr(g.fishbones))
          ? true : "Môn chưa có dữ liệu sơ đồ";
      }
    },
    {
      id: "process-sequence", no: 2, title: "Xếp quy trình", phase: "06", file: null, source: "Lưu đồ",
      desc: "Sắp xếp lại các bước bị xáo trộn theo đúng trình tự quy trình nghiệp vụ.",
      needs: d => {
        const fc = d?.diagram?.flowcharts || [];
        const hasFc = fc.some(f => hasArr(f?.edges) && hasArr(f?.nodes));
        return (hasFc || hasSwimlane(d)) ? true : "Môn chưa có lưu đồ hoặc quy trình nhiều bước";
      }
    },
    {
      id: "swimlane-sort", no: 3, title: "Phân làn", phase: "07", file: null, source: "Swimlane",
      desc: "Kéo từng bước công việc vào đúng làn chủ thể thực hiện.",
      needs: d => hasSwimlane(d) ? true : "Môn chưa có sơ đồ Swimlane"
    },
    {
      id: "venn-three-baskets", no: 4, title: "Ba giỏ phân loại", phase: "07", file: null, source: "Venn",
      desc: "Phân loại đặc điểm vào đúng giỏ Trái, Chung hoặc Phải.",
      needs: d => hasArr(d?.diagram?.venns) ? true : "Môn chưa có sơ đồ Venn"
    },
    {
      id: "true-false-sprint", no: 5, title: "Đúng/Sai tốc độ", phase: "06", file: null, source: "Ngân hàng đề",
      desc: "Phán đoán nhanh phương án ghép với câu hỏi là Đúng hay Sai.",
      needs: d => {
        const ok = (d?.bank || []).filter(q => q && !q.fixed && Array.isArray(q.options) && q.options.length >= 2);
        return ok.length >= 5 ? true : "Ngân hàng đề chưa đủ câu hỏi phù hợp (cần ≥ 5)";
      }
    },
    {
      id: "weak-topic-boss", no: 6, title: "Hạ boss chủ đề yếu", phase: "06", file: null, source: "Câu hay sai",
      desc: "Đánh bại boss tại chủ đề hay sai nhất bằng chuỗi câu trả lời đúng.",
      needs: d => hasArr(d?.bank) ? true : "Môn chưa có ngân hàng câu hỏi"
    },
    {
      id: "knowledge-tower", no: 7, title: "Leo tháp", phase: "07", file: null, source: "Ngân hàng đề",
      desc: "Chinh phục 15 tầng câu hỏi tăng dần độ khó cùng 3 quyền trợ giúp.",
      needs: d => (d?.bank || []).length >= 15 ? true : "Ngân hàng đề cần ít nhất 15 câu hỏi"
    },
    {
      id: "problem-type-recognize", no: 8, title: "Nhận dạng dạng bài", phase: "07", file: null, source: "Nhận dạng bài",
      desc: "Đọc dữ kiện đề cho và đề hỏi để chọn đúng dạng bài tập tính toán.",
      needs: d => (d?.recognize?.items || []).length >= 4 ? true : "Môn chưa đủ dạng bài tính toán (cần ≥ 4)"
    },
    {
      id: "quick-calc", no: 10, title: "Tính nhanh", phase: "08", file: null, source: "Máy tính bài tập",
      desc: "Giải nhanh bài tập số liệu sinh ngẫu nhiên và xem lời giải từng bước.",
      needs: d => (d?.recognize?.items || []).some(it => it && it.id)
        ? true : "Môn chưa có dạng bài tính toán liên kết Máy tính bài tập"
    },
    {
      id: "matrix-grid", no: 11, title: "Ô ma trận", phase: "08", file: null, source: "Ma trận so sánh",
      desc: "Kéo thả nội dung vào đúng ô trong bảng ma trận so sánh.",
      needs: d => hasArr(d?.diagram?.matrices) ? true : "Môn chưa có dữ liệu ma trận so sánh"
    },
    {
      id: "number-flip-match", no: 12, title: "Lật thẻ con số", phase: "08", file: null, source: "Con số cần nhớ",
      desc: "Lật thẻ ghép đúng các mốc tỷ lệ, thời hạn, tiền tệ với ý nghĩa.",
      needs: d => (d?.diagram?.numbers || []).length >= 4 ? true : "Môn chưa đủ con số cần nhớ (cần ≥ 4)"
    },
    {
      id: "term-guess", no: 13, title: "Đoán thuật ngữ", phase: "08", file: null, source: "Cây kiến thức",
      desc: "Đọc mô tả để đoán thuật ngữ chuyên ngành ngắn và mở dần chữ cái.",
      needs: d => countTerms(d) >= 3 ? true : "Môn chưa đủ thuật ngữ ngắn trong cây kiến thức (cần ≥ 3)"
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

  return { EXAMS, GAMES, examMeta, gameById, checkGame, countTerms };
})();
