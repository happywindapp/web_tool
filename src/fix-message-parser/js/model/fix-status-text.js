const FixStatus = (() => {
  const NUM = /^-?(\d+\.?\d*|\.\d+)$/;
  const num = v => v && NUM.test(v) ? Number(v) : null;

  function text(dict, m, tag) {
    const value = m.get(tag);
    if (!value) return "";
    return (dict.dialect === "venue" && FixKnow.venueValue(m, tag, value)) || FixDict.meaning(dict, tag, value) || value;
  }

  function isFill(dict, m) {
    return m.type === "8" && num(m.get("32")) > 0 &&
      (dict.dialect === "venue" ? m.get("150") === "3" : ["1", "2", "F"].includes(m.get("150")));
  }

  return { text, isFill, num };
})();
