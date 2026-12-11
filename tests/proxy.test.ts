import { beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ claims: null as unknown }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: state.claims ? { claims: state.claims } : null }) },
  }),
}));

import { updateSession } from "@/lib/supabase/proxy";

const call = (path: string, method = "GET") =>
  updateSession(new NextRequest(`https://example.com${path}`, { method }));

const isRedirectToLogin = (res: Response) =>
  res.status >= 300 && res.status < 400 && new URL(res.headers.get("location") ?? "", "https://example.com").pathname === "/login";

describe("proxy: доступ без сессии", () => {
  beforeEach(() => {
    state.claims = null;
  });

  test("POST на /api/hooks/send-sms без сессии НЕ редиректится на /login", async () => {
    const res = await call("/api/hooks/send-sms", "POST");
    expect(isRedirectToLogin(res)).toBe(false);
    expect(res.headers.get("location")).toBeNull();
  });

  test("запросы без сессии на / и /admin по-прежнему редиректятся на /login", async () => {
    expect(isRedirectToLogin(await call("/"))).toBe(true);
    expect(isRedirectToLogin(await call("/admin"))).toBe(true);
  });

  test("публичен только префикс /api/hooks/: остальное API закрыто", async () => {
    expect(isRedirectToLogin(await call("/api/phone/start", "POST"))).toBe(true);
    expect(isRedirectToLogin(await call("/api/hooks", "POST"))).toBe(true);
    expect(isRedirectToLogin(await call("/api/hooks-evil/x", "POST"))).toBe(true);
  });

  test("/api/health открыт без входа, похожие адреса закрыты", async () => {
    expect(isRedirectToLogin(await call("/api/health"))).toBe(false);
    expect(isRedirectToLogin(await call("/api/health/db"))).toBe(true);
    expect(isRedirectToLogin(await call("/api/healthz"))).toBe(true);
  });

  test("/login и /auth/callback остаются публичными", async () => {
    expect(isRedirectToLogin(await call("/login"))).toBe(false);
    expect(isRedirectToLogin(await call("/auth/callback"))).toBe(false);
  });

  test("адрес, куда шли, передаётся на страницу входа", async () => {
    const location = async (path: string) => new URL((await call(path)).headers.get("location")!);
    expect((await location("/requests/12")).searchParams.get("next")).toBe("/requests/12");
    expect((await location("/")).search).toBe("");
    expect((await location("/api/phone/start")).search).toBe("");
  });

  test("с сессией главная доступна", async () => {
    state.claims = { sub: "user-1" };
    expect(isRedirectToLogin(await call("/"))).toBe(false);
  });
});
