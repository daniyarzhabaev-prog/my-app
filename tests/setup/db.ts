import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");

// Поднимает чистый PGlite, ставит заглушки Supabase (auth.users, auth.uid(), роли)
// и применяет файлы из supabase/migrations по порядку имён: все или только до `before`.
export async function createDb(before?: string): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(join(__dirname, "stubs.sql"), "utf8"));

  const dir = join(root, "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql") && (!before || f < before)).sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(dir, file), "utf8"));
    } catch (e) {
      throw new Error(`Миграция ${file} не применилась: ${(e as Error).message}`);
    }
  }
  return db;
}
