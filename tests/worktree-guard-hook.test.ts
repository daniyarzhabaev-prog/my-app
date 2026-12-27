import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const HOOK = join(process.cwd(), ".claude/hooks/guard-worktree-delete.py");

function sh(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function runHook(command: string, cwd: string) {
  const r = spawnSync("python3", [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd }),
    encoding: "utf8",
  });
  return { code: r.status, err: r.stderr };
}

let root: string;
let origin: string;
let main: string;
let clean: string;
let dirty: string;
let unpushed: string;

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "guard-")));
  origin = join(root, "origin.git");
  main = join(root, "main");
  mkdirSync(origin);
  sh(origin, "init", "--bare", "-b", "main");
  sh(root, "clone", origin, main);
  const g = (cwd: string, ...a: string[]) =>
    sh(cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a);
  writeFileSync(join(main, "a.txt"), "1");
  g(main, "add", "a.txt");
  g(main, "commit", "-m", "init");
  g(main, "push", "-u", "origin", "main");

  clean = join(root, "wt-clean");
  g(main, "worktree", "add", "-b", "clean", clean);
  g(clean, "push", "-u", "origin", "clean");

  dirty = join(root, "wt-dirty");
  g(main, "worktree", "add", "-b", "dirty", dirty);
  g(dirty, "push", "-u", "origin", "dirty");
  writeFileSync(join(dirty, "new.txt"), "не закоммичено");

  unpushed = join(root, "wt-unpushed");
  g(main, "worktree", "add", "-b", "unpushed", unpushed);
  g(unpushed, "push", "-u", "origin", "unpushed");
  writeFileSync(join(unpushed, "work.txt"), "работа");
  g(unpushed, "add", "work.txt");
  g(unpushed, "commit", "-m", "незапушенная работа");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("хук: не удалять рабочую копию с незавершённой работой", () => {
  test("git worktree remove --force копии с незапушенным коммитом: остановлено", () => {
    const r = runHook(`git worktree remove --force ${unpushed}`, main);
    expect(r.code).toBe(2);
    expect(r.err).toContain("УДАЛЕНИЕ ОСТАНОВЛЕНО");
    expect(r.err).toContain("незапушенные коммиты: 1");
  });

  test("rm -rf копии с незакоммиченным файлом: остановлено", () => {
    const r = runHook(`rm -rf ${dirty}`, root);
    expect(r.code).toBe(2);
    expect(r.err).toContain("незакоммиченные изменения: 1");
  });

  test("rm -rf родительской папки, где лежит такая копия: остановлено", () => {
    expect(runHook(`rm -rf ${root}`, "/").code).toBe(2);
  });

  test("относительный путь и цепочка команд тоже ловятся", () => {
    expect(runHook(`cd . && rm -rf ../wt-unpushed`, main).code).toBe(2);
  });

  test("чистая и запушенная копия: удалять можно", () => {
    expect(runHook(`git worktree remove ${clean}`, main).code).toBe(0);
    expect(runHook(`rm -rf ${clean}`, root).code).toBe(0);
  });

  test("обычное удаление внутри копии не мешает (rm -rf .next, node_modules)", () => {
    expect(runHook(`rm -rf ${unpushed}/.next ${unpushed}/node_modules`, unpushed).code).toBe(0);
  });

  test("посторонние команды и нерекурсивный rm пропускаются", () => {
    expect(runHook(`git status`, unpushed).code).toBe(0);
    expect(runHook(`rm ${unpushed}/work.txt`, unpushed).code).toBe(0);
  });

  test("не Bash и битый ввод пропускаются", () => {
    const r = spawnSync("python3", [HOOK], { input: "не json", encoding: "utf8" });
    expect(r.status).toBe(0);
  });
});
