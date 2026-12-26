function orderLifecycleErrors() {
  const lines = [];
  let sent = 0, received = 0;
  function add(type, id, fields, mismatch = false) {
    const er = type === "8", time = "20261028-03:00:" + String(lines.length).padStart(2, "0");
    lines.push(FixCodec.build([["35", type], ["34", er ? ++received : ++sent], ["49", er ? "EXCH" : "BROKER01"],
      ["52", time], ["56", er ? "BROKER01" : "EXCH"], ["11", id], ["54", mismatch ? 2 : 1],
      ["55", mismatch ? "BETA" : "ACME"], ["60", time], ...fields]));
  }
  const order = (id, prev) => add(prev ? "G" : "D", id, [["38", prev ? 120 : 100], ["40", 2], ["44", 10], ...(prev ? [["41", prev]] : [])]);
  function report(id, status, cum, last, execId, prev) {
    add("8", id, [["37", "EX-" + (prev || id)], ["17", execId || "E-" + received], ["150", last ? "F" : status],
      ["39", status === 5 ? 1 : status], ["14", cum], ["151", [2, 4].includes(status) ? 0 : (prev ? 120 : 100) - cum], ["6", cum ? 10 : 0],
      ...(last ? [["31", 10], ["32", last]] : []), ...(prev && !last ? [["41", prev], ["38", 120]] : [])], id === "MISMATCH");
  }
  order("DUP");
  report("DUP", 1, 40, 40, "FILL-1");
  report("DUP", 1, 60, 20, "FILL-1");
  order("JUMP");
  report("JUMP", 0, 0);
  report("JUMP", 1, 60, 20);
  order("DOWN");
  report("DOWN", 1, 50, 50);
  report("DOWN", 1, 30, 10);
  order("OVER");
  report("OVER", 2, 110, 110);
  order("LATE");
  report("LATE", 4, 0);
  report("LATE", 1, 10, 10);
  order("MISMATCH");
  report("MISMATCH", 0, 0);
  order("VALID");
  report("VALID", 1, 40, 40);
  order("VALID-R", "VALID");
  report("VALID-R", 5, 40, 0, null, "VALID");
  report("VALID-R", 2, 120, 80, null, "VALID");
  return lines.join("\n");
}
