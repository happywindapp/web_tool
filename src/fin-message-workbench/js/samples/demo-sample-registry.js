// Sample picker + ?demo=<key>: each sample belongs to one project tab; names are translated, contents are fixed fake data in English.
const FinDemos = (() => {
  const list = {
    "bond-chain": { tab: "bond", name: "Bond — xác nhận giao dịch → ACK → thanh toán (518 · 598.222 · 544 · 546)", make: () => BondSamples.chain() },
    "bond-broken": { tab: "bond", name: "Bond — điện lỗi (block 1, 16R/16S, telex, NAK, điện tab khác)", make: () => BondSamples.broken() },
    "carbon-chain": { tab: "carbon", name: "Carbon — mở tài khoản → ACK → xác nhận giao dịch → thanh toán (598.301 · 518 · 544)", make: () => CarbonSamples.chain() },
    "carbon-broken": { tab: "carbon", name: "Carbon — điện lỗi (Unicode thô, @, thiếu -}, điện tab khác)", make: () => CarbonSamples.broken() },
    "ccp-chain": { tab: "ccp", name: "CCP — nghĩa vụ ký quỹ → nộp → rút → từ chối (903 · 910 · 900 · 198)", make: () => CcpSamples.chain() },
    "ccp-broken": { tab: "ccp", name: "CCP — điện lỗi (thiếu block 2, chữ trước tag, NAK, block lặp)", make: () => CcpSamples.broken() },
  };
  const cache = {};
  const has = key => Object.hasOwn(list, key);
  const text = key => has(key) ? cache[key] ??= list[key].make() : null;
  const isSample = s => Object.keys(list).some(k => text(k) === s);
  return { keys: Object.keys(list), has, text, isSample, name: k => list[k].name, tab: k => list[k].tab, forTab: tab => Object.keys(list).filter(k => list[k].tab === tab) };
})();
