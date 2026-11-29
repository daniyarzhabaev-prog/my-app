import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDb } from "./setup/db";

const MIGRATION = "20261129120000_request_statuses.sql";

function insert(db: PGlite, status: string, extra: Record<string, string> = {}) {
  const columns = Object.keys(extra);
  return db.query(
    `insert into public.inquiries (season_id, tourist_name, contact, channel, status${columns.map((c) => `, ${c}`).join("")})
     select id, 'Турист', '+77000000001', 'whatsapp', $1${columns.map((_, i) => `, $${i + 2}`).join("")}
     from public.seasons where is_active`,
    [status, ...Object.values(extra)]
  );
}

describe("путь заявки, шаг 1: статусы и поля", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createDb(MIGRATION);
  });
  afterEach(async () => {
    await db.close();
  });

  const migrate = () =>
    db.exec(readFileSync(join(__dirname, "..", "supabase", "migrations", MIGRATION), "utf8"));

  test("старые статусы переводятся в новые, заявки не теряются", async () => {
    for (const s of ["new", "replied", "offer_sent", "booked", "lost"]) await insert(db, s);
    await migrate();
    const { rows } = await db.query(
      "select status, count(*)::int as n from public.inquiries group by status order by status"
    );
    expect(rows).toEqual([
      { status: "new", n: 1 },
      { status: "refused", n: 1 },
      { status: "sold", n: 1 },
      { status: "work", n: 2 },
    ]);
  });

  test("старый статус больше не записывается", async () => {
    await migrate();
    await expect(insert(db, "replied")).rejects.toThrow(/inquiries_status_check/);
  });

  test("неизвестные подстатус, валюта и причина отклоняются, цена больше нуля", async () => {
    await migrate();
    await expect(insert(db, "work", { substatus: "x" })).rejects.toThrow(/substatus_check/);
    await expect(insert(db, "sold", { tour_currency: "KZT" })).rejects.toThrow(/currency_check/);
    await expect(insert(db, "sold", { tour_price: "0" })).rejects.toThrow(/price_check/);
    await expect(insert(db, "refused", { refusal_reason: "x" })).rejects.toThrow(/reason_check/);
  });

  test("повторное создание с тем же ключом не даёт дубль", async () => {
    await migrate();
    const key = { create_key: "11111111-1111-1111-1111-111111111111" };
    await insert(db, "new", key);
    await expect(insert(db, "new", key)).rejects.toThrow(/inquiries_create_key_idx/);
  });
});
