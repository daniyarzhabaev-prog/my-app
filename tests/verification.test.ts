import { describe, expect, test } from "vitest";
import {
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  createVerification,
  normalizePhone,
} from "@/lib/verification";
import { MemoryCodeStore } from "./helpers/memory-store";

function setup() {
  const store = new MemoryCodeStore();
  const sent: { target: string; code: string }[] = [];
  let time = new Date("2026-11-15T12:00:00Z").getTime();
  const v = createVerification({
    store,
    sendCode: async (target, _channel, code) => {
      sent.push({ target, code });
    },
    now: () => new Date(time),
  });
  const advance = (ms: number) => {
    time += ms;
  };
  const lastCode = (target: string) => sent.filter((s) => s.target === target).at(-1)!.code;
  const wrongCode = (target: string) => (lastCode(target) === "000000" ? "111111" : "000000");
  return { store, v, sent, advance, lastCode, wrongCode };
}

const PHONE = "+77001112233";
const PHONE2 = "+77009998877";

describe("D) коды подтверждения", () => {
  test("код срабатывает один раз", async () => {
    const { v, lastCode } = setup();
    await v.issueCode(PHONE, "whatsapp");
    const code = lastCode(PHONE);
    expect((await v.verifyCode(PHONE, code)).ok).toBe(true);
    expect(await v.verifyCode(PHONE, code)).toMatchObject({ ok: false, reason: "used" });
  });

  test("после срока жизни (10 минут) не срабатывает", async () => {
    const { v, lastCode, advance } = setup();
    await v.issueCode(PHONE, "whatsapp");
    const code = lastCode(PHONE);
    advance(CODE_TTL_MS);
    expect(await v.verifyCode(PHONE, code)).toMatchObject({ ok: false, reason: "expired" });
  });

  test("за секунду до истечения срока код ещё работает", async () => {
    const { v, lastCode, advance } = setup();
    await v.issueCode(PHONE, "whatsapp");
    advance(CODE_TTL_MS - 1000);
    expect((await v.verifyCode(PHONE, lastCode(PHONE))).ok).toBe(true);
  });

  test("код для другого номера не подходит", async () => {
    const { v, lastCode } = setup();
    await v.issueCode(PHONE, "whatsapp");
    await v.issueCode(PHONE2, "whatsapp");
    const codeForFirst = lastCode(PHONE);
    // Чужой код к другому номеру: отказ (если коды случайно совпали, подставим заведомо чужой).
    const foreign = codeForFirst === lastCode(PHONE2) ? "999999" : codeForFirst;
    expect((await v.verifyCode(PHONE2, foreign)).ok).toBe(false);
    // Сам первый номер со своим кодом подтверждается.
    expect((await v.verifyCode(PHONE, codeForFirst)).ok).toBe(true);
  });

  test("код для почты не подходит к другой почте и к номеру", async () => {
    const { v, lastCode } = setup();
    await v.issueCode("a@example.com", "email");
    const code = lastCode("a@example.com");
    expect(await v.verifyCode("b@example.com", code)).toMatchObject({ ok: false, reason: "not_found" });
    expect(await v.verifyCode(PHONE, code)).toMatchObject({ ok: false, reason: "not_found" });
    expect((await v.verifyCode("a@example.com", code)).ok).toBe(true);
  });

  test("неверный код считает попытки и после 5-й блокирует даже верный код", async () => {
    const { v, lastCode, wrongCode } = setup();
    await v.issueCode(PHONE, "whatsapp");
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      expect(await v.verifyCode(PHONE, wrongCode(PHONE))).toMatchObject({
        ok: false,
        reason: "invalid",
        attemptsLeft: MAX_ATTEMPTS - i,
      });
    }
    expect(await v.verifyCode(PHONE, lastCode(PHONE))).toMatchObject({ ok: false, reason: "locked" });
  });

  test("до лимита попыток верный код после ошибок ещё проходит", async () => {
    const { v, lastCode, wrongCode } = setup();
    await v.issueCode(PHONE, "whatsapp");
    await v.verifyCode(PHONE, wrongCode(PHONE));
    await v.verifyCode(PHONE, wrongCode(PHONE));
    expect((await v.verifyCode(PHONE, lastCode(PHONE))).ok).toBe(true);
  });

  test("код хранится только хешем с солью, а не открытым текстом", async () => {
    const { v, store, lastCode } = setup();
    await v.issueCode(PHONE, "whatsapp");
    const code = lastCode(PHONE);
    const record = store.records[0];
    expect(record.codeHash).not.toContain(code);
    expect(record.codeHash).toMatch(/^[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(JSON.stringify(record)).not.toContain(`"${code}"`);
  });

  test("повторная выдача раньше чем через минуту отклоняется", async () => {
    const { v, advance } = setup();
    expect((await v.issueCode(PHONE, "whatsapp")).ok).toBe(true);
    expect(await v.issueCode(PHONE, "whatsapp")).toEqual({ ok: false, reason: "too_soon" });
    advance(RESEND_COOLDOWN_MS);
    expect((await v.issueCode(PHONE, "whatsapp")).ok).toBe(true);
  });

  test("код, выданный одному пользователю, не подтверждает другой пользователь", async () => {
    const { v, lastCode } = setup();
    await v.issueCode(PHONE, "whatsapp", "user-1");
    const code = lastCode(PHONE);
    expect(await v.verifyCode(PHONE, code, "user-2")).toMatchObject({ ok: false, reason: "not_found" });
    expect(await v.verifyCode(PHONE, code, "user-1")).toMatchObject({ ok: true, userId: "user-1" });
  });

  test("normalizePhone принимает формат E.164 и убирает пробелы", () => {
    expect(normalizePhone("+7 (700) 111-22-33")).toBe("+77001112233");
    expect(normalizePhone("87001112233")).toBeNull();
    expect(normalizePhone(123)).toBeNull();
  });
});
