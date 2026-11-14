import { describe, expect, test } from "vitest";
import { canLinkIdentity } from "@/lib/link-identity";

const account = { email: "agent@example.com", phone: "+77001112233" };

describe("C) canLinkIdentity: привязка только подтверждённого", () => {
  test("неподтверждённый способ входа не привязывается, даже если почта совпадает", () => {
    expect(
      canLinkIdentity(account, { provider: "google", email: "agent@example.com", verified: false })
    ).toBe(false);
  });

  test("подтверждённый способ входа с той же почтой привязывается", () => {
    expect(
      canLinkIdentity(account, { provider: "google", email: "agent@example.com", verified: true })
    ).toBe(true);
  });

  test("регистр и пробелы в почте не мешают", () => {
    expect(
      canLinkIdentity(account, { provider: "google", email: " Agent@Example.COM ", verified: true })
    ).toBe(true);
  });

  test("подтверждённый номер, совпадающий с аккаунтом, привязывается", () => {
    expect(
      canLinkIdentity(account, { provider: "phone", phone: "+77001112233", verified: true })
    ).toBe(true);
  });

  test("подтверждённый, но другая почта или номер: не привязывается", () => {
    expect(
      canLinkIdentity(account, { provider: "google", email: "other@example.com", verified: true })
    ).toBe(false);
    expect(
      canLinkIdentity(account, { provider: "phone", phone: "+70000000000", verified: true })
    ).toBe(false);
  });

  test("если у аккаунта нет почты и номера, привязывать не к чему", () => {
    expect(canLinkIdentity({}, { provider: "google", email: "a@b.c", verified: true })).toBe(false);
  });
});
