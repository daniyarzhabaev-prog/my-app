import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

// Правила из CLAUDE.md (урок 9) действуют для миграций от 27.12.2026; старые не правим.
const FIRST_RULED = "20261227000000";
const dir = join(__dirname, "..", "supabase", "migrations");
const ruled = readdirSync(dir).filter((f) => f.endsWith(".sql") && f >= FIRST_RULED);

describe("правила миграций", () => {
  test("есть хотя бы одна миграция по новым правилам", () => {
    expect(ruled.length).toBeGreaterThan(0);
  });

  test.each(ruled)("%s: первая строка — SET lock_timeout = '5s';", (file) => {
    const first = readFileSync(join(dir, file), "utf8").split("\n")[0].trim();
    expect(first).toBe("SET lock_timeout = '5s';");
  });

  test.each(ruled)("%s: помечена как аддитивная или разрушающая", (file) => {
    const text = readFileSync(join(dir, file), "utf8");
    expect(text).toMatch(/Тип:\s*(АДДИТИВНАЯ|РАЗРУШАЮЩАЯ)/);
  });
});
