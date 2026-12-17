import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db.ts";
import { geminiReader } from "./receipts.ts";
import { Store } from "./store.ts";

const config = loadConfig();
const db = connect(config.databaseUrl, config.poolSize);
const app = await buildApp(
  config,
  new Store(db, config.sessionDays),
  config.gemini && geminiReader(config.gemini),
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
