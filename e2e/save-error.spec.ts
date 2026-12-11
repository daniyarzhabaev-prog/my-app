import { expect, test } from "./fixtures";

// Сбой сохранения: сеть к базе обрывается в момент нажатия. Человек обязан увидеть ошибку,
// а введённое не должно пропасть. Тест проходит, когда ошибка видна.
const REQUEST = process.env.E2E_REQUEST ?? "3";

test("при упавшем сохранении пользователь видит ошибку, введённое остаётся", async ({ page }) => {
  await page.goto(`/requests/${REQUEST}`);
  await expect(page.getByText(`Заявка № ${REQUEST}`)).toBeVisible();

  await page.route("**/rest/v1/rpc/save_substatus", (route) => route.abort());

  const when = "2027-02-20T09:15";
  await page.locator("#substatus").selectOption("visit");
  await page.locator("#next").fill(when);
  await page.getByRole("button", { name: "Сохранить статус" }).click();

  // Ошибка на экране, и это именно «Не сохранено», а не тишина.
  const alert = page.getByRole("alert").filter({ hasText: "Не сохранено" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Проверьте интернет");
  // Ложного «Сохранено» нет, введённое на месте.
  await expect(page.getByRole("status").filter({ hasText: "Сохранено" })).toHaveCount(0);
  await expect(page.locator("#substatus")).toHaveValue("visit");
  await expect(page.locator("#next")).toHaveValue(when);
});
