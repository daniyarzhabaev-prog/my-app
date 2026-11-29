import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { actionError, parseNumber, toCard, type CardRecord } from "@/lib/request-card";
import { createDb } from "./setup/db";

const record = (patch: Partial<CardRecord> = {}): CardRecord => ({
  id: "q1",
  number: 1,
  tourist_name: "Айгерим",
  status: "new",
  substatus: null,
  next_reminder_at: null,
  refusal_reason: null,
  owner_id: "m1",
  inquiry_contacts: { contact: "+77000000001", request_text: "Турция на двоих" },
  ...patch,
});
const managers = new Map([["m1", "manager@example.com"]]);
const boss = { id: "b", role: "admin" as const };
const manager = { id: "m1", role: "user" as const };

describe("страница заявки", () => {
  test("менеджер до взятия: телефон и запрос скрыты, можно взять", () => {
    expect(toCard(record(), manager, managers)).toMatchObject({
      title: "Айгерим · Новая",
      phone: "Телефон скрыт",
      query: "запрос скрыт",
      canTake: true,
      canAssign: false,
    });
  });

  test("менеджер после взятия: данные открыты, брать нечего", () => {
    expect(toCard(record({ status: "work" }), manager, managers)).toMatchObject({
      phone: "+77000000001",
      query: "Турция на двоих",
      canTake: false,
      isNew: false,
    });
  });

  test("руководитель видит всё, назначает, но не берёт", () => {
    expect(toCard(record({ owner_id: null }), boss, managers)).toMatchObject({
      phone: "+77000000001",
      manager: "не назначен",
      canTake: false,
      canAssign: true,
    });
  });

  test("проданную и отказ не переназначают", () => {
    for (const status of ["sold", "refused"] as const) {
      expect(toCard(record({ status }), boss, managers).canAssign).toBe(false);
    }
  });

  test("номер из адреса: только положительное целое", () => {
    expect(parseNumber("12")).toBe(12);
    for (const raw of ["0", "-1", "1.5", "abc", "", "012", "1".repeat(16)]) {
      expect(parseNumber(raw)).toBeNull();
    }
  });

  test("ошибки: устаревший экран перечитывается, сеть нет", () => {
    expect(actionError("cannot_take").stale).toBe(true);
    expect(actionError("wrong_status").stale).toBe(true);
    expect(actionError("Failed to fetch").stale).toBe(false);
  });
});

describe("нет доступа или не найдена", () => {
  const BOSS = "00000000-0000-0000-0000-00000000000a";
  const MANAGER = "00000000-0000-0000-0000-00000000000b";
  const OTHER = "00000000-0000-0000-0000-00000000000c";
  let db: PGlite;
  let number: number;

  async function loginAs(user: string) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    await db.exec("set role authenticated");
  }
  const access = async (n: number) =>
    (await db.query<{ a: string }>("select public.inquiry_access($1) as a", [n])).rows[0].a;

  beforeEach(async () => {
    db = await createDb();
    for (const user of [BOSS, MANAGER, OTHER]) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [user, `${user}@test`]);
    }
    await db.query("update public.profiles set role = 'admin' where id = $1", [BOSS]);
    await db.exec("grant select on public.inquiries to authenticated");
    await loginAs(BOSS);
    const { rows } = await db.query<{ id: string }>(
      "select public.create_inquiry($1, 'Турист', '+77000000001', '', $2) as id",
      ["11111111-1111-1111-1111-111111111111", MANAGER]
    );
    const found = await db.query<{ number: number }>(
      "select number from public.inquiries where id = $1",
      [rows[0].id]
    );
    number = Number(found.rows[0].number);
  });
  afterEach(async () => {
    await db.close();
  });

  test("руководитель и ответственный: ok; чужой менеджер: denied", async () => {
    expect(await access(number)).toBe("ok");
    await loginAs(MANAGER);
    expect(await access(number)).toBe("ok");
    await loginAs(OTHER);
    expect(await access(number)).toBe("denied");
  });

  test("несуществующий номер: missing", async () => {
    await loginAs(OTHER);
    expect(await access(number + 100)).toBe("missing");
  });

  test("без входа функция недоступна", async () => {
    await db.exec("reset role");
    await db.exec("set role anon");
    await expect(access(number)).rejects.toThrow(/permission denied/);
  });
});
