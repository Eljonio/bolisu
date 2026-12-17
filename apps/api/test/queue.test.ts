import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { buildApp } from "../src/app.ts";
import { connect } from "../src/db.ts";
import { UpdateQueue } from "../src/queue.ts";
import { Store } from "../src/store.ts";

const url = process.env.TEST_REDIS_URL ?? "redis://127.0.0.1:56379";
const config = {
  databaseUrl: "",
  publicUrl: "https://bolisu.test",
  port: 0,
  poolSize: 1,
  rateLimitPerMinute: 3,
  sessionDays: 1,
  receiptsPerDay: 1,
  gemini: null,
  telegram: null,
  google: null,
  redisUrl: url,
};
/** These requests never reach the database. */
const pod = (redisUrl: string) =>
  buildApp(
    { ...config, redisUrl },
    new Store(connect("postgres://none@127.0.0.1:1/none", 1), 1),
    null,
    null,
    null,
  );

test("two pods share one rate limit", async () => {
  process.env.LOG_LEVEL = "silent";
  const pods = await Promise.all([pod(url), pod(url)]);
  await sleep(300);
  const headers = { "x-forwarded-for": `203.0.113.${Math.ceil(Math.random() * 250)}` };
  const answers = [];
  for (let i = 0; i < 4; i++) {
    const response = await pods[i % 2]?.inject({ url: "/v1/features", headers });
    answers.push(response?.statusCode);
  }
  assert.deepEqual(answers, [200, 200, 200, 429]);
  await Promise.all(pods.map((app) => app.close()));
});

test("the site answers while Valkey is down", async () => {
  const app = await pod("redis://127.0.0.1:1");
  const started = Date.now();
  assert.equal((await app.inject({ url: "/v1/features" })).statusCode, 200);
  assert.ok(Date.now() - started < 1_000);
  await app.close();
});

test("a failed bot message is tried again, a repeated one is queued once", async () => {
  const seen: number[] = [];
  let failures = 2;
  const queue = new UpdateQueue(
    url,
    async ({ update_id }) => {
      seen.push(update_id);
      if (failures-- > 0) throw new Error("Telegram is slow");
    },
    () => {},
    50,
  );
  await sleep(300);
  const update_id = Date.now();
  await Promise.all([queue.add({ update_id }), queue.add({ update_id })]);
  for (let i = 0; i < 50 && seen.length < 3; i++) await sleep(50);
  await sleep(200);
  assert.deepEqual(seen, [update_id, update_id, update_id]);
  await queue.close();
});
