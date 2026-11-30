// Exchange price rules (prices in VND): tick size by exchange / price band, ceiling/floor rounded toward the reference price.
const PriceRule = (() => {
  const BAND = { HOSE: 0.07, HNX: 0.1, UPCOM: 0.15 };
  const FIRST_DAY = { HOSE: 0.2, HNX: 0.3, UPCOM: 0.4 };

  // HOSE stocks / closed-end funds: < 10.000 → 10; < 50.000 → 50; else 100. HNX, UPCoM: 100. ETF / CW on HOSE: 10.
  function tick(p, exch = "HOSE", kind = "stock") {
    if (exch !== "HOSE") return 100;
    if (kind === "etf") return 10;
    return p < 10000 ? 10 : p < 50000 ? 50 : 100;
  }
  const EPS = 1e-7;
  const down = (x, t) => Math.floor(x / t + EPS) * t;
  const up = (x, t) => Math.ceil(x / t - EPS) * t;
  const onTick = (p, exch, kind) => Math.abs(p / tick(p, exch, kind) - Math.round(p / tick(p, exch, kind))) < 1e-6;

  // Ceiling rounds down, floor rounds up, each with the tick of its own price band; never collapses onto the reference.
  function limits(ref, exch = "HOSE", firstDay = false, kind = "stock", band) {
    const b = band ?? (firstDay ? FIRST_DAY : BAND)[exch];
    const rawC = ref * (1 + b), rawF = ref * (1 - b);
    let ceil = down(rawC, tick(rawC, exch, kind)), floor = up(rawF, tick(rawF, exch, kind));
    if (ceil <= ref) ceil = ref + tick(ref, exch, kind);
    if (floor >= ref) floor = Math.max(ref - tick(ref, exch, kind), tick(0, exch, kind));
    return { b, rawC, rawF, ceil, floor };
  }

  return { BAND, FIRST_DAY, tick, limits, onTick, down, up };
})();
