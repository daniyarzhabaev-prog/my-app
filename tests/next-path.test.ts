import { beforeEach, describe, expect, test, vi } from "vitest";
import { safePath } from "@/lib/next-path";

const state = vi.hoisted(() => ({ cookie: undefined as string | undefined, fail: false }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (state.cookie === undefined ? undefined : { value: state.cookie }),
    delete: () => {
      state.cookie = undefined;
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      exchangeCodeForSession: async () =>
        state.fail
          ? { data: {}, error: new Error("bad code") }
          : { data: { user: { identities: [] } }, error: null },
    },
  }),
}));

import { GET } from "@/app/auth/callback/route";

const enter = async () =>
  (await GET(new Request("https://example.com/auth/callback?code=x"))).headers.get("location");

describe("куда вернуть после входа", () => {
  test("внутренние адреса принимаются", () => {
    expect(safePath("/requests/12")).toBe("/requests/12");
    expect(safePath("/requests?a=1")).toBe("/requests?a=1");
  });

  test("чужие сайты и служебные адреса отклоняются", () => {
    for (const raw of [
      "https://evil.com",
      "//evil.com",
      "/\\evil.com",
      "/\t/evil.com",
      "/.//evil.com",
      "requests",
      "/login",
      "/auth/callback",
      "/api/phone/start",
      "",
      null,
    ]) {
      expect(safePath(raw), String(raw)).toBeNull();
    }
  });
});

describe("/auth/callback", () => {
  beforeEach(() => {
    state.cookie = "/requests/12";
    state.fail = false;
  });

  test("после входа открывает запомненный адрес и забывает его", async () => {
    expect(await enter()).toBe("https://example.com/requests/12");
    expect(state.cookie).toBeUndefined();
  });

  test("без адреса или с чужим адресом ведёт на главную", async () => {
    state.cookie = undefined;
    expect(await enter()).toBe("https://example.com/");
    state.cookie = "//evil.com";
    expect(await enter()).toBe("https://example.com/");
  });

  test("ошибка входа не теряет адрес", async () => {
    state.fail = true;
    expect(await enter()).toBe("https://example.com/login?error=auth&next=%2Frequests%2F12");
  });
});
