import { buildApp } from "./app.ts";
import { geminiAssistant } from "./assistant.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db.ts";
import { GoogleSignIn } from "./google.ts";
import { geminiReader } from "./receipts.ts";
import { Store } from "./store.ts";
import { TelegramBot } from "./telegram.ts";

const config = loadConfig();
const db = connect(config.databaseUrl, config.poolSize);
const store = new Store(db, config.sessionDays);
const bot = config.telegram && TelegramBot.fromConfig(config.telegram, store);
const app = await buildApp(
  config,
  store,
  config.gemini && geminiReader(config.gemini),
  bot,
  config.google && new GoogleSignIn(config.google, config.publicUrl),
  config.gemini && geminiAssistant(config.gemini),
);
db.on("error", (err) => app.log.error({ err }, "idle database connection failed"));

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.end();
    process.exit(0);
  });
}

await app.listen({ host: "0.0.0.0", port: config.port });
if (bot && config.telegram) {
  bot
    .register(config.publicUrl, config.telegram.webhookSecret)
    .catch((err) => app.log.error({ err }, "Telegram webhook was not registered"));
}
