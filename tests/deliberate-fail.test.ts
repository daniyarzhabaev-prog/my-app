import { expect, test } from "vitest";

// Нарочно падающий тест: проверяем, что защита main не даст слить красный PR.
test("нарочно падает", () => {
  expect(1 + 1).toBe(3);
});
