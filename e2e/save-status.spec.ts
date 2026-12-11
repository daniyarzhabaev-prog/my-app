import { expect, test } from "./fixtures";

// Заявка менеджера, на которой можно менять статус без последствий (тестовая).
const REQUEST = process.env.E2E_REQUEST ?? "3";
// Нарочная поломка: запрос на сохранение обрывается. Тест обязан упасть (npm run e2e:broken).
const BREAK_SAVE = process.env.E2E_BREAK_SAVE === "1";

const OPTIONS = [
  { value: "visit", label: "Приедет в офис" },
  { value: "call_back", label: "Перезвонить" },
  { value: "considering", label: "Рассматривает подборку" },
];

test("сохранённый подстатус и дата остаются на месте после перезагрузки", async ({ page }) => {
  await page.goto(`/requests/${REQUEST}`);
  await expect(page.getByText(`Заявка № ${REQUEST}`)).toBeVisible();

  // Выбираем другое значение, чем сейчас, и уникальное время: старое значение не сойдёт за новое.
  const substatus = page.locator("#substatus");
  const current = await substatus.inputValue();
  const next = OPTIONS.find((o) => o.value !== current)!;
  const when = `2027-01-15T11:${String(new Date().getMinutes()).padStart(2, "0")}`;

  if (BREAK_SAVE) await page.route("**/rest/v1/rpc/save_substatus", (route) => route.abort());

  await substatus.selectOption(next.value);
  await page.locator("#next").fill(when);
  await page.getByRole("button", { name: "Сохранить статус" }).click();

  // Ждём любой исход и сразу говорим, какой: «Сохранено» или «Не сохранено».
  const saved = page.getByRole("status").filter({ hasText: "Сохранено" });
  const notSaved = page.getByRole("alert").filter({ hasText: "Не сохранено" });
  await expect(saved.or(notSaved)).toBeVisible();
  await expect(saved, "запрос на сохранение не прошёл: на экране «Не сохранено»").toBeVisible({ timeout: 1 });

  // Главное: после перезагрузки значение берётся из базы, а не из памяти страницы.
  await page.reload();
  await expect(page.locator("#substatus")).toHaveValue(next.value);
  await expect(page.locator("#next")).toHaveValue(when);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(next.label);
});
