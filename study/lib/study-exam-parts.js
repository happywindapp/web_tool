// Cấu hình phần thi theo môn, dùng chung cho trang đề và trang Ôn tập. Môn không có tên ở đây thi 1 phần 50 câu / 60 phút.
const StudyExamParts = (() => {
  const SINGLE = { all: { count: 50, minutes: 60 } };
  const LAW = { name: "Phần Luật", short: "Luật", prefix: "Luật", count: 50, minutes: 60 };
  const PRO = { name: "Phần Chuyên môn", short: "Chuyên môn", count: 50, minutes: 90 };
  const BY_CODE = {
    "CCHN-QLQ": { law: LAW, pro: PRO },
    "CCHN-PTTC": { law: LAW, pro: { ...PRO, mix: [{ name: "Chuyên môn – Lý thuyết", count: 30 }, { name: "Chuyên môn – Bài tập", prefix: "Bài tập", count: 20 }] } }
  };

  const list = code => Object.entries(BY_CODE[code] || SINGLE).map(([id, p]) => ({ id, ...p }));
  // Mục không có prefix nhận các chủ đề còn lại.
  const match = (items, topic) => items.find(x => x.prefix && topic.startsWith(x.prefix)) || items.find(x => !x.prefix);
  return { list, match };
})();
