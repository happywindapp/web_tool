// Explodes one user-chosen nested array path into multiple table rows without cross-joining siblings or splitting dotted keys.
const RowExplode = (() => {
  const MAX_ROWS = 200000;
  const MAX_DEPTH = 16;

  function parsePath(raw) {
    if (Array.isArray(raw)) return raw.every(k => typeof k === "string") ? raw : [];
    if (typeof raw !== "string" || !raw.trim()) return [];
    try {
      const p = JSON.parse(raw);
      return Array.isArray(p) && p.every(k => typeof k === "string") ? p : [];
    } catch { return []; }
  }

  const label = path => path.map(k => k.includes(".") ? `"${k}"` : k).join(".");

  function scanVal(v, prefix, out, seen, depth) {
    if (depth > MAX_DEPTH || !Val.isObj(v)) return;
    for (const k of Object.keys(v)) {
      const p = [...prefix, k], child = v[k];
      if (Array.isArray(child)) {
        const id = JSON.stringify(p);
        if (!seen.has(id)) { seen.add(id); out.push(p); }
        for (const el of child) if (Val.isObj(el)) scanVal(el, p, out, seen, depth + 1);
      } else if (Val.isObj(child)) {
        scanVal(child, p, out, seen, depth + 1);
      }
    }
  }

  // Returns unique array paths (each as string[]) discovered across every row object.
  function paths(items) {
    const out = [], seen = new Set();
    if (!Array.isArray(items)) return out;
    for (const it of items) scanVal(it, [], out, seen, 0);
    return out;
  }

  // Detects whether any row contains an object element at the target array path.
  function hasObjectElement(node, path, depth) {
    if (!Val.isObj(node)) return false;
    const key = path[depth];
    if (!Object.hasOwn(node, key)) return false;
    const child = node[key];
    if (depth === path.length - 1) return Array.isArray(child) && child.some(Val.isObj);
    if (Array.isArray(child)) return child.some(el => hasObjectElement(el, path, depth + 1));
    return Val.isObj(child) ? hasObjectElement(child, path, depth + 1) : false;
  }

  function cloneWith(obj, key, val) {
    const o = {};
    for (const k of Object.keys(obj)) Val.put(o, k, k === key ? val : obj[k]);
    return o;
  }

  function cloneWithout(obj, key) {
    const o = {};
    for (const k of Object.keys(obj)) if (k !== key) Val.put(o, k, obj[k]);
    return o;
  }

  function run(items, rawPath, { addIndex = false, maxRows = MAX_ROWS } = {}) {
    const path = parsePath(rawPath);
    if (!path.length || !Array.isArray(items)) {
      return { items: Array.isArray(items) ? items : [], path: [], fromCount: 0, toCount: 0, emptyKept: 0, notes: [] };
    }
    const fmtNum = n => typeof I18n !== "undefined" ? I18n.num(n) : String(n);
    const hasObj = items.some(it => hasObjectElement(it, path, 0));
    const idxBase = label(path) + ".#";
    let total = 0, emptyKept = 0, idxRenamed = false;
    const bump = () => {
      if (++total > maxRows) {
        throw new Error(T("Vượt quá giới hạn {max} hàng khi tách mảng — hãy lọc bớt dữ liệu hoặc chọn mảng nhỏ hơn.", { max: fmtNum(maxRows) }));
      }
    };

    const expand = (node, depth) => {
      if (!Val.isObj(node)) return [{ row: node, idx: null }];
      const key = path[depth];
      if (!Object.hasOwn(node, key)) {
        if (depth === path.length - 1) {
          emptyKept++;
          return [{ row: hasObj ? cloneWithout(node, key) : cloneWith(node, key, null), idx: null }];
        }
        return [{ row: node, idx: null }];
      }
      const child = node[key];
      if (depth === path.length - 1) {
        if (!Array.isArray(child) || child.length === 0) {
          if (!Array.isArray(child)) return [{ row: node, idx: null }];
          emptyKept++;
          return [{ row: hasObj ? cloneWithout(node, key) : cloneWith(node, key, null), idx: null }];
        }
        if (total + child.length > maxRows) {
          throw new Error(T("Vượt quá giới hạn {max} hàng khi tách mảng — hãy lọc bớt dữ liệu hoặc chọn mảng nhỏ hơn.", { max: fmtNum(maxRows) }));
        }
        return child.map((el, i) => ({ row: cloneWith(node, key, el), idx: i + 1 }));
      }
      if (Array.isArray(child)) {
        if (!child.length) {
          emptyKept++;
          return [{ row: hasObj ? cloneWithout(node, key) : cloneWith(node, key, null), idx: null }];
        }
        const acc = [];
        for (const el of child) {
          for (const sub of expand(el, depth + 1)) acc.push({ row: cloneWith(node, key, sub.row), idx: sub.idx });
          if (total + acc.length > maxRows) {
            throw new Error(T("Vượt quá giới hạn {max} hàng khi tách mảng — hãy lọc bớt dữ liệu hoặc chọn mảng nhỏ hơn.", { max: fmtNum(maxRows) }));
          }
        }
        return acc;
      }
      if (Val.isObj(child)) {
        return expand(child, depth + 1).map(sub => ({ row: cloneWith(node, key, sub.row), idx: sub.idx }));
      }
      return [{ row: node, idx: null }];
    };

    const out = [];
    for (const item of items) {
      const expanded = expand(item, 0);
      for (const { row, idx } of expanded) {
        bump();
        if (addIndex && Val.isObj(row)) {
          let ik = idxBase;
          for (let n = 2; Object.hasOwn(row, ik); n++) ik = `${idxBase}_${n}`;
          if (ik !== idxBase) idxRenamed = true;
          Val.put(row, ik, idx === null ? null : new Val.Num(String(idx)));
        }
        out.push(row);
      }
    }
    const notes = [
      T("Tách mảng “{path}”: {from} hàng → {to} hàng", { path: label(path), from: fmtNum(items.length), to: fmtNum(out.length) }),
      T("Lưu ý: cột cha được lặp lại trên mỗi hàng — cộng tổng cột cha sẽ bị nhân lên."),
    ];
    if (idxRenamed) notes.push(T("Cột thứ tự “{col}” bị trùng với khóa có sẵn → đã đổi tên.", { col: idxBase }));
    return { items: out, path, fromCount: items.length, toCount: out.length, emptyKept, notes };
  }

  return { MAX_ROWS, parsePath, label, paths, run };
})();
