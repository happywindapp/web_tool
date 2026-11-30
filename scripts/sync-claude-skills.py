#!/usr/bin/env python3
"""Sync .agents/skills/ to .claude/skills/ using Python stdlib (fallback when pwsh is unavailable)."""
import argparse
import codecs
import hashlib
import json
import re
import shutil
import stat
import sys
from pathlib import Path

TEXT_EXT_RE = re.compile(r"\.(?:md|txt|json|ya?ml|toml|ps1|sh|py|js|ts|csv|xml|html|css|svg)$", re.IGNORECASE)
PROTECTED_RE = re.compile(r"(?:^|/)(?:\.env[^/]*|[^/]*\.local|server-config\.md|secrets\.[^/]*|\.git)(?:/|$)", re.IGNORECASE)
MANAGED_RE = re.compile(r"^\.claude/skills/[^/]+/.+$")
MANIFEST_REL = ".claude/skills/.shared-skills.json"


def file_hash(path: Path) -> str:
    if not TEXT_EXT_RE.search(path.name):
        return hashlib.sha256(path.read_bytes()).hexdigest().lower()
    data = path.read_bytes()
    if data.startswith((codecs.BOM_UTF32_LE, codecs.BOM_UTF32_BE)):
        encoding = "utf-32"
    elif data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        encoding = "utf-16"
    else:
        encoding = "utf-8-sig"
    text = data.decode(encoding, errors="replace").replace("\r\n", "\n")
    return hashlib.sha256(text.encode("utf-8")).hexdigest().lower()


def checked_path(root: Path, relative: str) -> Path:
    path = root
    for part in relative.split("/"):
        if not part or part in {".", ".."} or re.search(r'[<>:"|?*\\\x00-\x1f]|[. ]$', part):
            raise RuntimeError(f"Invalid workspace path: {relative}")
        path = path / part
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise RuntimeError(f"Linked workspace path: {relative}")
    return path


def collect_skills(root: Path) -> dict[str, Path]:
    skills_dir = checked_path(root, ".agents/skills")
    mapping = {}
    for skill in skills_dir.iterdir():
        checked_path(root, skill.relative_to(root).as_posix())
        if not skill.is_dir():
            continue
        if not any(item.name == "SKILL.md" and checked_path(root, item.relative_to(root).as_posix()).is_file()
                   for item in skill.iterdir()):
            raise RuntimeError(f"Missing SKILL.md in {skill.name}")
        pending = [skill]
        while pending:
            for item in pending.pop().iterdir():
                rel = item.relative_to(skills_dir).as_posix()
                if PROTECTED_RE.search(rel):
                    raise RuntimeError(f"Protected skill entry: {rel}")
                checked_path(root, item.relative_to(root).as_posix())
                if item.is_dir():
                    pending.append(item)
                elif item.is_file():
                    mapping[f".claude/skills/{rel}"] = item
    if not mapping:
        raise RuntimeError("No skills in .agents/skills")
    return mapping


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync shared skills to .claude/skills/")
    parser.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    manifest_path = checked_path(root, MANIFEST_REL)
    sources = collect_skills(root)
    previous: dict[str, str] = {}
    has_manifest = manifest_path.is_file()
    if has_manifest:
        state = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
        if not isinstance(state, dict) or not isinstance(state.get("files"), list):
            raise RuntimeError(f"Invalid manifest: {MANIFEST_REL}")
        for entry in state["files"]:
            p, sha = entry.get("path"), entry.get("sha256", "")
            if not p or not re.fullmatch(r"[a-f0-9]{64}", sha) or p in previous:
                raise RuntimeError(f"Invalid file record in {MANIFEST_REL}")
            previous[p] = sha

    all_paths = sorted(set(previous.keys()) | set(sources.keys()))
    changes: list[tuple[Path, Path | None]] = []
    entries: list[dict[str, str]] = []
    for rel in all_paths:
        parts = rel.split("/")
        if (
            "\\" in rel
            or ":" in rel
            or any(p in ("", ".", "..") for p in parts)
            or not MANAGED_RE.match(rel)
            or rel == MANIFEST_REL
            or PROTECTED_RE.search(rel)
        ):
            raise RuntimeError(f"Path outside managed files: {rel}")
        target = checked_path(root, rel)
        exists = target.is_file()
        src = sources.get(rel)
        expected = file_hash(src) if src else None
        if src and expected:
            entries.append({"path": rel, "sha256": expected})
        actual = file_hash(target) if exists else None
        if src and exists and expected == actual:
            continue
        if exists and actual != previous.get(rel):
            raise RuntimeError(f"Modified or unmanaged file: {rel}")
        if src or exists:
            changes.append((target, src))

    manifest_changed = (
        not has_manifest
        or len(entries) != len(previous)
        or any(previous.get(e["path"]) != e["sha256"] for e in entries)
    )
    if args.check:
        if changes or manifest_changed:
            raise RuntimeError(f"Generated files are missing or out of date ({MANIFEST_REL}).")
        print("Claude shared skills are in sync.")
        return 0

    for target, src in changes:
        if src:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, target)
        else:
            target.unlink()
    if manifest_changed:
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(json.dumps({"files": entries}, indent=2) + "\n", encoding="utf-8", newline="\n")
    print("Claude shared skills are in sync.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
