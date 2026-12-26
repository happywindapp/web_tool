function sessionIncidents() {
  const lines = [], seq = [0, 0];
  function add(side, seconds, type, ...tags) {
    const time = new Date(seconds * 1000).toISOString().slice(11, 19);
    lines.push(FixCodec.build([["35", type], ["34", ++seq[side]], ["49", side ? "EXCH" : "BROKER01"],
      ["52", "20261028-" + time], ["56", side ? "BROKER01" : "EXCH"], ...tags]));
  }
  const logon = [["98", 0], ["108", 30]];
  add(0, 0, "A", ...logon);
  add(1, 1, "A", ...logon);
  for (let t = 30; t <= 720; t += 30) {
    add(0, t, "0");
    if (t <= 150 || t === 720) add(1, t, "0");
  }
  add(0, 721, "1", ["112", "PING-1"]);
  add(0, 722, "2", ["7", 5], ["16", 0]);
  add(0, 735, "5");
  add(1, 736, "5");
  for (const t of [750, 780]) {
    add(0, t, "A", ...logon);
    add(1, t + 1, "5", ["58", "MsgSeqNum too low, expecting 120 but received 2"]);
  }
  return lines.join("\n");
}
