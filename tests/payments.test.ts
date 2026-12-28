import { describe, expect, test } from "vitest";
import {
  feeTotals,
  inCurrency,
  missingPayment,
  overdue,
  parseNumberInput,
  paymentState,
  periodRange,
  summary,
} from "@/lib/payments";

describe("платежи туриста: расчеты", () => {
  test("пример из спецификации: 2000, оплата 100 000 по 500, остаток 1800", () => {
    expect(inCurrency("USD", 100000, 500)).toBe(200);
    expect(inCurrency("USD", 100000, 517)).toBe(193.42);
    expect(inCurrency("KZT", 100000, null)).toBe(100000);
    const s = summary(2000, [
      { status: "confirmed", amount_cur: 200, amount_kzt: 100000 },
      { status: "pending", amount_cur: 500, amount_kzt: 250000 },
    ]);
    expect(s).toEqual({ paid: 200, paidKzt: 100000, rest: 1800 });
  });

  test("переплата дает отрицательный остаток", () => {
    expect(summary(100, [{ status: "confirmed", amount_cur: 120, amount_kzt: 1 }]).rest).toBe(-20);
  });

  test("просрочка по графику: 500 к 5 января, оплачено 300", () => {
    const rows = [
      { due_date: "2027-01-05", amount: 500 },
      { due_date: "2027-02-01", amount: 1500 },
    ];
    expect(overdue(rows, 2000, 300, "2027-01-05")).toBe(0);
    expect(overdue(rows, 2000, 300, "2027-01-06")).toBe(200);
    expect(overdue(rows, 400, 300, "2027-03-01")).toBe(100);
  });

  test("подстатус оплаты", () => {
    expect(paymentState(null, 0)).toBe("Не оплачено");
    expect(paymentState(null, 5)).toBe("Оплачено частично");
    expect(paymentState("done", 5)).toBe("Оплачено полностью");
  });

  test("поля платежа: курс не нужен в тенге, дата не в будущем", () => {
    const form = { name: "А", iin: "900101300123", date: "2027-01-02", kzt: "1 000", rate: "", method: "m" };
    expect(missingPayment(form, "KZT", "2027-01-02").rate).toBe(false);
    expect(missingPayment(form, "USD", "2027-01-02").rate).toBe(true);
    expect(missingPayment(form, "USD", "2027-01-01").date).toBe(true);
    expect(parseNumberInput("517,5")).toBe(517.5);
    expect(parseNumberInput("0")).toBeNull();
    expect(parseNumberInput("100.000")).toBeNull();
    expect(parseNumberInput("517,5525", 4)).toBe(517.5525);
  });

  test("периоды отчета по комиссиям", () => {
    expect(periodRange("week", "2027-01-03")).toMatchObject({ from: "2026-12-28", to: "2027-01-03" });
    expect(periodRange("last", "2027-01-15")).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("custom", "2027-01-15", "2027-02-01", "2027-01-01").error).toBe(true);
  });

  test("комиссии: ожидающие отдельно, отклоненные не считаются", () => {
    const rows = [
      { status: "confirmed", method: "Kaspi Gold", fee: 950 },
      { status: "pending", method: "Kaspi Gold", fee: 100 },
      { status: "rejected", method: "Kaspi Gold", fee: 5 },
    ];
    expect(feeTotals(rows)).toEqual({
      total: 950,
      pending: 100,
      byMethod: [{ method: "Kaspi Gold", fee: 950 }],
    });
  });
});
