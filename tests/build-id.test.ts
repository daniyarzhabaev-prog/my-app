import { describe, expect, test } from "vitest";
import { buildId } from "@/lib/build-id";

describe("ID сборки в подвале", () => {
  test("на Vercel показываем ID деплоя", () => {
    expect(buildId({ VERCEL_DEPLOYMENT_ID: "dpl_ABC123" })).toBe("dpl_ABC123");
  });

  test("без Vercel показываем local", () => {
    expect(buildId({})).toBe("local");
  });

  test("пустое значение тоже local", () => {
    expect(buildId({ VERCEL_DEPLOYMENT_ID: "" })).toBe("local");
  });
});
