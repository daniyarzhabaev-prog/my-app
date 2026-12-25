import { describe, expect, test } from "vitest";
import { isEnabled } from "@/lib/flags";
import { statusSummary } from "@/lib/requests";

describe("фича-флаг", () => {
  test("по умолчанию функция выключена", () => {
    expect(isEnabled("statusSummary", {})).toBe(false);
  });

  test("включается только значением 1", () => {
    expect(isEnabled("statusSummary", { FEATURE_STATUS_SUMMARY: "1" })).toBe(true);
    expect(isEnabled("statusSummary", { FEATURE_STATUS_SUMMARY: "true" })).toBe(false);
    expect(isEnabled("statusSummary", { FEATURE_STATUS_SUMMARY: "" })).toBe(false);
  });
});

describe("счётчики по статусам", () => {
  test("считает заявки в каждом статусе, пустые статусы дают ноль", () => {
    const summary = statusSummary([
      { status: "new" },
      { status: "new" },
      { status: "work" },
      { status: "sold" },
    ]);
    expect(summary.map((s) => [s.label, s.count])).toEqual([
      ["Новая", 2],
      ["В работе", 1],
      ["Продан", 1],
      ["Отказ", 0],
    ]);
  });

  test("без заявок все счётчики нулевые", () => {
    expect(statusSummary([]).every((s) => s.count === 0)).toBe(true);
  });
});
