import "server-only";
import { Pool } from "pg";

// Прямое серверное подключение к Postgres для закрытой таблицы verification_codes.
// DATABASE_URL лежит только в .env.local и в Environment Variables на Vercel,
// в браузер не попадает. service_role не используется.
const globalForPool = globalThis as unknown as { __pgPool?: Pool };

export function getServerDb(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL не задан");
  globalForPool.__pgPool ??= new Pool({ connectionString: url, max: 3 });
  return globalForPool.__pgPool;
}
