// 16R/16S stack ⇒ sequence tree; sets field.seq ("GENL/LINK") and reports unopened, mismatched and unclosed sequences.
const FinTree = (() => {
  const node = (name, f, parent) => ({ name, path: parent && parent.path ? parent.path + "/" + name : name, pos: f ? f.pos : null, endPos: null, fields: [], children: [] });

  function build(fields) {
    const issues = [];
    const add = (level, pos, ruleId, msg, params) => issues.push(Object.assign({ level, ruleId, msg, params: params || {} }, pos));
    const root = node("", null, null);
    const stack = [root];
    const top = () => stack[stack.length - 1];
    const open = new Map();
    const push = n => {
      stack.push(n);
      if (!open.has(n.name)) open.set(n.name, []);
      open.get(n.name).push(stack.length - 1);
    };
    const pop = () => { const n = stack.pop(); open.get(n.name).pop(); return n; };
    for (const f of fields) {
      // First line only: a broken tag line glued under 16R must not rename the sequence and cascade.
      const name = f.value.split("\n")[0].trim();
      if (f.tag === "16R") {
        if (!name) add("error", f.pos, "fin.seq-noname", "16R thiếu tên sequence");
        const n = node(name, f, top());
        top().children.push(n);
        push(n);
        f.seq = n.path;
        continue;
      }
      if (f.tag === "16S") {
        const list = open.get(name) || [];
        const at = list.length ? list[list.length - 1] : -1;
        if (at < 1) {
          add("error", f.pos, "fin.seq-unopened", "16S:{name} không có 16R mở tương ứng", { name });
          f.seq = top().path;
          continue;
        }
        if (at !== stack.length - 1) {
          add("error", f.pos, "fin.seq-mismatch", "16S:{name} đóng khi 16R:{open} còn mở", { name, open: top().name });
          while (stack.length - 1 > at) pop();
        }
        const n = pop();
        n.endPos = f.pos;
        f.seq = n.path;
        continue;
      }
      top().fields.push(f);
      f.seq = top().path;
    }
    while (stack.length > 1) {
      const n = pop();
      add("error", n.pos, "fin.seq-unclosed", "Sequence {name} mở (16R) nhưng không đóng (16S)", { name: n.name });
    }
    return { root, issues };
  }

  return { build };
})();
