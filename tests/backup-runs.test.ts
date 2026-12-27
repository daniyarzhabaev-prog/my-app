import { describe, expect, test } from "vitest";
import { createDb } from "./setup/db";

describe("таблица backup_runs", () => {
  test("миграция применяется поверх остальных, RLS включён", async () => {
    const db = await createDb();
    const r = await db.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where oid = 'public.backup_runs'::regclass"
    );
    expect(r.rows[0].relrowsecurity).toBe(true);
  });

  test("запись о копии сохраняется с датой по умолчанию", async () => {
    const db = await createDb();
    await db.query("insert into public.backup_runs (file_name, size_bytes) values ('x.age', 10)");
    const r = await db.query<{ finished_at: string }>("select finished_at from public.backup_runs");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].finished_at).toBeTruthy();
  });

  test("размер должен быть положительным", async () => {
    const db = await createDb();
    await expect(
      db.query("insert into public.backup_runs (file_name, size_bytes) values ('x.age', 0)")
    ).rejects.toThrow();
  });
});
