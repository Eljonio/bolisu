function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export type Config = {
  databaseUrl: string;
  publicUrl: string;
  /** Without it limits are counted by each process and bot messages are handled in the request. */
  redisUrl: string | null;
  port: number;
  poolSize: number;
  rateLimitPerMinute: number;
  sessionDays: number;
  receiptsPerDay: number;
  gemini: { apiKey: string; model: string; url: string } | null;
  google: { clientId: string; clientSecret: string; authUrl: string; tokenUrl: string } | null;
  telegram: { token: string; webhookSecret: string; url: string } | null;
};

export function loadConfig(): Config {
  const geminiKey = process.env.GEMINI_API_KEY;
  const googleId = process.env.GOOGLE_CLIENT_ID;
  const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
  return {
    databaseUrl: required("DATABASE_URL"),
    publicUrl: required("PUBLIC_URL"),
    redisUrl: process.env.REDIS_URL ?? null,
    port: Number(process.env.PORT ?? 3000),
    poolSize: Number(process.env.DB_POOL_SIZE ?? 10),
    rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 1200),
    sessionDays: Number(process.env.SESSION_DAYS ?? 90),
    receiptsPerDay: Number(process.env.RECEIPTS_PER_DAY ?? 20),
    gemini: geminiKey
      ? {
          apiKey: geminiKey,
          model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
          url: process.env.GEMINI_URL ?? "https://generativelanguage.googleapis.com",
        }
      : null,
    google: googleId
      ? {
          clientId: googleId,
          clientSecret: required("GOOGLE_CLIENT_SECRET"),
          authUrl: process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
          tokenUrl: process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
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
