import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDb } from "./setup/db";

const MIGRATION = "20261129130000_request_access.sql";

const BOSS = "00000000-0000-0000-0000-00000000000a";
const MANAGER = "00000000-0000-0000-0000-00000000000b";
const OTHER = "00000000-0000-0000-0000-00000000000c";

describe("путь заявки, шаг 2: кто что видит и может", () => {
  let db: PGlite;
  let mine: string;

  async function add(owner: string | null, status = "new") {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.inquiries (season_id, tourist_name, contact, channel, request_text, owner_id, status)
       select id, 'Турист', '+77000000001', 'whatsapp', 'Турция, июнь', $1, $2
       from public.seasons where is_active returning id`,
      [owner, status]
    );
    return rows[0].id;
  }

  // Дальше запросы идут как у вошедшего пользователя: под ролью authenticated и с RLS.
  async function loginAs(user: string) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    await db.exec("set role authenticated");
  }

  const count = async (table: string) =>
    (await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0].n;

  beforeEach(async () => {
    db = await createDb(MIGRATION);
    for (const id of [BOSS, MANAGER, OTHER]) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test`]);
    }
    await db.query("update public.profiles set role = 'admin' where id = $1", [BOSS]);
    // Заявка, созданная до миграции: телефон должен переехать.
    mine = await add(MANAGER);
    await db.exec(readFileSync(join(__dirname, "..", "supabase", "migrations", MIGRATION), "utf8"));
    // Supabase выдаёт эти права сам, в PGlite их надо выдать вручную.
    await db.exec(`
      grant usage on schema public, auth to authenticated;
      grant select, insert, update, delete on public.inquiries, public.seasons to authenticated;
      grant select on public.profiles to authenticated;
    `);
  });
  afterEach(async () => {
    await db.close();
  });

  test("телефон и запрос переезжают, в inquiries их не остаётся", async () => {
    const moved = await db.query("select contact, request_text from public.inquiry_contacts");
    expect(moved.rows).toEqual([{ contact: "+77000000001", request_text: "Турция, июнь" }]);
    const left = await db.query("select contact, request_text from public.inquiries");
    expect(left.rows).toEqual([{ contact: "", request_text: "" }]);
  });

  test("менеджер видит свою новую заявку, но не телефон и запрос", async () => {
    await loginAs(MANAGER);
    expect(await count("inquiries")).toBe(1);
    expect(await count("inquiry_contacts")).toBe(0);
  });

  test("после взятия менеджер видит телефон и запрос", async () => {
    await db.query("update public.inquiries set status = 'work' where id = $1", [mine]);
    await loginAs(MANAGER);
    expect(await count("inquiry_contacts")).toBe(1);
  });

  test("менеджер не видит чужую заявку и её телефон", async () => {
    await db.query("update public.inquiries set status = 'work' where id = $1", [mine]);
    await loginAs(OTHER);
    expect(await count("inquiries")).toBe(0);
    expect(await count("inquiry_contacts")).toBe(0);
  });

  test("руководитель видит всё", async () => {
    await loginAs(BOSS);
    expect(await count("inquiries")).toBe(1);
    expect(await count("inquiry_contacts")).toBe(1);
  });

  test("менеджер не может изменить или удалить заявку напрямую", async () => {
    await loginAs(MANAGER);
    await db.query("update public.inquiries set status = 'work' where id = $1", [mine]);
    await db.query("delete from public.inquiries where id = $1", [mine]);
    await db.exec("reset role");
    const { rows } = await db.query("select status from public.inquiries where id = $1", [mine]);
    expect(rows).toEqual([{ status: "new" }]);
  });

  test("менеджер создаёт заявку только без ответственного, телефон сразу скрыт", async () => {
    await loginAs(MANAGER);
    await expect(add(MANAGER)).rejects.toThrow(/row-level security/);
    // Без returning: заявку без ответственного менеджер сам уже не видит.
    await db.query(
      `insert into public.inquiries (season_id, tourist_name, contact, channel)
       select id, 'Новый', '+77000000002', 'whatsapp' from public.seasons where is_active`
    );
    expect(await count("inquiries")).toBe(1);
    expect(await count("inquiry_contacts")).toBe(0);
    await db.exec("reset role");
    expect(await count("inquiry_contacts")).toBe(2);
  });

  test("менеджер не может дописать телефон напрямую", async () => {
    await loginAs(MANAGER);
    await expect(
      db.query("update public.inquiry_contacts set contact = 'x'")
    ).rejects.toThrow(/permission denied/);
  });
});
