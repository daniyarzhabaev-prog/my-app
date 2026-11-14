import type { Channel, CodeRecord, CodeStore } from "@/lib/verification";

// Минимальный интерфейс клиента SQL: подходит и для pg (Pool), и для PGlite в тестах.
export type SqlClient = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

const COLUMNS = "id, user_id, channel, target, code_hash, expires_at, used_at, attempts";

function toRecord(row: Record<string, unknown>): CodeRecord {
  return {
    id: row.id as string,
    userId: (row.user_id as string | null) ?? null,
    channel: row.channel as Channel,
    target: row.target as string,
    codeHash: row.code_hash as string,
    expiresAt: new Date(row.expires_at as string | Date),
    usedAt: row.used_at ? new Date(row.used_at as string | Date) : null,
    attempts: Number(row.attempts),
  };
}

export class SqlCodeStore implements CodeStore {
  constructor(private db: SqlClient) {}

  async insert(r: CodeRecord) {
    await this.db.query(
      `insert into public.verification_codes (${COLUMNS}) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        r.id,
        r.userId,
        r.channel,
        r.target,
        r.codeHash,
        r.expiresAt.toISOString(),
        r.usedAt ? r.usedAt.toISOString() : null,
        r.attempts,
      ]
    );
  }

  async findLatest(target: string) {
    const { rows } = await this.db.query(
      `select ${COLUMNS} from public.verification_codes
       where target = $1 order by expires_at desc limit 1`,
      [target]
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async registerAttempt(id: string, max: number) {
    const { rows } = await this.db.query(
      `update public.verification_codes set attempts = attempts + 1
       where id = $1 and attempts < $2 returning attempts`,
      [id, max]
    );
    return rows[0] ? Number(rows[0].attempts) : null;
  }

  async markUsed(id: string, at: Date) {
    const { rows } = await this.db.query(
      `update public.verification_codes set used_at = $2
       where id = $1 and used_at is null returning id`,
      [id, at.toISOString()]
    );
    return rows.length > 0;
  }
}

// Записывает подтверждённый номер в профиль. Роли в profiles менять нельзя
// никому из браузера, поэтому делаем это на сервере.
export async function confirmPhone(db: SqlClient, userId: string, phone: string) {
  await db.query(
    `update public.profiles set phone = $2, phone_verified_at = now() where id = $1`,
    [userId, phone]
  );
}
