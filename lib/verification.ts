import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";

// Одноразовые коды подтверждения номера или почты.
// Код хранится только хешем (sha256 с солью), живёт 10 минут, срабатывает один раз,
// допускает не более 5 попыток и подходит только к тому номеру/почте, для которого выдан.

export type Channel = "whatsapp" | "sms" | "email";

export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
// Без паузы между выдачами можно было бы обойти лимит попыток, запрашивая новые коды.
export const RESEND_COOLDOWN_MS = 60 * 1000;

export type CodeRecord = {
  id: string;
  userId: string | null;
  channel: Channel;
  target: string;
  codeHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  attempts: number;
};

export interface CodeStore {
  insert(record: CodeRecord): Promise<void>;
  // Последний выданный код для номера/почты.
  findLatest(target: string): Promise<CodeRecord | null>;
  // Атомарно +1 к попыткам, пока их меньше max. Возвращает новое число или null, если лимит исчерпан.
  registerAttempt(id: string, max: number): Promise<number | null>;
  // Атомарно помечает код использованным. false, если уже использован.
  markUsed(id: string, at: Date): Promise<boolean>;
}

export type SendCode = (target: string, channel: Channel, code: string) => Promise<void>;

export type IssueResult = { ok: true; expiresAt: Date } | { ok: false; reason: "too_soon" };

export type VerifyResult =
  | { ok: true; userId: string | null; channel: Channel }
  | {
      ok: false;
      reason: "not_found" | "expired" | "used" | "locked" | "invalid";
      attemptsLeft?: number;
    };

export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[\s\-()]/g, "");
  return /^\+\d{10,15}$/.test(cleaned) ? cleaned : null;
}

function hashCode(salt: string, code: string) {
  return createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

function sameHash(a: string, b: string) {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createVerification(deps: {
  store: CodeStore;
  sendCode: SendCode;
  now?: () => Date;
}) {
  const { store, sendCode } = deps;
  const now = deps.now ?? (() => new Date());

  async function issueCode(
    target: string,
    channel: Channel,
    userId: string | null = null
  ): Promise<IssueResult> {
    const current = now();

    const latest = await store.findLatest(target);
    if (latest && !latest.usedAt) {
      const issuedAt = latest.expiresAt.getTime() - CODE_TTL_MS;
      if (current.getTime() - issuedAt < RESEND_COOLDOWN_MS) {
        return { ok: false, reason: "too_soon" };
      }
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const salt = randomBytes(16).toString("hex");
    const expiresAt = new Date(current.getTime() + CODE_TTL_MS);

    await store.insert({
      id: randomUUID(),
      userId,
      channel,
      target,
      codeHash: `${salt}$${hashCode(salt, code)}`,
      expiresAt,
      usedAt: null,
      attempts: 0,
    });
    await sendCode(target, channel, code);
    return { ok: true, expiresAt };
  }

  async function verifyCode(
    target: string,
    code: string,
    expectedUserId?: string
  ): Promise<VerifyResult> {
    const record = await store.findLatest(target);
    if (!record) return { ok: false, reason: "not_found" };

    // Код выдан другому пользователю: для этого пользователя его как бы нет.
    if (expectedUserId && record.userId && record.userId !== expectedUserId) {
      return { ok: false, reason: "not_found" };
    }
    if (record.usedAt) return { ok: false, reason: "used" };
    if (now().getTime() >= record.expiresAt.getTime()) return { ok: false, reason: "expired" };

    // Попытка засчитывается до проверки, чтобы параллельные запросы не обошли лимит.
    const attempts = await store.registerAttempt(record.id, MAX_ATTEMPTS);
    if (attempts === null) return { ok: false, reason: "locked" };

    const [salt, expected] = record.codeHash.split("$");
    if (!sameHash(hashCode(salt, code.trim()), expected)) {
      return { ok: false, reason: "invalid", attemptsLeft: MAX_ATTEMPTS - attempts };
    }

    const marked = await store.markUsed(record.id, now());
    if (!marked) return { ok: false, reason: "used" };
    return { ok: true, userId: record.userId, channel: record.channel };
  }

  return { issueCode, verifyCode };
}
