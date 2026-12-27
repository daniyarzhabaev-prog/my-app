import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createCase, type Case } from "./helpers/request-case";

const key = (n: number) => `22222222-2222-2222-2222-${String(n).padStart(12, "0")}`;

describe("платежи туриста: база", () => {
  let c: Case;
  let method: string;
  let cash: string;

  // Читает в обход RLS и возвращает прежнюю роль.
  async function read<T>(sql: string) {
    await c.db.exec("reset role");
    const { rows } = await c.db.query<T>(sql);
    await c.db.exec("set role authenticated");
    return rows;
  }
  const inquiry = async () =>
    (await read<Record<string, unknown>>("select * from public.inquiries"))[0];
  const rest = async () =>
    Number((await read<{ r: string }>(`select public.payment_rest('${c.id}') as r`))[0].r);

  async function pay(n: number, kzt: number, rate: number | null = 500, via = method, currency = "USD") {
    return (
      await c.call("add_payment", key(n), c.id, "Иванов", "900101300123", "2026-12-01", kzt, rate, via, currency)
    ).rows[0].result;
  }

  beforeEach(async () => {
    c = await createCase();
    await c.goTo("sold"); // тур 2000 USD
    const rows = await read<{ id: string; name: string }>("select id, name from public.payment_methods");
    method = rows.find((r) => r.name === "Kaspi Gold")!.id;
    cash = rows.find((r) => r.name === "Наличные")!.id;
    await c.loginAs("manager");
  });
  afterEach(async () => {
    await c.db.close();
  });

  test("продажа присваивает номер договора ДДММГГ-1", async () => {
    const q = await inquiry();
    expect(q.contract_number).toMatch(/^\d{6}-1$/);
    expect(q.contract_none).toBe(false);
  });

  test("платеж менеджера ждет подтверждения и не уменьшает остаток", async () => {
    const id = await pay(1, 100000);
    expect(await rest()).toBe(2000);
    await expect(c.call("confirm_payment", id)).rejects.toThrow("no_access");
    await c.loginAs("boss");
    await c.call("confirm_payment", id);
    expect(await rest()).toBe(1800);
    await expect(c.call("confirm_payment", id)).rejects.toThrow("wrong_status");
  });

  test("повтор с тем же ключом не создает дубль", async () => {
    expect(await pay(1, 100000)).toBe(await pay(1, 100000));
    expect(await read("select id from public.payments")).toHaveLength(1);
  });

  test("проверки полей и округление до сотых", async () => {
    await expect(pay(1, 0)).rejects.toThrow("amount_required");
    await expect(pay(1, 100, null)).rejects.toThrow("rate_required");
    await expect(
      c.call("add_payment", key(1), c.id, "Иванов", "123", "2026-12-01", 100, 500, method, "USD")
    ).rejects.toThrow("iin_invalid");
    await expect(
      c.call("add_payment", key(1), c.id, "Иванов", "900101300123", "2100-01-01", 100, 500, method, "USD")
    ).rejects.toThrow("date_invalid");
    await pay(2, 100000, 517);
    expect((await read<{ a: string }>("select amount_cur as a from public.payments"))[0].a).toBe("193.42");
  });

  test("менеджер не видит комиссию банка, чужой менеджер не видит платежи", async () => {
    await pay(1, 100000);
    expect((await c.db.query("select * from public.payment_fees")).rows).toHaveLength(0);
    expect((await c.db.query("select * from public.payment_method_rates")).rows).toHaveLength(0);
    expect((await c.db.query("select * from public.payments")).rows).toHaveLength(1);
    await c.loginAs("other");
    expect((await c.db.query("select * from public.payments")).rows).toHaveLength(0);
    await expect(pay(2, 100)).rejects.toThrow("no_access");
    await c.loginAs("boss");
    expect((await c.db.query("select fee_kzt from public.payment_fees")).rows).toEqual([
      { fee_kzt: "950.00" },
    ]);
  });

  test("напрямую в таблицу платежей писать нельзя", async () => {
    await expect(c.db.query("delete from public.payments")).rejects.toThrow("permission denied");
    await expect(c.db.query("update public.payment_method_rates set pct = 0")).rejects.toThrow(
      "permission denied"
    );
  });

  test("новая ставка не меняет старые платежи", async () => {
    await pay(1, 100000);
    await c.loginAs("boss");
    await c.call("save_payment_method", method, "Kaspi Gold", "Kaspi Bank", 2, true);
    await pay(2, 100000);
    expect(await read("select pct from public.payment_fees order by pct")).toEqual([
      { pct: "0.95" },
      { pct: "2.00" },
    ]);
  });

  test("отклонение только с причиной", async () => {
    const id = await pay(1, 1000000);
    await c.loginAs("boss");
    await expect(c.call("reject_payment", id, " ")).rejects.toThrow("reason_required");
    await c.call("reject_payment", id, "Лишний ноль");
    expect(await rest()).toBe(2000);
  });

  test("отмена платежа снимает «Оплачено полностью» и хранит историю", async () => {
    await c.loginAs("boss");
    const id = await pay(1, 1000000, 500, cash);
    await c.call("mark_paid_full", c.id);
    expect((await inquiry()).paid_full).toBe("done");
    await c.call("cancel_payment", id, "Ошибка");
    expect((await inquiry()).paid_full).toBeNull();
    expect(await rest()).toBe(2000);
    expect(await read("select action from public.payment_history")).toEqual([{ action: "cancel" }]);
  });

  test("менеджер отмечает полную оплату, руководитель подтверждает", async () => {
    await expect(c.call("mark_paid_full", c.id)).rejects.toThrow("has_debt");
    const id = await pay(1, 1000000);
    await c.loginAs("boss");
    await c.call("confirm_payment", id);
    await c.loginAs("manager");
    await c.call("mark_paid_full", c.id);
    expect((await inquiry()).paid_full).toBe("requested");
    await c.loginAs("boss");
    await c.call("confirm_paid_full", c.id);
    expect((await inquiry()).paid_full).toBe("done");
  });

  test("маленький остаток закрывает только руководитель", async () => {
    await c.loginAs("boss");
    await pay(1, 999990);
    await expect(c.call("mark_paid_full", c.id)).rejects.toThrow("has_debt");
    await c.call("close_rest", c.id);
    expect((await inquiry()).paid_full).toBe("done");
    await c.loginAs("manager");
    await expect(c.call("close_rest", c.id)).rejects.toThrow("no_access");
  });

  test("цена: менеджер предлагает, второй запрос нельзя, руководитель согласует", async () => {
    await c.call("request_price", c.id, 2100, "Доплата за номер", "USD");
    expect(Number((await inquiry()).tour_price)).toBe(2000);
    await expect(c.call("request_price", c.id, 2200, "Еще", "USD")).rejects.toThrow("price_pending");
    const [{ id }] = await read<{ id: string }>("select id from public.price_requests");
    await expect(c.call("decide_price", id, true)).rejects.toThrow("no_access");
    await c.loginAs("boss");
    await expect(c.call("decide_price", id, false)).rejects.toThrow("reason_required");
    await c.call("decide_price", id, true);
    expect(Number((await inquiry()).tour_price)).toBe(2100);
  });

  test("смена валюты требует курс каждого платежа", async () => {
    await c.loginAs("boss");
    const id = await pay(1, 100000, 540);
    await expect(c.call("change_currency", c.id, "EUR", 1800, "{}")).rejects.toThrow("rate_required");
    await c.call("change_currency", c.id, "EUR", 1800, JSON.stringify({ [id]: 500 }));
    expect(await rest()).toBe(1600);
    expect((await inquiry()).tour_currency).toBe("EUR");
  });

  test("тур в тенге: курс не нужен", async () => {
    await c.loginAs("boss");
    await c.call("change_currency", c.id, "KZT", 500000, "{}");
    await pay(1, 100000, null, method, "KZT");
    expect(await rest()).toBe(400000);
  });

  test("график заменяется целиком, чек отмечается один раз", async () => {
    const rows = JSON.stringify([{ date: "2027-01-05", amount: 500 }]);
    await c.call("save_payment_schedule", c.id, rows);
    await c.call("save_payment_schedule", c.id, rows);
    expect(await read("select amount from public.payment_schedule")).toEqual([{ amount: "500.00" }]);
    const id = await pay(1, 100);
    await c.call("mark_receipt", id);
    const [first] = await read<{ receipt_at: Date }>("select receipt_at from public.payments");
    await c.call("mark_receipt", id);
    expect((await read("select receipt_at from public.payments"))[0]).toEqual(first);
  });

  test("менеджер не может подделать договор или оплату прямой записью заявки", async () => {
    const [season] = await read<{ id: string }>("select id from public.seasons where is_active");
    const insert = (column: string, value: string) =>
      c.db.query(
        `insert into public.inquiries (season_id, tourist_name, contact, channel, ${column})
         values ('${season.id}', 'x', '+7', 'whatsapp', ${value})`
      );
    await expect(insert("contract_number", "'271226-9'")).rejects.toThrow("row-level security");
    await expect(insert("paid_full", "'done'")).rejects.toThrow("row-level security");
    await expect(insert("paid_full_rest", "999")).rejects.toThrow("row-level security");
  });

  test("повтор с измененной суммой не теряется молча", async () => {
    await pay(1, 100000);
    await expect(pay(1, 200000)).rejects.toThrow("payment_exists");
  });

  test("устаревшая страница не запишет платеж в чужой валюте", async () => {
    await expect(pay(1, 100000, 1, method, "KZT")).rejects.toThrow("currency_changed");
  });

  test("NaN не принимается", async () => {
    await expect(pay(1, Number.NaN)).rejects.toThrow();
    await expect(c.call("request_price", c.id, "NaN", "x", "USD")).rejects.toThrow();
  });

  test("смена валюты очищает график и хранит старый в истории", async () => {
    await c.call("save_payment_schedule", c.id, JSON.stringify([{ date: "2027-01-05", amount: 500 }]));
    await c.loginAs("boss");
    await c.call("change_currency", c.id, "KZT", 500000, "{}");
    expect(await read("select * from public.payment_schedule")).toHaveLength(0);
    const [h] = await read<{ n: number }>(
      "select jsonb_array_length(old->'schedule') as n from public.payment_history"
    );
    expect(h.n).toBe(1);
  });
});
