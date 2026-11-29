import { describe, expect, test } from "vitest";
import { emptyText, isTodo, listTitle, toRow, type RequestRecord } from "@/lib/requests";
import { createDb } from "./setup/db";

const record = (patch: Partial<RequestRecord> = {}): RequestRecord => ({
  number: 1,
  tourist_name: "Айгерим",
  status: "new",
  substatus: null,
  next_reminder_at: null,
  refusal_reason: null,
  owner_id: null,
  inquiry_contacts: { request_text: "Турция на двоих" },
  ...patch,
});
const managers = new Map([["m1", "manager@example.com"]]);

describe("строка списка", () => {
  test("руководитель видит запрос и что нужно назначить менеджера", () => {
    expect(toRow(record(), "admin", managers)).toMatchObject({
      query: "Турция на двоих",
      manager: "Без менеджера",
      status: "Новая",
      next: "Нужно назначить менеджера",
    });
  });

  test("менеджеру запрос не показывается до взятия", () => {
    const row = toRow(record({ owner_id: "m1" }), "user", managers);
    expect(row.query).toBe("Запрос откроется после «Взять в работу»");
    expect(row.next).toBe("Ждёт, пока менеджер возьмёт");
  });

  test("в работе: подстатус и дата напоминания по Алматы", () => {
    const row = toRow(
      record({
        status: "work",
        owner_id: "m1",
        substatus: "call_back",
        next_reminder_at: "2026-12-01T20:00:00Z",
      }),
      "user",
      managers
    );
    expect(row.status).toBe("В работе · Перезвонить");
    expect(row.next).toBe("Напомнить 02.12");
    expect(row.manager).toBe("manager@example.com");
  });

  test("отказ показывает причину, пустой запрос так и назван", () => {
    const row = toRow(
      record({ status: "refused", refusal_reason: "duplicate", inquiry_contacts: null }),
      "admin",
      managers
    );
    expect(row.status).toBe("Отказ · Дубль");
    expect(row.query).toBe("Запрос не указан");
  });
});

describe("какой список и что писать, когда пусто", () => {
  test("проданные и отказы не попадают в список дел", () => {
    expect((["new", "work", "sold", "refused"] as const).filter(isTodo)).toEqual(["new", "work"]);
  });

  test("заголовки и тексты пустого списка по ролям", () => {
    expect(listTitle("all", "user")).toBe("Мои заявки");
    expect(listTitle("all", "admin")).toBe("Все заявки");
    expect(emptyText("admin", 0)).toBe("Заявок пока нет");
    expect(emptyText("user", 0)).toBe("Вам пока не назначены заявки");
    expect(emptyText("user", 2)).toBe("Незакрытых дел нет");
  });
});

describe("номер заявки", () => {
  test("старые и новые заявки получают разные номера", async () => {
    const db = await createDb("20261129150000");
    const insert = (name: string) =>
      db.query(
        `insert into public.inquiries (season_id, tourist_name, contact, channel)
         select id, $1, '+77000000000', 'whatsapp' from public.seasons where is_active`,
        [name]
      );
    await insert("до миграции");
    const { readFileSync } = await import("node:fs");
    await db.exec(readFileSync("supabase/migrations/20261129150000_request_number.sql", "utf8"));
    await insert("после миграции");
    const { rows } = await db.query<{ number: number }>(
      "select number from public.inquiries order by number"
    );
    expect(rows.map((r) => Number(r.number))).toEqual([1, 2]);
  });
});
