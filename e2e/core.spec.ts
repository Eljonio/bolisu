import { type Browser, expect, type Page, test } from "@playwright/test";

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

/** The form lives in a sheet that slides up from the bottom. */
async function addByForm(page: Page, title: string, amount: string): Promise<void> {
  await page.getByRole("button", { name: "Добавить расход вручную" }).click();
  const sheet = page.getByRole("dialog", { name: "Новый расход" });
  await sheet.getByLabel("За что").fill(title);
  await sheet.getByLabel("Сумма").fill(amount);
  await sheet.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** On a phone the input stays at the bottom of the first screen, not under a long page. */
async function inputOnFirstScreen(page: Page): Promise<void> {
  const height = page.viewportSize()?.height ?? 0;
  const box = await page.getByLabel("Сообщение помощнику").boundingBox();
  expect(box).not.toBeNull();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(height);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(height - 90);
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
  await addByForm(page, "Продукты", "12 000,50");
  await expect(page.getByText(/Вам должны 6\s000,25\s₸/)).toBeVisible();
  await shot(page, "group");
  await noSidewaysScroll(page);
  await inputOnFirstScreen(page);

  await bek.reload();
  await expect(bek.getByText(/Вы должны 6\s000,25\s₸/)).toBeVisible();
  await shot(bek, "owes");
  await bek.getByRole("button", { name: "Рассчитаться" }).click();
  await shot(bek, "settle");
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
  await page.getByRole("button", { name: "Добавить расход вручную" }).click();
  const sheet = page.getByRole("dialog", { name: "Новый расход" });
  await sheet.getByLabel("За что").fill("Бензин");
  await sheet.getByLabel("Сумма").fill("много");
  await sheet.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(sheet.getByRole("alert")).toHaveText("Введите сумму числом, например 12 500");
  await shot(page, "form");
  await sheet.getByLabel("Сумма").fill("9000");
  await sheet.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: /Бензин/ }).click();
  const entry = page.getByRole("dialog", { name: "Бензин" });
  await shot(page, "entry");
  await entry.getByRole("button", { name: "Отменить запись" }).click();
  await entry.getByRole("button", { name: "Да, отменить" }).click();
  await expect(page.getByRole("heading", { name: "Долгов нет" })).toBeVisible();
  await expect(page.getByText("Отмена: Бензин")).toBeVisible();
});

async function join(browser: Browser, invite: string, name: string): Promise<void> {
  const other = await browser.newContext();
  const page = await other.newPage();
  await page.goto(invite);
  await page.getByLabel("Как вас зовут").fill(name);
  await page.getByRole("button", { name: "Войти в группу" }).click();
  await expect(page.getByRole("heading", { name: "Долгов нет" })).toBeVisible();
  await other.close();
}

test("the assistant drafts an expense, and only the button saves it", async ({ page, browser }) => {
  const invite = await createGroup(page, "Аида", "Квартира на Сатпаева");
  await join(browser, invite, "Бек");
  await page.reload();
  await inputOnFirstScreen(page);
  await page.getByLabel("Сообщение помощнику").fill("такси 2000 на двоих");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(page.getByText("Проверьте и нажмите «Добавить».")).toBeVisible();
  await expect(page.getByText(/2\s000\s₸/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Долгов нет" })).toBeVisible();
  await shot(page, "assistant");
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Добавлено" })).toBeVisible();
  await expect(page.getByText(/Вам должны 1\s000\s₸/)).toBeVisible();

  const photo = await page.screenshot({ type: "jpeg" });
  await page
    .getByLabel("Сфотографировать чек")
    .setInputFiles({ name: "receipt.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText(/Чек: Magnum/)).toBeVisible();
  await expect(page.getByText(/12\s450,50\s₸/).last()).toBeVisible();
  await shot(page, "assistant-photo");
});

test("an expense is edited, then the group is renamed and deleted", async ({ page, browser }) => {
  const invite = await createGroup(page, "Аида", "Поездка в Шымкент");
  await join(browser, invite, "Дана");
  await page.reload();
  await addByForm(page, "Бензин", "9000");
  await expect(page.getByText(/Вам должны 4\s500\s₸/)).toBeVisible();

  await page.getByRole("button", { name: /Бензин/ }).click();
  await page
    .getByRole("dialog", { name: "Бензин" })
    .getByRole("button", { name: "Изменить" })
    .click();
  const form = page.getByRole("dialog", { name: "Изменить расход" });
  await expect(form.getByLabel("Сумма")).toHaveValue("9000");
  await form.getByLabel("Сумма").fill("12000");
  await form.getByRole("button", { name: "Сохранить" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText(/Вам должны 6\s000\s₸/)).toBeVisible();
  await expect(page.getByText(/^Старая версия/)).toBeVisible();
  await expect(page.getByText(/^изменено/)).toBeVisible();
  await shot(page, "edited");

  await page.getByRole("button", { name: "Настройки группы" }).click();
  const options = page.getByRole("dialog", { name: "Группа" });
  await shot(page, "options");
  await options.getByLabel("Название группы").fill("Шымкент, май");
  await options.getByRole("button", { name: "Переименовать" }).click();
  await expect(options.getByRole("button", { name: "Сохранено" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Шымкент, май", level: 1 })).toBeAttached();
  const groupUrl = page.url();
  await options.getByRole("button", { name: "Удалить группу" }).click();
  await options.getByRole("button", { name: "Да, удалить для всех" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Шымкент, май")).toBeHidden();
  await page.goto(groupUrl);
  await expect(page.getByRole("heading", { name: "Группа не открылась" })).toBeVisible();
});

test("a wrong invite explains what to do", async ({ page }) => {
  await page.goto("/i/AAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByRole("heading", { name: "Приглашение не найдено" })).toBeVisible();
});

test("a receipt photo fills the form and waits for confirmation", async ({ page }) => {
  await createGroup(page, "Аида", "Квартира");
  await expect(page.getByText("Делить траты можно, когда в группе двое или больше.")).toBeVisible();
  const photo = await page.screenshot({ type: "jpeg" });
  await page.getByRole("button", { name: "Добавить расход вручную" }).click();
  await page
    .getByLabel("Заполнить по фото чека")
    .setInputFiles({ name: "receipt.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("Проверьте сумму и нажмите «Добавить».")).toBeVisible();
  await expect(page.getByLabel("За что")).toHaveValue("Magnum");
  await expect(page.getByLabel("Сумма")).toHaveValue("12450,50");
  await expect(page.getByRole("button", { name: /Magnum/ })).toHaveCount(0);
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

test("the site installs: manifest, icons, worker and an offline page", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await page.request.get(href ?? "")).json();
  expect(manifest).toMatchObject({
    short_name: "Bolisu",
    display: "standalone",
    start_url: "/?utm_source=pwa",
  });
  const icons = manifest.icons as { src: string; sizes: string; purpose: string }[];
  expect(icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(
    expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]),
  );
  for (const src of [...icons.map((i) => i.src), "/apple-touch-icon.png"]) {
    const response = await page.request.get(src);
    expect(response.headers()["content-type"], src).toBe("image/png");
  }

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // A test browser is a private window, which Chrome reports but a phone never is.
  expect(installabilityErrors.filter((e) => e.errorId !== "in-incognito")).toEqual([]);

  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Нет связи" })).toBeVisible();
  const logo = page.locator("header img");
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await shot(page, "offline");
  await context.setOffline(false);
});

test("the install button uses the browser's offer", async ({ page }) => {
  await createGroup(page, "Аида", "Дача");
  await page.goto("/");
  await page.evaluate(() => {
    const offer = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(offer, {
      prompt: async () => Object.assign(window, { prompted: true }),
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(offer);
  });
  await page.getByRole("button", { name: "Установить приложение" }).click();
  await expect.poll(() => page.evaluate(() => "prompted" in window)).toBe(true);
  await expect(page.getByRole("button", { name: "Установить приложение" })).toBeHidden();
});

test("a sign-in code opens the same groups on another device", async ({ page, browser }) => {
  await createGroup(page, "Аида", "Квартира на Розыбакиева");
  await page.goto("/");
  await page.getByRole("button", { name: "Получить код" }).click();
  const code = await page.getByRole("status", { name: "Код входа" }).innerText();
  expect(code).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  await shot(page, "signin-code");

  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto("/?utm_source=pwa");
  await phone.getByLabel("Код входа").fill(code.toLowerCase());
  await shot(phone, "enter-code");
  await phone.getByRole("button", { name: "Войти по коду" }).click();
  await expect(phone.getByRole("link", { name: /Квартира на Розыбакиева/ })).toBeVisible();

  const third = await (await browser.newContext()).newPage();
  await third.goto("/");
  await third.getByLabel("Код входа").fill(code);
  await third.getByRole("button", { name: "Войти по коду" }).click();
  await expect(third.getByRole("alert")).toHaveText(/Код не подошёл/);
  await other.close();
});

test("a café bill is split by its lines: my salad, your steak, our juice", async ({
  page,
  browser,
}) => {
  const invite = await createGroup(page, "Аида", "Ужин в Алматы");
  await join(browser, invite, "Бек");
  await join(browser, invite, "Надир");
  await page.reload();
  await page.getByRole("button", { name: "Добавить расход вручную" }).click();
  const sheet = page.getByRole("dialog", { name: "Новый расход" });
  await sheet.getByLabel("За что").fill("Кафе");
  await sheet.getByLabel("По позициям").check();

  const lines = [
    { title: "Салат", amount: "2500", who: ["Надир"] },
    { title: "Стейк", amount: "9000", who: ["Бек"] },
    { title: "Стейк", amount: "9000", who: ["Вы"] },
    { title: "Сок", amount: "3000", who: ["Вы", "Бек", "Надир"] },
  ];
  for (const [i, line] of lines.entries()) {
    if (i > 0) await sheet.getByRole("button", { name: "Добавить позицию" }).click();
    await sheet.getByLabel(`Позиция ${i + 1}: что`).fill(line.title);
    await sheet.getByLabel(`Позиция ${i + 1}: сумма`).fill(line.amount);
    const who = sheet.getByRole("group", { name: `Позиция ${i + 1}: кто` });
    for (const person of ["Вы", "Бек", "Надир"]) {
      const box = who.getByLabel(person, { exact: true });
      await (line.who.includes(person) ? box.check() : box.uncheck());
    }
  }
  const preview = sheet.getByRole("region", { name: "Кто сколько платит" });
  await expect(preview).toContainText(/Итого 23\s500\s₸/);
  await expect(preview.getByRole("listitem").filter({ hasText: "Надир" })).toContainText(
    /3\s500\s₸/,
  );
  await expect(preview.getByRole("listitem").filter({ hasText: "Бек" })).toContainText(
    /10\s000\s₸/,
  );
  await shot(page, "items");
  await noSidewaysScroll(page);
  await sheet.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/Вам должны 13\s500\s₸/)).toBeVisible();

  await page.getByRole("button", { name: /Кафе/ }).click();
  const details = page.getByRole("dialog", { name: "Кафе" });
  await expect(details.getByRole("heading", { name: "Что в чеке" })).toBeVisible();
  await expect(details.getByText("Салат")).toBeVisible();
  await shot(page, "items-details");
  await details.getByRole("button", { name: "Изменить" }).click();
  const form = page.getByRole("dialog", { name: "Изменить расход" });
  await expect(form.getByLabel("По позициям")).toBeChecked();
  await expect(form.getByLabel("Позиция 4: сумма")).toHaveValue("3000");
});
