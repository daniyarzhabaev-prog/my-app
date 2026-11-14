import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { SqlCodeStore, confirmPhone } from "@/lib/code-store-pg";
import { createVerification } from "@/lib/verification";
import { createDb } from "./setup/db";

describe("D) таблица verification_codes и SQL-хранилище (PGlite, все миграции)", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createDb();
  });
  afterEach(async () => {
    await db.close();
  });

  test("выдача, проверка и повторное использование через реальную таблицу", async () => {
    const sent: string[] = [];
    const v = createVerification({
      store: new SqlCodeStore(db),
      sendCode: async (_t, _c, code) => {
        sent.push(code);
      },
    });
    await v.issueCode("+77001112233", "whatsapp");
    expect((await v.verifyCode("+77001112233", sent[0])).ok).toBe(true);
    expect(await v.verifyCode("+77001112233", sent[0])).toMatchObject({ ok: false, reason: "used" });

    const { rows } = await db.query<{ code_hash: string; attempts: number }>(
      "select code_hash, attempts from public.verification_codes"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].code_hash).not.toContain(sent[0]);
  });

  test("anon и authenticated не могут читать и писать verification_codes", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await expect(db.query("select * from public.verification_codes")).rejects.toThrow(/permission denied/i);
      await expect(
        db.query(
          "insert into public.verification_codes (channel, target, code_hash, expires_at) values ('sms', '+7', 'x', now())"
        )
      ).rejects.toThrow(/permission denied/i);
      await db.exec("reset role");
    }
  });

  test("confirmPhone пишет номер и время подтверждения в профиль", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into auth.users (email) values ('a@example.com') returning id"
    );
    await confirmPhone(db, rows[0].id, "+77001112233");
    const p = await db.query<{ phone: string; phone_verified_at: unknown }>(
      "select phone, phone_verified_at from public.profiles where id = $1",
      [rows[0].id]
    );
    expect(p.rows[0].phone).toBe("+77001112233");
    expect(p.rows[0].phone_verified_at).not.toBeNull();
  });
});
