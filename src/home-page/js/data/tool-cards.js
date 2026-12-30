// One entry per card: group, network label, extra search words (no accents), sample key, launch date of a new tool.
const TOOL_CARDS = {
  "vn-stock-price-board": { cat: "fin", net: "on", kw: "vn30 hose upcom etf co phieu stock trai phieu chung quyen phai sinh gia", demo: "banks" },
  "crypto-market-board": { cat: "fin", net: "on", kw: "bitcoin btc eth defi whale futures coin", demo: "majors" },
  "vietnamese-lunar-calendar": { cat: "util", net: "part", kw: "am lich duong lich can chi hoang dao tu vi sim phong thuy thoi tiet", demo: "tet" },
  "one-editor": { cat: "dev", net: "part", kw: "code text notepad editor soan thao preview diff translate pdf merge split compress sign gop tach nen ky log sql git history blame symbol definition template mau doi soat reconcile sinh du lieu trace latency p95 dashboard bieu do chart ghi chu lien ket backlink wiki api test postman openapi har execution plan sqlplan explain so schema alter phep cua toi javascript function script custom huong dan guide co gi moi", demo: "markdown" },
  "securities-exam-calculator": { cat: "fin", net: "off", kw: "giai bai tap khop lenh thi chung chi hanh nghe ato atc krx ky quy margin trai phieu dinh gia bang cong thuc formula luyen de trac nghiem drill lich on hom nay review", demo: "ato-hose" },
  "vn-securities-calculator": { cat: "fin", net: "off", kw: "phai sinh lai lo ky quy margin co phieu trai phieu tpcp tpdn tprl tin phieu t-bill wac fifo gdkhq vn30f vgb cw etf inav xirr repo phi thue doi chieu reconcile ho so trai phieu bond book giai nguoc goal seek do nhay sensitivity hang loat batch dieu chinh cw ky han nam giu d-bond danh muc portfolio pnl xuat excel ics tra nguoc", demo: "bond-tpcp-price", since: "2026-12-23" },
  "fix-message-parser": { cat: "dev", net: "off", kw: "fix 4.4 35=d 35=8 quickfix hnx tag message gop log nhieu nguon merge logs", demo: "bcgd" },
  "fin-message-workbench": { cat: "dev", net: "off", kw: "swift mt vsd mt543 mt545 mt598 mt903 mt913 csv fin iso15022 uat zip diff folder watch print markdown", demo: "bond-chain", since: "2026-12-22" },
  "data-workbench": { cat: "dev", net: "off", kw: "json xml html csv excel xlsx format validate convert diff log payload explode tach mang sql insert markdown pivot group by tong hop dung sai tolerance anonymize redact pii fake data schema", demo: "json" },
  "diagram-editor": { cat: "dev", net: "part", kw: "mermaid plantuml drawio draw.io dbml d2 structurizr uml erd flowchart paste ai autofix tu sua near loc quanh bang metadata database select schema diff so sanh alter script lint kiem tra data dictionary tu dien excel xlsx pdf vector html offline local file ctrl+s deployment dynamic boards", demo: "flowchart" },
};
const NET_LABELS = { off: "Offline", on: "Cần mạng", part: "Một phần cần mạng" };
