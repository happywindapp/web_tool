// Phase 25 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-25-demos.js).
(() => {
  const LIST = {
    "api-studio": "API Test Studio: 3 request, so UAT ⇄ Production từ 2 HAR",
    "api-postman": "API Test Studio: nhập Postman Collection (script bị bỏ, token thành biến)",
    "api-studio-broken": "API Test Studio có lỗi: thiếu biến, JSON hỏng, schema hỏng, không có thời gian",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
