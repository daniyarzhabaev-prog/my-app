// Таблица статусов (docs/statuses.md): каждый статус × каждое действие.
// Разрешённый переход меняет статус как записано, остальные база отклоняет и ничего не трогает.
import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { actions, createCase, type Action, type Case, type Status } from "./helpers/request-case";

type Expected = { to: Status } | { error: RegExp };

const to = (status: Status): Expected => ({ to: status });
const wrong: Expected = { error: /wrong_status/ };
const taken: Expected = { error: /cannot_take/ };

const TABLE: Record<Status, Record<Action, Expected>> = {
  new: {
    assign: to("new"), take: to("work"), substatus: wrong, attempt: wrong,
    sell: wrong, refuse: wrong, reopen: wrong,
  },
  work: {
    assign: to("work"), take: taken, substatus: to("work"), attempt: to("work"),
    sell: to("sold"), refuse: to("refused"), reopen: wrong,
  },
  // Конечный статус: отсюда никуда.
  sold: {
    assign: wrong, take: taken, substatus: wrong, attempt: wrong,
    sell: wrong, refuse: wrong, reopen: wrong,
  },
  // Отказ возвращается в работу только действием «Вернуть в работу».
  refused: {
    assign: wrong, take: taken, substatus: wrong, attempt: wrong,
    sell: wrong, refuse: wrong, reopen: to("work"),
  },
};

describe("таблица статусов", () => {
  let c: Case;
  let db: PGlite;
  beforeEach(async () => {
    c = await createCase();
    db = c.db;
  });
  afterEach(async () => {
    await db.close();
  });

  for (const [from, row] of Object.entries(TABLE) as [Status, Record<Action, Expected>][]) {
    for (const [action, expected] of Object.entries(row) as [Action, Expected][]) {
      const result = "to" in expected ? `переходит в ${expected.to}` : "запрещено";
      test(`${from} + ${action}: ${result}`, async () => {
        await c.goTo(from);
        const before = await c.snapshot();
        if ("to" in expected) {
          await actions[action](c);
          expect((await c.snapshot()).status).toBe(expected.to);
        } else {
          await expect(actions[action](c)).rejects.toThrow(expected.error);
          expect(await c.snapshot()).toEqual(before);
        }
      });
    }
  }

  test("нет заявки + создать: появляется new", async () => {
    expect((await c.snapshot()).status).toBe("new");
  });

  test("нет заявки + создать без телефона: запрещено", async () => {
    await c.loginAs("boss");
    await expect(c.call("create_inquiry", crypto.randomUUID(), "А", "  ")).rejects.toThrow(
      /phone_required/
    );
  });

  test("прямое изменение статуса мимо функций ничего не меняет", async () => {
    for (const status of ["sold", "refused"] as const) {
      await c.goTo(status);
      for (const who of ["boss", "manager"] as const) {
        await c.loginAs(who);
        await db.query("update public.inquiries set status = 'work' where id = $1", [c.id]);
        expect((await c.snapshot()).status).toBe(status);
      }
      await db.close();
      c = await createCase();
      db = c.db;
    }
  });
});
