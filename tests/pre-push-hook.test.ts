import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const hook = resolve(__dirname, "../.githooks/pre-push");
const ZERO = "0".repeat(40);
let dir: string;
let first: string;
let second: string;

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "pre-push-"));
  git("init", "-q");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "первый коммит");
  first = git("rev-parse", "HEAD");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "второй коммит");
  second = git("rev-parse", "HEAD");
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (line: string) =>
  spawnSync("bash", [hook], { cwd: dir, input: line + "\n", encoding: "utf8" });

describe("хук pre-push", () => {
  test("пуш в main останавливается и показывает коммиты", () => {
    const r = run(`refs/heads/work ${second} refs/heads/main ${first}`);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("ПУШ В main ОСТАНОВЛЕН");
    expect(r.stderr).toContain("второй коммит");
    expect(r.stderr).not.toContain("первый коммит");
  });

  test("удаление main тоже останавливается", () => {
    const r = run(`(delete) ${ZERO} refs/heads/main ${second}`);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("удаление ветки main");
  });

  test("пуш в другую ветку проходит", () => {
    const r = run(`refs/heads/work ${second} refs/heads/work ${ZERO}`);
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
  });
});
