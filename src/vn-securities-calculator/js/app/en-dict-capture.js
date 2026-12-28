// Captures Vietnamese -> English dictionary entries added via I18n.add so BatchRun can match both languages regardless of active UI locale.
const SecEnDict = (() => {
  const map = new Map();
  if (typeof I18n !== "undefined" && typeof I18n.add === "function") {
    const orig = I18n.add;
    I18n.add = dict => {
      if (dict && typeof dict === "object") {
        for (const [k, v] of Object.entries(dict)) map.set(k, v);
      }
      return orig(dict);
    };
  }
  return { get: vi => map.get(vi) || vi, has: vi => map.has(vi) };
})();
