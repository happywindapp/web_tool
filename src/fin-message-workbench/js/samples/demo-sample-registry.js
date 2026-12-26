// Sample picker + ?demo=<key>: each sample belongs to one project tab; names are translated, contents are fixed fake data in English.
const FinDemos = (() => {
  const list = {
    "bond-chain": { tab: "bond", name: "Bond — xác nhận giao dịch → ACK → thanh toán (518 · 598.222 · 544 · 546)", make: () => BondSamples.chain() },
    "bond-broken": { tab: "bond", name: "Bond — điện lỗi (block 1, 16R/16S, telex, NAK, điện tab khác)", make: () => BondSamples.broken() },
    "bond-mismatch": { tab: "bond", mode: "reconcile", name: "Bond — lệch giá trị đối soát (544 sai số lượng so với 518)", make: () => BondSamples.mismatch() },
    "bond-diff": { tab: "bond", mode: "diff", name: "Bond — so sánh điện gửi đi ↔ bản echo VSD (598.222)", makePair: () => BondSamples.diff() },
    "carbon-chain": { tab: "carbon", name: "Carbon — mở tài khoản → ACK → xác nhận giao dịch → thanh toán (598.301 · 518 · 544)", make: () => CarbonSamples.chain() },
    "carbon-broken": { tab: "carbon", name: "Carbon — điện lỗi (Unicode thô, @, thiếu -}, điện tab khác)", make: () => CarbonSamples.broken() },
    "carbon-diff": { tab: "carbon", mode: "diff", name: "Carbon — so sánh 2 điện MT518 (gốc ↔ điều chỉnh giá)", makePair: () => CarbonSamples.diff() },
    "ccp-chain": { tab: "ccp", name: "CCP — nghĩa vụ ký quỹ → nộp → rút → từ chối (903 · 910 · 900 · 198)", make: () => CcpSamples.chain() },
    "ccp-broken": { tab: "ccp", name: "CCP — điện lỗi (thiếu block 2, chữ trước tag, NAK, block lặp)", make: () => CcpSamples.broken() },
    "ccp-diff": { tab: "ccp", mode: "diff", name: "CCP — so sánh MT910 (nộp ký quỹ) ↔ MT900 (rút ký quỹ)", makePair: () => CcpSamples.diff() },
    "ccp-margin-csv": { tab: "ccp", mode: "reconcile", name: "CCP — ký quỹ theo ngày kèm CSV (903 + CSV · 911 · 910 · 900 · 913)", make: () => CcpSamples.marginCsv().text, makeFiles: () => CcpSamples.marginCsv().files },
  };
  const cache = {}, pairCache = {}, filesCache = {};
  const has = key => Object.hasOwn(list, key);
  const pair = key => (has(key) && list[key].makePair ? (pairCache[key] ??= list[key].makePair()) : null);
  const files = key => (has(key) && list[key].makeFiles ? (filesCache[key] ??= list[key].makeFiles()) : []);
  const text = key => {
    if (!has(key)) return null;
    if (cache[key] === undefined) {
      const p = pair(key);
      cache[key] = p ? `${p.a}\n${p.b}` : list[key].make();
    }
    return cache[key];
  };
  const isSample = s => Object.keys(list).some(k => text(k) === s);
  const isDiffSample = (a, b) => Object.keys(list).some(k => { const p = pair(k); return p && p.a === a && p.b === b; });
  return {
    keys: Object.keys(list), has, text, pair, files, isSample, isDiffSample,
    mode: k => (has(k) && list[k].mode) || "read",
    name: k => list[k].name,
    tab: k => list[k].tab,
    forTab: tab => Object.keys(list).filter(k => list[k].tab === tab),
  };
})();
