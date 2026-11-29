import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDb } from "./setup/db";

const BOSS = "00000000-0000-0000-0000-00000000000a";
const MANAGER = "00000000-0000-0000-0000-00000000000b";
const OTHER = "00000000-0000-0000-0000-00000000000c";
const KEY = "11111111-1111-1111-1111-111111111111";

describe("путь заявки, шаг 3: переходы", () => {
  let db: PGlite;
  let id: string;

  async function loginAs(user: string) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    await db.exec("set role authenticated");
  }

  const call = (fn: string, ...args: unknown[]) =>
    db.query<Record<string, string>>(
      `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")}) as result`,
      args
    );

  // Читает строку в обход RLS и возвращает прежнюю роль.
  async function row() {
    await db.exec("reset role");
    const { rows } = await db.query<Record<string, unknown>>(
      "select * from public.inquiries where id = $1",
      [id]
    );
    await db.exec("set role authenticated");
    return rows[0];
  }

  // Прошлые попытки: функция даёт только одну в день, поэтому дни задаются напрямую.
  async function pastAttempts(n: number) {
    await db.exec("reset role");
    for (let i = 1; i <= n; i++) {
      await db.query(
        `insert into public.contact_attempts (inquiry_id, round, attempt_no, attempt_date)
         values ($1, 1, $2, current_date - $3::int)`,
        [id, i, 10 - i]
      );
    }
    await db.exec("set role authenticated");
  }

  async function takeIt() {
    await loginAs(MANAGER);
    await call("take_inquiry", id);
  }

  beforeEach(async () => {
    db = await createDb();
    for (const user of [BOSS, MANAGER, OTHER]) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [user, `${user}@test`]);
    }
    await db.query("update public.profiles set role = 'admin' where id = $1", [BOSS]);
    // Supabase выдаёт эти права сам, в PGlite их надо выдать вручную.
    await db.exec("grant select, insert, update, delete on public.inquiries to authenticated");
    await loginAs(BOSS);
    id = (await call("create_inquiry", KEY, "Турист", "+77000000001", "Египет", MANAGER)).rows[0]
      .result;
  });
  afterEach(async () => {
    await db.close();
  });

  test("создать: new, повтор с тем же ключом не даёт дубль", async () => {
    const again = await call("create_inquiry", KEY, "Турист", "+77000000001", "Египет", MANAGER);
    expect(again.rows[0].result).toBe(id);
    expect((await row()).status).toBe("new");
    await db.exec("reset role");
    const { rows } = await db.query("select count(*)::int as n from public.inquiries");
    expect(rows).toEqual([{ n: 1 }]);
  });

  test("создать: телефон обязателен, менеджер не назначает ответственного", async () => {
    await expect(call("create_inquiry", crypto.randomUUID(), "А", "  ")).rejects.toThrow(/phone_required/);
    await loginAs(MANAGER);
    await expect(
      call("create_inquiry", crypto.randomUUID(), "А", "+7700", "", MANAGER)
    ).rejects.toThrow(/no_access/);
  });

  test("назначить и переназначить: только руководитель, статус сохраняется", async () => {
    await takeIt();
    await expect(call("assign_inquiry", id, OTHER)).rejects.toThrow(/no_access/);
    await loginAs(BOSS);
    await expect(call("assign_inquiry", id, BOSS)).rejects.toThrow(/not_a_manager/);
    await call("assign_inquiry", id, OTHER);
    expect(await row()).toMatchObject({ owner_id: OTHER, status: "work" });
  });

  test("взять в работу: только назначенный и только один раз", async () => {
    await expect(call("take_inquiry", id)).rejects.toThrow(/cannot_take/);
    await loginAs(OTHER);
    await expect(call("take_inquiry", id)).rejects.toThrow(/cannot_take/);
    await takeIt();
    expect((await row()).status).toBe("work");
    expect((await row()).taken_at).not.toBeNull();
    await expect(call("take_inquiry", id)).rejects.toThrow(/cannot_take/);
  });

  test("подстатус: нужна дата, для раннего бронирования ещё желаемые даты", async () => {
    await takeIt();
    await expect(call("save_substatus", id, "visit", null)).rejects.toThrow(/next_date_required/);
    await expect(
      call("save_substatus", id, "early_booking", "2027-01-10T10:00:00Z")
    ).rejects.toThrow(/desired_dates_required/);
    await call("save_substatus", id, "visit", "2027-01-10T10:00:00Z");
    expect(await row()).toMatchObject({ status: "work", substatus: "visit" });
  });

  test("не ответил: одна попытка в день и не больше трёх", async () => {
    await takeIt();
    await call("add_attempt", id);
    await expect(call("add_attempt", id)).rejects.toThrow(/attempt_today/);
    await db.exec("reset role");
    await db.exec("delete from public.contact_attempts");
    await pastAttempts(3);
    await expect(call("add_attempt", id)).rejects.toThrow(/attempts_limit/);
  });

  test("продан: все поля обязательны", async () => {
    await takeIt();
    await expect(call("sell_inquiry", id, "2027-02-01", "USD", null)).rejects.toThrow(
      /sale_fields_required/
    );
    await call("sell_inquiry", id, "2027-02-01", "USD", 2000);
    expect(await row()).toMatchObject({ status: "sold", tour_currency: "USD" });
  });

  test("отказ: нужна причина, «не отвечает» только после трёх попыток", async () => {
    await takeIt();
    await expect(call("refuse_inquiry", id, null)).rejects.toThrow(/reason_required/);
    await pastAttempts(2);
    await expect(call("refuse_inquiry", id, "no_response")).rejects.toThrow(
      /three_attempts_required/
    );
    await db.exec("reset role");
    await db.exec("delete from public.contact_attempts");
    await pastAttempts(3);
    await call("refuse_inquiry", id, "no_response");
    expect(await row()).toMatchObject({ status: "refused", refusal_reason: "no_response" });
  });

  test("вернуть в работу: из отказа, попытки начинаются заново", async () => {
    await takeIt();
    await pastAttempts(3);
    await call("refuse_inquiry", id, "no_response");
    await call("reopen_inquiry", id);
    expect(await row()).toMatchObject({ status: "work", refusal_reason: null, attempt_round: 2 });
    expect((await call("add_attempt", id)).rows[0].result).toBe(1);
  });

  test("переходы, которых нет в таблице, отклоняются", async () => {
    // из new
    for (const [fn, ...args] of [
      ["save_substatus", "visit", "2027-01-10T10:00:00Z"],
      ["add_attempt"],
      ["sell_inquiry", "2027-02-01", "USD", 1],
      ["refuse_inquiry", "other"],
      ["reopen_inquiry"],
    ] as [string, ...unknown[]][]) {
      await expect(call(fn, id, ...args)).rejects.toThrow(/wrong_status/);
    }
    // из sold
    await takeIt();
    await call("sell_inquiry", id, "2027-02-01", "USD", 1);
    await expect(call("refuse_inquiry", id, "other")).rejects.toThrow(/wrong_status/);
    await expect(call("reopen_inquiry", id)).rejects.toThrow(/wrong_status/);
    await loginAs(BOSS);
    await expect(call("assign_inquiry", id, OTHER)).rejects.toThrow(/wrong_status/);
  });

  test("чужой менеджер ничего не может сделать", async () => {
    await takeIt();
    await loginAs(OTHER);
    await expect(call("refuse_inquiry", id, "other")).rejects.toThrow(/no_access/);
    await expect(call("add_attempt", id)).rejects.toThrow(/no_access/);
  });

  test("напрямую статус не меняет никто, внутренняя функция закрыта", async () => {
    await loginAs(BOSS);
    await db.query("update public.inquiries set status = 'sold' where id = $1", [id]);
    expect((await row()).status).toBe("new");
    await expect(call("lock_inquiry", id)).rejects.toThrow(/permission denied/);
  });
});
