// Read-only history reader of one repo folder (isomorphic-git over GitHandleFs): commits, trees, refs, changed files between two commits, file text at a commit. Its object cache lives as long as the reader.
const GitHistory = (() => {
  const MAX_FILE = GitHead.MAX, MAX_REFS = 500, notFound = e => e?.code === "NotFoundError";
  const err = (code, msg) => Object.assign(new Error(msg), { code });

  async function open(node) {
    await VendorPaths.load("isoGit");
    const fs = GitHandleFs.create(node.handle);
    if (await GitStatusModel.packBytes(fs) > GitStatusModel.MAX_PACK_BYTES) throw err("EBIGPACK", T("“{name}”: packfile git lớn hơn 300 MB — không đọc lịch sử để khỏi treo trang.", { name: node.name }));
    const o = { fs, dir: "/", cache: {} }, commits = new Map(), trees = new Map(), texts = new Map();

    async function commit(oid) {
      if (commits.has(oid)) return commits.get(oid);
      let c = null;
      try { const r = await git.readCommit({ ...o, oid }), x = r.commit; c = { oid: r.oid, tree: x.tree, parents: x.parent, time: x.committer.timestamp, when: x.author.timestamp, author: x.author.name || x.author.email || "", message: x.message || "" }; }
      catch (e) { if (!notFound(e)) throw e; }
      commits.set(oid, c);
      return c;
    }
    async function tree(oid) {
      let t = trees.get(oid);
      if (!t) { t = new Map((await git.readTree({ ...o, oid })).tree.map(e => [e.path, e])); if (trees.size > 5000) trees.clear(); trees.set(oid, t); }
      return t;
    }
    async function file(c, rel) {
      const parts = rel.split("/");
      let oid = c.tree;
      for (let i = 0; i < parts.length; i++) {
        const e = (await tree(oid)).get(parts[i]);
        if (!e || e.type !== (i < parts.length - 1 ? "tree" : "blob")) return null;
        oid = e.oid;
      }
      return oid;
    }

    // → { text } | { binary } | { big }
    async function blob(oid) {
      const { blob: b } = await git.readBlob({ ...o, oid });
      if (b.length > MAX_FILE) return { big: true };
      const r = await LocalFs.readText(new Blob([b]));
      return r.binary ? { binary: true } : { text: r.text };
    }
    async function lines(oid) {
      let l = texts.get(oid);
      if (!l) {
        const r = await blob(oid);
        if (r.text === undefined) throw err("ENOTEXT", r.big ? T("Có bản của file lớn hơn 5 MB.") : T("File nhị phân."));
        l = GitLogBlamePure.splitLines(r.text);
        if (texts.size >= 8) texts.delete(texts.keys().next().value);
        texts.set(oid, l);
      }
      return l;
    }

    // → [{ kind: "head" | "branch" | "remote" | "tag", name, oid }] (oid: the commit).
    async function refs() {
      const out = [], names = [];
      const add = async (kind, name, ref) => { const c = await commit(await git.resolveRef({ ...o, ref })); if (c) out.push({ kind, name, oid: c.oid }); };
      for (const b of await git.listBranches(o)) names.push(["branch", b, "refs/heads/" + b]);
      for (const { remote } of await git.listRemotes(o)) for (const b of await git.listBranches({ ...o, remote })) if (b !== "HEAD") names.push(["remote", remote + "/" + b, "refs/remotes/" + remote + "/" + b]);
      for (const t of (await git.listTags(o)).reverse()) names.push(["tag", t, "refs/tags/" + t]);
      // One broken ref (gone object, tag of a tree) does not hide the others.
      for (const n of names.slice(0, MAX_REFS)) await add(...n).catch(e => console.warn("One Editor git ref", n[1], e));
      return Object.assign(out, { cut: Math.max(0, names.length - MAX_REFS) });
    }
    const branch = () => git.currentBranch({ ...o, fullname: false }).catch(() => null);

    // Branch, tag, HEAD or (short) SHA → commit; throws a message for the user.
    async function resolve(name) {
      const s = name.trim();
      let oid = null;
      try { oid = await git.resolveRef({ ...o, ref: s }); } catch (e) { if (!notFound(e)) throw e; }
      if (!oid && /^[0-9a-f]{4,40}$/i.test(s)) try { oid = await git.expandOid({ ...o, oid: s.toLowerCase() }); } catch (e) { if (!notFound(e) && e.code !== "AmbiguousError") throw e; }
      const c = oid && await commit(oid).catch(e => { if (e.code === "ObjectTypeError") return null; throw e; });
      if (!c) throw err("ENOREF", T("Không tìm thấy nhánh / tag / SHA “{name}” trong repo.", { name: s }));
      return c;
    }

    // Files that differ from commit a (null: nothing) to b → [{ st: "A" | "M" | "D", path, a, b (blob oids), sub }] by path; equal folders are skipped.
    async function changes(a, b, tick) {
      const out = [];
      async function dir(x, y, base) {
        await tick?.();
        const X = x ? await tree(x) : new Map(), Y = y ? await tree(y) : new Map();
        for (const name of new Set([...X.keys(), ...Y.keys()])) {
          const p = X.get(name), q = Y.get(name), path = base + name;
          if (p && q && p.oid === q.oid && p.mode === q.mode) continue;
          const pt = p?.type === "tree", qt = q?.type === "tree";
          if (pt || qt) await dir(pt ? p.oid : null, qt ? q.oid : null, path + "/");
          const f = p && !pt ? p : null, g = q && !qt ? q : null;
          if (f || g) out.push({ st: !f ? "A" : !g ? "D" : "M", path, a: f?.oid || null, b: g?.oid || null, sub: (g || f).type === "commit" });
        }
      }
      await dir(a?.tree, b.tree, "");
      return out.sort((x, y) => x.path < y.path ? -1 : x.path > y.path ? 1 : 0);
    }

    return { node, commit, file, blob, lines, refs, branch, resolve, changes };
  }

  return { open };
})();
