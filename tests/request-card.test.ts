import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  actionError,
  missingFields,
  missingSaleFields,
  parseNumber,
  parsePrice,
  refusalOptions,
  saleArgs,
  substatusArgs,
  toAlmatyInput,
  toCard,
  type CardRecord,
} from "@/lib/request-card";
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
  desired_dates: null,
  attempt_round: 1,
  departure_date: null,
  tour_currency: null,
  tour_price: null,
  contact_attempts: [],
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

describe("подстатус, дата, попытки", () => {
  const form = { substatus: "call_back", next: "2026-12-01T10:00", desired: "" };

  test("блок статуса только в работе, у руководителя и ответственного", () => {
    const other = { id: "m2", role: "user" as const };
    expect(toCard(record({ status: "work" }), manager, managers).canWork).toBe(true);
    expect(toCard(record({ status: "work" }), boss, managers).canWork).toBe(true);
    expect(toCard(record({ status: "work" }), other, managers).canWork).toBe(false);
    for (const status of ["new", "sold", "refused"] as const) {
      expect(toCard(record({ status }), boss, managers).canWork).toBe(false);
    }
  });

  test("считаются попытки только текущего круга", () => {
    const attempts = [{ round: 1 }, { round: 1 }, { round: 1 }, { round: 2 }];
    const card = toCard(
      record({ status: "work", attempt_round: 2, contact_attempts: attempts }),
      manager,
      managers
    );
    expect(card.attempts).toBe(1);
  });

  test("без подстатуса, даты или желаемых дат не отправляется", () => {
    expect(missingFields(form)).toEqual({ substatus: false, next: false, desired: false });
    expect(missingFields({ ...form, substatus: "" }).substatus).toBe(true);
    expect(missingFields({ ...form, next: "" }).next).toBe(true);
    expect(missingFields({ ...form, substatus: "early_booking", desired: "  " }).desired).toBe(true);
  });

  test("дата уходит и возвращается по времени Алматы", () => {
    expect(substatusArgs("q1", form).p_next).toBe("2026-12-01T10:00:00+05:00");
    expect(toAlmatyInput("2026-12-01T05:00:00+00:00")).toBe("2026-12-01T10:00");
    expect(toAlmatyInput(null)).toBe("");
  });

  test("желаемые даты уходят только для раннего бронирования", () => {
    const desired = " июнь ";
    expect(substatusArgs("q1", { ...form, desired }).p_desired).toBeNull();
    expect(substatusArgs("q1", { ...form, substatus: "early_booking", desired }).p_desired).toBe(
      "июнь"
    );
  });

  test("отказ базы объясняется словами, а не «проверьте интернет»", () => {
    for (const code of [
      "attempt_today",
      "attempts_limit",
      "substatus_required",
      "next_date_required",
      "desired_dates_required",
    ]) {
      expect(actionError(code).text).not.toMatch(/интернет/);
    }
  });
});

describe("продан, отказ, возврат", () => {
  const sale = { departure: "2027-02-01", currency: "USD", price: "2 000,50" };

  test("без даты, валюты или цены не отправляется", () => {
    expect(missingSaleFields(sale)).toEqual({ departure: false, currency: false, price: false });
    expect(missingSaleFields({ departure: "", currency: "", price: "" })).toEqual({
      departure: true,
      currency: true,
      price: true,
    });
  });

  test("цена: пробелы и запятая принимаются, остальное нет", () => {
    expect(saleArgs("q1", sale).p_price).toBe("2000.50");
    for (const raw of ["0", "-5", "abc", "1.234", "1,000.50", "1".repeat(11)]) {
      expect(parsePrice(raw)).toBeNull();
    }
  });

  test("«Турист не отвечает» доступна только после трёх попыток", () => {
    const noResponse = (n: number) => refusalOptions(n).find((o) => o.value === "no_response");
    expect(noResponse(2)?.disabled).toBe(true);
    expect(noResponse(3)?.disabled).toBe(false);
    expect(refusalOptions(0).filter((o) => o.disabled)).toHaveLength(1);
  });

  test("вернуть из отказа могут руководитель и ответственный", () => {
    const other = { id: "m2", role: "user" as const };
    expect(toCard(record({ status: "refused" }), manager, managers).canReopen).toBe(true);
    expect(toCard(record({ status: "refused" }), boss, managers).canReopen).toBe(true);
    expect(toCard(record({ status: "refused" }), other, managers).canReopen).toBe(false);
    expect(toCard(record({ status: "sold" }), boss, managers).canReopen).toBe(false);
  });

  test("у проданной видны вылет и цена", () => {
    const sold = record({
      status: "sold",
      departure_date: "2027-02-01",
      tour_currency: "EUR",
      tour_price: 900,
    });
    expect(toCard(sold, manager, managers).sale).toBe("Вылет 01.02.2027, цена 900 EUR");
    expect(toCard(record(), manager, managers).sale).toBeNull();
  });

  test("отказ базы объясняется словами", () => {
    for (const code of ["sale_fields_required", "reason_required", "three_attempts_required"]) {
      expect(actionError(code).text).not.toMatch(/интернет/);
    }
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
