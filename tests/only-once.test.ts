// Правила «только один раз» из docs/only-once.md: здесь пишем прямо в таблицы,
// минуя страницу и функции, и проверяем, что база сама не даёт нарушить правило.
import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { actions, createCase, type Action, type Case, type Status } from "./helpers/request-case";
import { createDb } from "./setup/db";

describe("«только один раз» держит сама база", () => {
  let db: PGlite;
  let id: string;

  const insert = (key: string | null = null) =>
    db.query<{ id: string }>(
      `insert into public.inquiries (season_id, tourist_name, contact, channel, create_key)
       select id, 'Турист', '+77000000001', 'whatsapp', $1 from public.seasons where is_active
       returning id`,
      [key]
    );
  const attempt = (no: number, day: string) =>
    db.query(
      `insert into public.contact_attempts (inquiry_id, round, attempt_no, attempt_date)
       values ($1, 1, $2, $3)`,
      [id, no, day]
    );

  beforeEach(async () => {
    db = await createDb();
    id = (await insert("11111111-1111-1111-1111-111111111111")).rows[0].id;
  });
  afterEach(async () => {
    await db.close();
  });

  test("повтор с тем же ключом создания", async () => {
    await expect(insert("11111111-1111-1111-1111-111111111111")).rejects.toThrow(
      /inquiries_create_key_idx/
    );
  });

  test("вторая попытка связи в тот же день", async () => {
    await attempt(1, "2026-12-01");
    await expect(attempt(2, "2026-12-01")).rejects.toThrow(/contact_attempts_one_per_day_idx/);
  });

  test("четвёртая попытка и повтор номера попытки", async () => {
    await expect(attempt(4, "2026-12-04")).rejects.toThrow(/check constraint/);
    await attempt(1, "2026-12-01");
    await expect(attempt(1, "2026-12-02")).rejects.toThrow(/contact_attempts_pkey/);
  });

  test("вторая запись телефона и запроса у заявки", async () => {
    await expect(
      db.query("insert into public.inquiry_contacts (inquiry_id) values ($1)", [id])
    ).rejects.toThrow(/inquiry_contacts_pkey/);
  });

  test("две заявки с одним номером", async () => {
    await insert();
    await expect(
      db.query(
        `insert into public.inquiries (number, season_id, tourist_name, contact, channel)
         overriding system value
         select number, season_id, 'Дубль', '+7', 'whatsapp' from public.inquiries where id = $1`,
        [id]
      )
    ).rejects.toThrow(/inquiries_number_idx/);
  });
});

// Двойной клик и две вкладки: второй запрос приходит в базу после первого и получает отказ.
describe("повторное действие отклоняет база", () => {
  let c: Case;
  beforeEach(async () => {
    c = await createCase();
  });
  afterEach(async () => {
    await c.db.close();
  });

  const repeats: [Action, Status, RegExp][] = [
    ["take", "new", /cannot_take/],
    ["attempt", "work", /attempt_today|contact_attempts_one_per_day_idx/],
    ["sell", "work", /wrong_status/],
    ["refuse", "work", /wrong_status/],
    ["reopen", "refused", /wrong_status/],
  ];
  for (const [action, from, error] of repeats) {
    test(`второй раз: ${action}`, async () => {
      await c.goTo(from);
      await actions[action](c);
      const after = await c.snapshot();
      await expect(actions[action](c)).rejects.toThrow(error);
      expect(await c.snapshot()).toEqual(after);
    });
  }

  test("второй раз: create с тем же ключом возвращает ту же заявку", async () => {
    expect(await c.create()).toBe(c.id);
    await c.db.exec("reset role");
    const { rows } = await c.db.query("select count(*)::int as n from public.inquiries");
    expect(rows).toEqual([{ n: 1 }]);
  });
});
