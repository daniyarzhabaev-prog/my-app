// /api/health по-настоящему: поднимаем «базу» на локальном порту, останавливаем и поднимаем снова.
import http from "node:http";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => {} }));
import { GET } from "@/app/api/health/route";

let db: http.Server | null = null;
let port = 0;

const startDb = (onPort?: number) =>
  new Promise<void>((resolve) => {
    db = http.createServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
    });
    db.listen(onPort ?? 0, "127.0.0.1", () => {
      port = (db!.address() as { port: number }).port;
      resolve();
    });
  });
const stopDb = () =>
  new Promise<void>((resolve) => (db ? db.close(() => resolve()) : resolve()));

const call = async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${port}`;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
  const res = await GET();
  return { status: res.status, body: await res.json() };
};

describe("/api/health: честный ответ про базу", () => {
  beforeEach(startDb);
  afterEach(stopDb);

  test("база работает: 200 и ok", async () => {
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body).toMatchObject({ status: "ok", app: "ok", db: "ok" });
  });

  test("базу остановили: 503 и db down, потом запустили: снова 200 и ok", async () => {
    const before = await call();
    expect(before.status).toBe(200);

    const usedPort = port;
    await stopDb();
    const during = await call();
    expect(during.status).toBe(503);
    expect(during.body).toMatchObject({ status: "degraded", app: "ok", db: "down" });

    await startDb(usedPort);
    const after = await call();
    expect(after.status).toBe(200);
    expect(after.body).toMatchObject({ status: "ok", db: "ok" });
  });
});
