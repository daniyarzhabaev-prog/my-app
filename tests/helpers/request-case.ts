// Одна заявка в чистой базе со всеми миграциями: общая заготовка для тестов статусов.
import type { PGlite } from "@electric-sql/pglite";
import { createDb } from "../setup/db";

const USERS = {
  boss: "00000000-0000-0000-0000-00000000000a",
  manager: "00000000-0000-0000-0000-00000000000b",
  other: "00000000-0000-0000-0000-00000000000c",
};
export const KEY = "11111111-1111-1111-1111-111111111111";

export type Status = "new" | "work" | "sold" | "refused";
type Who = keyof typeof USERS;

export async function createCase() {
  const db: PGlite = await createDb();
  for (const id of Object.values(USERS)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test`]);
  }
  await db.query("update public.profiles set role = 'admin' where id = $1", [USERS.boss]);
  // Supabase выдаёт эти права сам, в PGlite их надо выдать вручную.
  await db.exec("grant select, insert, update, delete on public.inquiries to authenticated");

  async function loginAs(who: Who) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [USERS[who]]);
    await db.exec("set role authenticated");
  }
  const call = (fn: string, ...args: unknown[]) =>
    db.query<{ result: string }>(
      `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")}) as result`,
      args
    );
  const create = async () => {
    await loginAs("boss");
    return (await call("create_inquiry", KEY, "Турист", "+77000000001", "Египет", USERS.manager))
      .rows[0].result;
  };
  const id = await create();

  // Всё, что может поменять действие. Читается в обход RLS.
  async function snapshot() {
    await db.exec("reset role");
    const { rows } = await db.query<Record<string, unknown> & { status: Status }>(
      `select i.*, (select count(*)::int from public.contact_attempts a where a.inquiry_id = i.id) as attempts
       from public.inquiries i where i.id = $1`,
      [id]
    );
    await db.exec("set role authenticated");
    return rows[0];
  }

  // Доводит новую заявку до нужного статуса только разрешёнными действиями.
  async function goTo(status: Status) {
    if (status === "new") return;
    await loginAs("manager");
    await call("take_inquiry", id);
    if (status === "sold") await call("sell_inquiry", id, "2027-02-01", "USD", 2000);
    if (status === "refused") await call("refuse_inquiry", id, "other");
  }

  return { db, id, users: USERS, loginAs, call, create, snapshot, goTo };
}

export type Case = Awaited<ReturnType<typeof createCase>>;

const asManager = (fn: string, ...args: unknown[]) => async (c: Case) => {
  await c.loginAs("manager");
  await c.call(fn, c.id, ...args);
};

// Действия из таблицы статусов, каждое от того, кому оно разрешено.
export const actions = {
  assign: async (c: Case) => {
    await c.loginAs("boss");
    await c.call("assign_inquiry", c.id, c.users.other);
  },
  take: asManager("take_inquiry"),
  substatus: asManager("save_substatus", "call_back", "2027-01-10T10:00:00Z"),
  attempt: asManager("add_attempt"),
  sell: asManager("sell_inquiry", "2027-02-01", "USD", 2000),
  refuse: asManager("refuse_inquiry", "other"),
  reopen: asManager("reopen_inquiry"),
};

export type Action = keyof typeof actions;
