import { expect, type Page, test } from "@playwright/test";

const SHOTS = process.env.SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) {
    const path = `${SHOTS}/${test.info().project.name}-${name}.png`;
    await page.screenshot({ path, fullPage: true });
  }
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function createGroup(page: Page, me: string, group: string): Promise<string> {
  await page.goto("/?utm_source=test");
  await shot(page, "home");
  await noSidewaysScroll(page);
  await page.getByLabel("Как вас зовут").fill(me);
  await page.getByLabel("Название группы").fill(group);
  await page.getByRole("button", { name: "Создать группу" }).click();
  await expect(page.getByRole("heading", { name: group })).toBeVisible();
  return page.getByRole("status").innerText();
}

test("from an invite link to zero debts", async ({ page, browser }) => {
  const invite = await createGroup(page, "Аида", "Квартира на Абая");

  const other = await browser.newContext();
  const bek = await other.newPage();
  await bek.goto(invite);
  await expect(bek.getByText("Там уже 1 участник")).toBeVisible();
  await shot(bek, "invite");
  await bek.getByLabel("Как вас зовут").fill("Бек");
  await bek.getByRole("button", { name: "Войти в группу" }).click();
  await expect(bek.getByRole("heading", { name: "Долгов нет" })).toBeVisible();

  await page.reload();
  await page.getByLabel("За что").fill("Продукты");
  await page.getByLabel("Сумма").fill("12 000,50");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByText(/Вам должны 6\s000,25\s₸/)).toBeVisible();
  await shot(page, "group");
  await noSidewaysScroll(page);

  await bek.reload();
  await expect(bek.getByText(/Вы должны 6\s000,25\s₸/)).toBeVisible();
  await shot(bek, "owes");
  await bek.getByRole("button", { name: "Переведено" }).click();
  await expect(bek.getByRole("heading", { name: "Долгов нет" })).toBeVisible();
  await expect(bek.getByText("Перевод: Вы → Аида")).toBeVisible();
  await other.close();
});

test("a mistaken expense can be undone", async ({ page, browser }) => {
  const invite = await createGroup(page, "Аида", "Поездка в Бурабай");
  const other = await browser.newContext();
  const dana = await other.newPage();
  await dana.goto(invite);
  await dana.getByLabel("Как вас зовут").fill("Дана");
  await dana.getByRole("button", { name: "Войти в группу" }).click();
  await expect(dana.getByRole("heading", { name: "Долгов нет" })).toBeVisible();
  await other.close();

  await page.reload();
  await page.getByLabel("За что").fill("Бензин");
  await page.getByLabel("Сумма").fill("много");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Введите сумму числом, например 12 500");
  await page.getByLabel("Сумма").fill("9000");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect(page.getByRole("heading", { name: "Долгов нет" })).toBeVisible();
  await expect(page.getByText("Отмена: Бензин")).toBeVisible();
});

test("a wrong invite explains what to do", async ({ page }) => {
  await page.goto("/i/AAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByRole("heading", { name: "Приглашение не найдено" })).toBeVisible();
});

test("a receipt photo fills the form and waits for confirmation", async ({ page }) => {
  await createGroup(page, "Аида", "Квартира");
  const photo = await page.screenshot({ type: "jpeg" });
  await page
    .getByLabel("Заполнить по фото чека")
    .setInputFiles({ name: "receipt.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("Проверьте сумму и нажмите «Добавить».")).toBeVisible();
  await expect(page.getByLabel("За что")).toHaveValue("Magnum");
  await expect(page.getByLabel("Сумма")).toHaveValue("12450,50");
  await expect(page.getByRole("heading", { name: "История" })).toBeHidden();
  await shot(page, "receipt");
});

test("an interview is answered without signing in", async ({ page }) => {
  await page.goto("/interview?by=e2e");
  await shot(page, "interview");
  await noSidewaysScroll(page);
  await page.getByLabel(/За последние три месяца/).selectOption("yes");
  for (const label of [
    /С кем вы живёте/,
    /последнюю общую покупку/,
    /вернули деньги/,
    /Где вы записываете/,
  ]) {
    await page.getByLabel(label).fill("проверка формы");
  }
  await page.getByLabel(/помочь нам дальше/).selectOption("none");
  await page.getByRole("button", { name: "Отправить ответы" }).click();
  await expect(page.getByRole("heading", { name: "Спасибо, ответы записаны" })).toBeVisible();
});

test("markup in names is shown, not executed", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await createGroup(page, "Аида", "<img src=x onerror=alert(1)>");
  await page.waitForTimeout(300);
  expect(dialogs).toEqual([]);
});
