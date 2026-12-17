function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export type Config = {
  databaseUrl: string;
  publicUrl: string;
  port: number;
  poolSize: number;
  rateLimitPerMinute: number;
  sessionDays: number;
  receiptsPerDay: number;
  gemini: { apiKey: string; model: string; url: string } | null;
  telegram: { token: string; webhookSecret: string; url: string } | null;
};

export function loadConfig(): Config {
  const geminiKey = process.env.GEMINI_API_KEY;
  const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
  return {
    databaseUrl: required("DATABASE_URL"),
    publicUrl: required("PUBLIC_URL"),
    port: Number(process.env.PORT ?? 3000),
    poolSize: Number(process.env.DB_POOL_SIZE ?? 10),
    rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 1200),
    sessionDays: Number(process.env.SESSION_DAYS ?? 90),
    receiptsPerDay: Number(process.env.RECEIPTS_PER_DAY ?? 20),
    gemini: geminiKey
      ? {
          apiKey: geminiKey,
          model: process.env.GEMINI_MODEL ?? "gemini-4-hydrogen",
          url: process.env.GEMINI_URL ?? "https://generativelanguage.googleapis.com",
        }
      : null,
    telegram: telegramToken
      ? {
          token: telegramToken,
          webhookSecret: required("TELEGRAM_WEBHOOK_SECRET"),
          url: process.env.TELEGRAM_URL ?? "https://api.telegram.org",
        }
      : null,
  };
}
