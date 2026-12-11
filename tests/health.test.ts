import { describe, expect, test } from "vitest";
import { checkHealth } from "@/lib/health";

const base = {
  supabaseUrl: "https://db.example.test",
  anonKey: "anon-key-value",
  version: "abc1234",
  now: () => new Date("2026-12-11T10:00:00Z"),
};
const reply = (status: number) => (async () => new Response("{}", { status })) as typeof fetch;

describe("/api/health: состояние сервиса", () => {
  test("база отвечает: 200 и ok", async () => {
    const { body, httpStatus } = await checkHealth({ ...base, fetchFn: reply(200) });
    expect(httpStatus).toBe(200);
    expect(body).toEqual({
      status: "ok",
      app: "ok",
      db: "ok",
      version: "abc1234",
      checkedAt: "2026-12-11T10:00:00.000Z",
    });
  });

  test("база отвечает ошибкой или недоступна: 503 и degraded", async () => {
    const down = (async () => {
      throw new Error("connect ECONNREFUSED db.example.test");
    }) as typeof fetch;
    for (const fetchFn of [reply(500), reply(401), down]) {
      const { body, httpStatus } = await checkHealth({ ...base, fetchFn });
      expect(httpStatus).toBe(503);
      expect(body).toMatchObject({ status: "degraded", app: "ok", db: "down" });
    }
  });

  test("зависшая база не вешает проверку", async () => {
    const hang = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as unknown as typeof fetch;
    const started = Date.now();
    const { body } = await checkHealth({ ...base, fetchFn: hang, timeoutMs: 50 });
    expect(body.db).toBe("down");
    expect(Date.now() - started).toBeLessThan(2000);
  });

  test("не настроен адрес базы: 503, не падение", async () => {
    const { body, httpStatus } = await checkHealth({ ...base, supabaseUrl: undefined, fetchFn: reply(200) });
    expect(httpStatus).toBe(503);
    expect(body.db).toBe("not_configured");
  });

  test("в ответе нет ключей, адресов и текста ошибок", async () => {
    const boom = (async () => {
      throw new Error("failed https://db.example.test key anon-key-value");
    }) as typeof fetch;
    const text = JSON.stringify((await checkHealth({ ...base, fetchFn: boom })).body);
    expect(text).not.toMatch(/anon-key-value|db\.example\.test|ECONN|failed/);
  });
});
