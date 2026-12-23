// Multi-chain wallet lookup (EVM across Ethereum / Base / Arbitrum / BSC + Solana) via CORS-open public RPCs & explorers.
const MultiWallet = (() => {
  const EVM_RX = /^0x[0-9a-fA-F]{40}$/;
  const SOL_RX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const EVM_CHAINS = [
    { id: "eth", name: "Ethereum", sym: "ETH", rpc: "https://ethereum-rpc.publicnode.com", exp: "https://etherscan.io/address/" },
    { id: "base", name: "Base", sym: "ETH", rpc: "https://base-rpc.publicnode.com", exp: "https://basescan.org/address/" },
    { id: "arb", name: "Arbitrum", sym: "ETH", rpc: "https://arbitrum-one-rpc.publicnode.com", exp: "https://arbiscan.io/address/" },
    { id: "bsc", name: "BNB Chain", sym: "BNB", rpc: "https://bsc-rpc.publicnode.com", exp: "https://bscscan.com/address/" },
  ];
  const SOL_RPC = "https://solana-rpc.publicnode.com";
  const ETHPLORER = a => `https://api.ethplorer.io/getAddressInfo/${a}?apiKey=freekey`;
  const ROUTESCAN = a => `https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api?module=account&action=txlist&address=${a}&page=1&offset=20&sort=desc`;

  function detect(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;
    if (EVM_RX.test(s)) return { chain: "evm", addr: s };
    const btc = typeof BtcFlow !== "undefined" ? BtcFlow.normalize(s) : "";
    if (btc) return { chain: "btc", addr: btc };
    if (SOL_RX.test(s) && s.length >= 32) return { chain: "sol", addr: s };
    return null;
  }

  async function rpc(url, method, params) {
    const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ctrl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (j.error) throw new Error(j.error.message || "RPC error");
      return j.result;
    } finally { clearTimeout(tm); }
  }

  const hexToNum = (hex, dec = 18) => {
    try { return Number(BigInt(hex || "0x0")) / 10 ** dec; } catch { return 0; }
  };

  async function lookupEvm(addr) {
    const [bals, ethp, txs] = await Promise.all([
      Promise.all(EVM_CHAINS.map(c => rpc(c.rpc, "eth_getBalance", [addr, "latest"]).then(h => ({ ...c, bal: hexToNum(h, 18) })).catch(() => ({ ...c, bal: null })))),
      Http.json(ETHPLORER(addr), { ttl: 60e3, timeout: 12000 }).catch(() => null),
      Http.json(ROUTESCAN(addr), { ttl: 60e3, timeout: 12000 }).catch(() => null),
    ]);
    const tokens = [];
    if (ethp && Array.isArray(ethp.tokens)) {
      for (const t of ethp.tokens) {
        const info = t.tokenInfo || {}, dec = +info.decimals || 0, bal = +(t.balance || 0) / 10 ** dec;
        const rate = info.price && info.price.rate > 0 ? +info.price.rate : null;
        if (bal > 0) tokens.push({ sym: String(info.symbol || "?").slice(0, 16), name: String(info.name || ""), bal, rate, usd: rate ? bal * rate : null });
      }
      tokens.sort((a, b) => (b.usd || 0) - (a.usd || 0));
    }
    const txList = txs && txs.status === "1" && Array.isArray(txs.result) ? txs.result.map(x => ({
      hash: x.hash, time: +x.timeStamp * 1000, from: x.from, to: x.to, val: +(x.value || 0) / 1e18, ok: x.isError !== "1"
    })) : [];
    return { chain: "evm", addr, chains: bals, tokens: tokens.slice(0, 30), txCount: ethp && ethp.countTxs || txList.length, txs: txList };
  }

  async function lookupSol(addr) {
    const [bal, sigs] = await Promise.all([
      rpc(SOL_RPC, "getBalance", [addr]),
      rpc(SOL_RPC, "getSignaturesForAddress", [addr, { limit: 20 }]).catch(() => []),
    ]);
    const sol = (bal && bal.value ? +bal.value : 0) / 1e9;
    const txs = (Array.isArray(sigs) ? sigs : []).map(s => ({ sig: s.signature, time: (s.blockTime || 0) * 1000, slot: s.slot, ok: !s.err }));
    return { chain: "sol", addr, sol, txs };
  }

  return { detect, lookupEvm, lookupSol, EVM_CHAINS };
})();
