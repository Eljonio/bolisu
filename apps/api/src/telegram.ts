import { createHash, timingSafeEqual } from "node:crypto";
import type { Config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { resilientClient } from "./resilient.ts";
import type { Store } from "./store.ts";

export type TelegramApi = <T = unknown>(method: string, body: object) => Promise<T>;

export type Update = {
  update_id: number;
  message?: { from?: { id: number }; chat: { id: number; type: string }; text?: string };
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: { chat: { id: number }; message_id: number };
  };
};

const MAX_TITLE = 80;
const MAX_WHOLE_DIGITS = 9;
const HELP =
  "Напишите, за что и сколько заплатили. Например: продукты 12 000\n\n/balance покажет, кто кому должен.";
const NOT_LINKED = "Откройте свою группу на сайте и нажмите «Подключить Telegram».";

export function telegramApi(token: string, url: string): TelegramApi {
  const call = resilientClient({
    name: "Telegram",
    timeoutMs: 5_000,
    attempts: 3,
    backoffMs: 300,
    breakAfter: 10,
    breakMs: 15_000,
  });
  return async <T>(method: string, body: object) => {
    const response = await call(`${url}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json()) as { ok: boolean; result: T; description?: string };
    if (!answer.ok) throw new Error(`Telegram ${method}: ${answer.description}`);
    return answer.result;
  };
}

/** Finds one amount in a phrase such as "такси 2 500 тг". Everything else is the title. */
export function parseExpense(text: string): { title: string; amount: number } | null {
  const numbers = [...text.matchAll(/\d+(?:[ \u00a0]\d{3})*(?:[.,]\d{1,2})?(?!\d)/g)];
  const [found] = numbers;
  if (!found || numbers.length > 1) return null;
  const [whole = "", cents = ""] = found[0].replace(/[ \u00a0]/g, "").split(/[.,]/);
  if (whole.length > MAX_WHOLE_DIGITS) return null;
  const amount = Number(whole) * 100 + Number(cents.padEnd(2, "0"));
  const title = (text.slice(0, found.index) + text.slice(found.index + found[0].length))
    .replace(/(^|\s)(₸|тг|тенге|kzt)(?=$|[\s.,])\.?/giu, " ")
    .replace(/[\p{C}\s]+/gu, " ")
    .trim()
    .slice(0, MAX_TITLE);
  return amount > 0 && title ? { title, amount } : null;
}

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    trailingZeroDisplay: "stripIfInteger",
  } as Intl.NumberFormatOptions).format(amount / 100);

const digest = (value: string) => createHash("sha256").update(value).digest();

export class TelegramBot {
  readonly #store: Store;
  readonly #api: TelegramApi;
  readonly #secret: Buffer;
  #username: string | null = null;

  constructor(store: Store, api: TelegramApi, webhookSecret: string) {
    this.#store = store;
    this.#api = api;
    this.#secret = digest(webhookSecret);
  }

  static fromConfig(config: NonNullable<Config["telegram"]>, store: Store): TelegramBot {
    return new TelegramBot(store, telegramApi(config.token, config.url), config.webhookSecret);
  }

  async register(publicUrl: string, webhookSecret: string): Promise<void> {
    await this.#api("setWebhook", {
      url: `${publicUrl}/v1/telegram/webhook`,
      secret_token: webhookSecret,
      allowed_updates: ["message", "callback_query"],
    });
  }

  assertGenuine(secret: string | string[] | undefined): void {
    if (typeof secret !== "string" || !timingSafeEqual(digest(secret), this.#secret)) {
      throw new ApiError(401, "bad_signature", "webhook secret does not match");
    }
  }

  async linkUrl(userId: string, groupId: string): Promise<string> {
    this.#username ??= (await this.#api<{ username: string }>("getMe", {})).username;
    const token = await this.#store.createTelegramLink(userId, groupId);
    return `https://t.me/${this.#username}?start=${token}`;
  }

  /** Telegram repeats an update until it gets a 200, so each one is handled once. */
  async handle(update: Update): Promise<void> {
    if (!(await this.#store.claimTelegramUpdate(update.update_id))) return;
    try {
      if (update.callback_query) await this.#onButton(update.callback_query);
      else if (update.message) await this.#onMessage(update.message);
    } catch (error) {
      await this.#store.releaseTelegramUpdate(update.update_id);
      throw error;
    }
  }

  async #onMessage(message: NonNullable<Update["message"]>): Promise<void> {
    if (!message.from || message.chat.type !== "private") return;
    const reply = (text: string, extra: object = {}) =>
      this.#api("sendMessage", { chat_id: message.chat.id, text, ...extra });
    const text = message.text?.trim() ?? "";

    const start = /^\/start ([A-Za-z0-9_-]{22})$/.exec(text);
    if (start?.[1]) {
      const name = await this.#store.linkTelegram(start[1], message.from.id);
      await reply(
        name ? `Готово, группа «${name}».\n\n${HELP}` : "Ссылка устарела. Возьмите новую на сайте.",
      );
      return;
    }
    const account = await this.#store.telegramAccount(message.from.id);
    if (!account) {
      await reply(NOT_LINKED);
      return;
    }
    if (text.startsWith("/balance")) {
      await reply(await this.#balance(account));
      return;
    }
    const parsed = text.startsWith("/") ? null : parseExpense(text);
    if (!parsed) {
      await reply(HELP);
      return;
    }
    const group = await this.#store.getGroup(account.userId, account.groupId);
    const draft = await this.#store.createTelegramDraft(account, parsed.title, parsed.amount);
    const sum = money(parsed.amount, group.currency);
    await reply(
      `${parsed.title}, ${sum}\nПлатили вы, делим на всех: ${group.members.length}\nГруппа «${group.name}»`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "Добавить", callback_data: `add:${draft}` },
              { text: "Не добавлять", callback_data: `no:${draft}` },
            ],
          ],
        },
      },
    );
  }

  async #balance(account: { userId: string; groupId: string }): Promise<string> {
    const group = await this.#store.getGroup(account.userId, account.groupId);
    const nameOf = (id: string) => group.members.find((m) => m.id === id)?.name ?? "Участник";
    const lines = group.currencies.flatMap((c) =>
      c.transfers.map((t) => `${nameOf(t.from)} → ${nameOf(t.to)}: ${money(t.amount, c.currency)}`),
    );
    return `Группа «${group.name}»\n${lines.length ? lines.join("\n") : "Долгов нет"}`;
  }

  async #onButton(button: NonNullable<Update["callback_query"]>): Promise<void> {
    const [action, draftId] = (button.data ?? "").split(":");
    const account = await this.#store.telegramAccount(button.from.id);
    const draft =
      account && draftId ? await this.#store.telegramDraft(account.userId, draftId) : null;
    let outcome = "Эта запись уже недоступна";
    if (draft && action === "no") outcome = `Не добавлено: ${draft.title}`;
    if (draft && action === "add") {
      const group = await this.#store.getGroup(draft.userId, draft.groupId);
      await this.#store.createExpense(draft.userId, draft.groupId, draft.id, {
        title: draft.title,
        amount: draft.amount,
        currency: group.currency,
        payerId: group.myMemberId,
        shares: group.members.map((m) => ({ memberId: m.id, weight: 1 })),
      });
      outcome = `Добавлено: ${draft.title}, ${money(draft.amount, group.currency)}`;
    }
    await this.#api("answerCallbackQuery", { callback_query_id: button.id });
    if (button.message) {
      await this.#api("editMessageText", {
        chat_id: button.message.chat.id,
        message_id: button.message.message_id,
        text: outcome,
      });
    }
  }
}
