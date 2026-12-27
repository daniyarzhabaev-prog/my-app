#!/usr/bin/env python3
"""Хук Claude Code (PreToolUse, Bash): не даёт удалить рабочую копию git, пока в ней есть
незакоммиченная или незапушенная работа.

Блокирует (код выхода 2, текст уходит Claude и пользователю):
  - git worktree remove <путь> (в том числе с --force)
  - rm -r / rm -rf <путь>, если путь сам является корнем рабочей копии git
    или внутри него (до глубины 3) лежат рабочие копии.
Пропускает всё остальное, в том числе rm -rf .next или node_modules внутри копии.
"""
import json
import os
import shlex
import subprocess
import sys

MAX_DEPTH = 3


def git(path, *args):
    return subprocess.run(
        ["git", "-C", path, *args], capture_output=True, text=True, timeout=20
    )


def is_worktree_root(path):
    if not os.path.isdir(path) or not os.path.exists(os.path.join(path, ".git")):
        return False
    r = git(path, "rev-parse", "--show-toplevel")
    return r.returncode == 0 and os.path.realpath(r.stdout.strip()) == os.path.realpath(path)


def find_worktrees(path):
    """Сам путь, если это корень копии, и копии внутри него до MAX_DEPTH."""
    found = []
    if is_worktree_root(path):
        found.append(path)
    base_depth = path.rstrip(os.sep).count(os.sep)
    for root, dirs, _files in os.walk(path):
        if root.count(os.sep) - base_depth >= MAX_DEPTH:
            dirs[:] = []
            continue
        dirs[:] = [d for d in dirs if d not in ("node_modules", ".next", ".git")]
        for d in dirs:
            full = os.path.join(root, d)
            if is_worktree_root(full):
                found.append(full)
    return found


def risks(path):
    """Что потеряется, если удалить копию: список понятных причин."""
    problems = []
    dirty = git(path, "status", "--porcelain", "--untracked-files=all").stdout.strip()
    if dirty:
        n = len(dirty.splitlines())
        problems.append(f"незакоммиченные изменения: {n} файл(ов)")
    unpushed = git(path, "rev-list", "HEAD", "--not", "--remotes").stdout.split()
    if unpushed:
        log = git(path, "log", "--oneline", "-5", "HEAD", "--not", "--remotes").stdout.strip()
        problems.append(f"незапушенные коммиты: {len(unpushed)}\n{log}")
    return problems


def targets(command, cwd):
    """Пути, которые команда хочет удалить (только рекурсивное удаление и worktree remove)."""
    out = []
    try:
        parts = shlex.split(command, posix=True)
    except ValueError:
        return out
    # Делим на отдельные команды по ; && || |
    seg, segs = [], []
    for tok in parts:
        if tok in (";", "&&", "||", "|"):
            segs.append(seg)
            seg = []
        else:
            seg.append(tok)
    segs.append(seg)
    for s in segs:
        if not s:
            continue
        if s[0] == "sudo":
            s = s[1:]
        if len(s) >= 3 and s[0] == "git" and "worktree" in s and "remove" in s:
            args = [a for a in s[s.index("remove") + 1:] if not a.startswith("-")]
            out += args
        elif s and s[0] == "rm":
            flags = [a for a in s[1:] if a.startswith("-") and not a.startswith("--")]
            long_flags = [a for a in s[1:] if a.startswith("--")]
            recursive = any(("r" in f or "R" in f) for f in flags) or "--recursive" in long_flags
            if recursive:
                out += [a for a in s[1:] if not a.startswith("-")]
    resolved = []
    for t in out:
        t = os.path.expanduser(t)
        resolved.append(os.path.realpath(t if os.path.isabs(t) else os.path.join(cwd, t)))
    return resolved


def main():
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0
    if data.get("tool_name") != "Bash":
        return 0
    command = (data.get("tool_input") or {}).get("command", "")
    cwd = data.get("cwd") or os.getcwd()
    blocked = []
    for t in targets(command, cwd):
        for wt in find_worktrees(t):
            p = risks(wt)
            if p:
                blocked.append((wt, p))
    if not blocked:
        return 0
    lines = ["УДАЛЕНИЕ ОСТАНОВЛЕНО: в рабочей копии есть работа, которой нет на GitHub."]
    for wt, p in blocked:
        lines.append(f"Копия: {wt}")
        lines += [f"  - {x}" for x in p]
    lines.append("Что делать: закоммитьте и запушьте (git push -u origin HEAD) или отдайте работу пользователю, потом удаляйте.")
    lines.append("Не обходите хук другой командой удаления без явного «да» пользователя.")
    print("\n".join(lines), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
