import { beforeEach, describe, expect, test, vi } from "vitest";
import { NEXT_MAX_AGE, safePath } from "@/lib/next-path";

const state = vi.hoisted(() => ({ cookie: undefined as string | undefined, fail: false, unverified: false }));

// Второй способ входа с неподтверждённой почтой.
const unverifiedUser = {
  email: "a@example.com",
  identities: [
    { provider: "email", identity_data: {}, last_sign_in_at: "2026-01-01" },
    { provider: "google", identity_data: { email: "a@example.com" }, last_sign_in_at: "2026-02-01" },
  ],
};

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
          : { data: { user: state.unverified ? unverifiedUser : { identities: [] } }, error: null },
      unlinkIdentity: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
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

describe("испорченный адрес и просроченное письмо", () => {
  test("адрес, который не разбирается, отклоняется без падения", () => {
    for (const raw of ["//[", "///", "//a b", "//%"]) {
      expect(safePath(raw), raw).toBeNull();
    }
  });

  test("адрес помнится сутки: письмо открывают и позже срока ссылки", () => {
    expect(NEXT_MAX_AGE).toBe(24 * 60 * 60);
  });
});

describe("/auth/callback", () => {
  beforeEach(() => {
    state.cookie = "/requests/12";
    state.fail = false;
    state.unverified = false;
  });

  test("неподтверждённая почта не теряет адрес", async () => {
    state.unverified = true;
    expect(await enter()).toBe(
      "https://example.com/login?error=unverified&next=%2Frequests%2F12"
    );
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
