import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

test("vitest и PGlite запускаются", async () => {
  const db = new PGlite();
  const res = await db.query<{ n: number }>("select 1 as n");
  expect(res.rows[0].n).toBe(1);
  await db.close();
});
