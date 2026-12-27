import { describe, expect, test } from "vitest";
import { backupStatus } from "@/lib/backup-status";

const now = new Date("2026-12-28T10:00:00Z");

describe("последняя успешная копия", () => {
  test("копий не было: показываем это и считаем устаревшей", () => {
    expect(backupStatus(null, now)).toEqual({ text: "Успешных копий ещё не было", stale: true });
  });

  test("свежая копия: дата по Алматы и сколько часов назад", () => {
    const s = backupStatus("2026-12-28T06:00:00Z", now);
    expect(s.stale).toBe(false);
    expect(s.text).toContain("28.12.2026, 11:00 (Алматы)");
    expect(s.text).toContain("4 ч назад");
  });

  test("меньше часа назад", () => {
    expect(backupStatus("2026-12-28T09:30:00Z", now).text).toContain("меньше часа назад");
  });

  test("копия старше 36 часов устарела и это написано", () => {
    const s = backupStatus("2026-12-26T20:00:00Z", now);
    expect(s.stale).toBe(true);
    expect(s.text).toContain("Копия устарела");
  });

  test("ровно 36 часов уже устарела, 35 ещё нет", () => {
    expect(backupStatus("2026-12-26T22:00:00Z", now).stale).toBe(true);
    expect(backupStatus("2026-12-26T23:00:00Z", now).stale).toBe(false);
  });
});
