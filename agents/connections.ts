import { type Gemini, geminiClient } from "../apps/api/src/gemini.ts";
import { type TelegramApi, telegramApi } from "../apps/api/src/telegram.ts";

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** A separate bot from the product's one. It answers only the team's chat. */
export function teamPhone(): {
  api: TelegramApi;
  token: string;
  chat: number;
  say: (text: string) => Promise<void>;
} {
  const token = required("TEAM_BOT_TOKEN");
  const chat = Number(required("TEAM_CHAT_ID"));
  const api = telegramApi(token, "https://api.telegram.org");
  const say = async (text: string) => {
    await api("sendMessage", { chat_id: chat, text: text.slice(0, 4000) });
  };
  return { api, token, chat, say };
}

export function gemini(): Gemini | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return geminiClient({
    apiKey,
    model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
    url: "https://generativelanguage.googleapis.com",
  });
}
