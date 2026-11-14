import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDb } from "./setup/db";

describe("B) ограничения базы (все миграции применены в PGlite)", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createDb();
  });
  afterEach(async () => {
    await db.close();
  });

  test("сид-миграция создала ровно один активный сезон", async () => {
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.seasons where is_active"
    );
    expect(rows[0].n).toBe(1);
  });

  test("(1) вторая запись с is_active = true даёт ошибку", async () => {
    await expect(
      db.query(
        "insert into public.seasons (name, starts_on, ends_on, is_active) values ('Лето 2027', '2027-06-01', '2027-08-31', true)"
      )
    ).rejects.toThrow(/seasons_one_active_idx|duplicate key|unique/i);
  });

  test("неактивных сезонов может быть сколько угодно", async () => {
    await db.query(
      "insert into public.seasons (name, starts_on, ends_on, is_active) values ('A', '2027-01-01', '2027-01-02', false), ('B', '2027-02-01', '2027-02-02', false)"
    );
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from public.seasons");
    expect(rows[0].n).toBe(3);
  });

  test("(2) удаление сезона со связанной заявкой даёт ошибку", async () => {
    const season = await db.query<{ id: string }>("select id from public.seasons limit 1");
    const seasonId = season.rows[0].id;
    await db.query(
      "insert into public.inquiries (season_id, tourist_name, contact, channel) values ($1, 'Айгуль', '+77001112233', 'whatsapp')",
      [seasonId]
    );
    await expect(
      db.query("delete from public.seasons where id = $1", [seasonId])
    ).rejects.toThrow(/foreign key|violates/i);
  });

  test("сезон без заявок удаляется", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.seasons (name, starts_on, ends_on) values ('Пустой', '2027-03-01', '2027-03-02') returning id"
    );
    await db.query("delete from public.seasons where id = $1", [rows[0].id]);
    const left = await db.query("select 1 from public.seasons where id = $1", [rows[0].id]);
    expect(left.rows).toHaveLength(0);
  });
});
