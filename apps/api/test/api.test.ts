import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { components } from "@bolisu/contract";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { buildApp } from "../src/app.ts";
import { assistantWith } from "../src/assistant.ts";
import { connect, type Db } from "../src/db.ts";
import { funnel } from "../src/funnel.ts";
import { GoogleSignIn } from "../src/google.ts";
import { migrate } from "../src/migrate.ts";
import { Store } from "../src/store.ts";
import { parseExpense, TelegramBot } from "../src/telegram.ts";

type Schemas = components["schemas"];

const admin = process.env.TEST_DATABASE_URL ?? "postgres://bolisu:change-me@127.0.0.1:55432/bolisu";
const name = `bolisu_test_${process.pid}`;
const databaseUrl = Object.assign(new URL(admin), { pathname: `/${name}` }).href;
const PUBLIC_URL = "https://bolisu.test";

const config = {
  databaseUrl,
  publicUrl: PUBLIC_URL,
  port: 0,
  poolSize: 10,
  rateLimitPerMinute: 10_000,
  sessionDays: 1,
  receiptsPerDay: 2,
  gemini: null,
  telegram: null,
  google: null,
  redisUrl: null,
};
const GOOGLE = { clientId: "bolisu", clientSecret: "x", authUrl: "https://google.test/auth" };

let app: FastifyInstance;
let db: Db;
let google: Server;
/** What the fake Google says about whoever signs in next. */
let claims: Record<string, unknown> = {};
const sent: { method: string; body: Record<string, unknown> }[] = [];
const WEBHOOK_SECRET = "hook";
/** What the fake model answers next. */
let modelSays = "";

async function asAdmin(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: admin });
  await client.connect();
  await client.query(sql);
  await client.end();
}

before(async () => {
  process.env.LOG_LEVEL = "silent";
  await asAdmin(`create database ${name}`);
  await migrate(databaseUrl);
  db = connect(databaseUrl, 10);
  const store = new Store(db, 1);
  const telegram = async <T>(method: string, body: object) => {
    sent.push({ method, body: body as Record<string, unknown> });
    return { username: "bolisu_test_bot" } as T;
  };
  google = createServer((_request, response) => {
    const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ id_token: `h.${body}.s` }));
  }).listen(0, "127.0.0.1");
  await once(google, "listening");
  const tokenUrl = `http://127.0.0.1:${(google.address() as AddressInfo).port}/token`;
  app = await buildApp(
    config,
    store,
    async () => ({ title: "Magnum", amount: 1245050, currency: "KZT" }),
    new TelegramBot(store, telegram, WEBHOOK_SECRET),
    new GoogleSignIn({ ...GOOGLE, tokenUrl }, PUBLIC_URL),
    assistantWith(async () => modelSays),
  );
});

after(async () => {
  await app?.close();
  google?.close();
  await db?.end();
  await asAdmin(`drop database if exists ${name} with (force)`);
});

class Person {
  cookie = "";

  async call<T = unknown>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    payload?: object,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: T }> {
    const response = await app.inject({
      method,
      url,
      ...(payload ? { payload: payload as Buffer } : {}),
      headers: { origin: PUBLIC_URL, cookie: this.cookie, ...headers },
    });
    const session = response.cookies.find((c) => c.name === "bolisu_session");
    if (session) this.cookie = `bolisu_session=${session.value}`;
    return {
      status: response.statusCode,
      body: (response.body ? response.json() : null) as T,
    };
  }

  write<T = unknown>(url: string, payload: object, key: string = randomUUID()) {
    return this.call<T>("POST", url, payload, { "idempotency-key": key });
  }

  async group(id: string): Promise<Schemas["GroupDetail"]> {
    return (await this.call<Schemas["GroupDetail"]>("GET", `/v1/groups/${id}`)).body;
  }
}

async function signIn(displayName: string): Promise<Person> {
  const person = new Person();
  const { status } = await person.call("POST", "/v1/session", { name: displayName });
  assert.equal(status, 201);
  return person;
}

async function flat(...names: string[]) {
  const people = await Promise.all(names.map(signIn));
  const [owner, ...rest] = people as [Person, ...Person[]];
  const created = await owner.call<Schemas["GroupSummary"]>("POST", "/v1/groups", {
    name: "Flat",
    currency: "KZT",
  });
  assert.equal(created.status, 201);
  const id = created.body.id;
  const { inviteToken } = await owner.group(id);
  for (const person of rest) {
    assert.equal((await person.call("POST", `/v1/invites/${inviteToken}`)).status, 200);
  }
  const ids = await Promise.all(people.map(async (p) => (await p.group(id)).myMemberId));
  return { id, inviteToken, people, owner, ids, expenses: `/v1/groups/${id}/expenses` };
}

const expense = (payerId: string, members: string[], amount: number, currency = "KZT") => ({
  title: "Groceries",
  amount,
  currency,
  payerId,
  shares: members.map((memberId) => ({ memberId, weight: 1 })),
});

test("invite, spend, settle: the group ends with no debts", async () => {
  const { id, owner, ids, expenses, inviteToken } = await flat("Aida", "Bek", "Dana");
  const invite = await new Person().call("GET", `/v1/invites/${inviteToken}`);
  assert.deepEqual(invite.body, { groupName: "Flat", memberCount: 3 });

  const added = await owner.write(expenses, expense(ids[0] as string, ids, 12000));
  assert.equal(added.status, 201);
  const [kzt] = (await owner.group(id)).currencies;
  assert.equal(kzt?.transfers.length, 2);
  for (const transfer of kzt?.transfers ?? []) {
    assert.equal(transfer.amount, 4000);
    const { status } = await owner.write(`/v1/groups/${id}/settlements`, {
      fromId: transfer.from,
      toId: transfer.to,
      amount: transfer.amount,
      currency: "KZT",
    });
    assert.equal(status, 201);
  }
  assert.deepEqual((await owner.group(id)).currencies[0]?.balances, []);
});

test("currencies are kept apart", async () => {
  const { id, owner, ids, expenses } = await flat("Aida", "Bek");
  const [a, b] = ids as [string, string];
  await owner.write(expenses, expense(a, ids, 1000, "KZT"));
  await owner.write(expenses, expense(b, ids, 1000, "USD"));
  const { currencies } = await owner.group(id);
  assert.deepEqual(
    currencies.map((c) => [c.currency, c.transfers]),
    [
      ["KZT", [{ from: b, to: a, amount: 500 }]],
      ["USD", [{ from: a, to: b, amount: 500 }]],
    ],
  );
});

test("outsiders get nothing from a group", async () => {
  const { id, owner, ids, expenses } = await flat("Aida", "Bek");
  const entry = await owner.write<Schemas["Entry"]>(expenses, expense(ids[0] as string, ids, 900));
  const stranger = await signIn("Eve");
  const attempts = await Promise.all([
    stranger.call("GET", `/v1/groups/${id}`),
    stranger.call("GET", `/v1/groups/${id}/entries`),
    stranger.write(expenses, expense(ids[0] as string, ids, 900)),
    stranger.call("POST", `/v1/groups/${id}/entries/${entry.body.id}/reversal`),
  ]);
  assert.deepEqual(
    attempts.map((a) => a.status),
    [404, 404, 404, 404],
  );
  assert.equal((await new Person().call("GET", `/v1/groups/${id}`)).status, 401);
});

test("members of another group cannot be put into an expense", async () => {
  const mine = await flat("Aida", "Bek");
  const other = await flat("Eve", "Max");
  const result = await mine.owner.write(
    mine.expenses,
    expense(mine.ids[0] as string, [mine.ids[0] as string, other.ids[0] as string], 900),
  );
  assert.equal(result.status, 422);
});

test("twenty simultaneous retries record one expense", async () => {
  const { id, owner, ids, expenses } = await flat("Aida", "Bek");
  const key = randomUUID();
  const body = expense(ids[0] as string, ids, 5000);
  const results = await Promise.all(
    Array.from({ length: 20 }, () => owner.write<Schemas["Entry"]>(expenses, body, key)),
  );
  assert.deepEqual([...new Set(results.map((r) => r.status))], [201]);
  assert.equal(new Set(results.map((r) => r.body.id)).size, 1);
  assert.equal((await owner.group(id)).currencies[0]?.transfers[0]?.amount, 2500);
  const reused = await owner.write(expenses, { ...body, amount: 6000 }, key);
  assert.equal(reused.status, 409);
});

test("an entry is undone once, even when two people press the button", async () => {
  const { id, people, owner, ids, expenses } = await flat("Aida", "Bek");
  const { body } = await owner.write<Schemas["Entry"]>(
    expenses,
    expense(ids[0] as string, ids, 700),
  );
  const url = `/v1/groups/${id}/entries/${body.id}/reversal`;
  const results = await Promise.all(people.map((p) => p.call("POST", url)));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.deepEqual((await owner.group(id)).currencies[0]?.balances, []);
});

test("entries are paged newest first", async () => {
  const { id, owner, ids, expenses } = await flat("Aida", "Bek");
  for (const amount of [100, 200, 300]) {
    await owner.write(expenses, expense(ids[0] as string, ids, amount));
  }
  type Page = { entries: Schemas["Entry"][]; nextBefore: number | null };
  const url = `/v1/groups/${id}/entries?limit=2`;
  const first = (await owner.call<Page>("GET", url)).body;
  const second = (await owner.call<Page>("GET", `${url}&before=${first.nextBefore}`)).body;
  assert.deepEqual(
    [...first.entries, ...second.entries].map((e) => e.amount),
    [300, 200, 100],
  );
  assert.equal(second.nextBefore, null);
});

test("bad input and forged requests are refused", async () => {
  const { owner, ids, expenses } = await flat("Aida", "Bek");
  const good = expense(ids[0] as string, ids, 900);
  assert.equal((await owner.write(expenses, { ...good, amount: 10.5 })).status, 400);
  assert.equal((await owner.write(expenses, { ...good, amount: -1 })).status, 400);
  assert.equal((await owner.write(expenses, { ...good, admin: true })).status, 400);
  assert.equal((await owner.call("POST", expenses, good)).status, 400);
  const forged = await owner.call(
    "POST",
    "/v1/groups",
    { name: "x", currency: "KZT" },
    {
      origin: "https://evil.test",
    },
  );
  assert.equal(forged.status, 403);
});

test("a made-up forwarded address does not reset the rate limit", async () => {
  const strict = await buildApp(
    { ...config, rateLimitPerMinute: 3 },
    new Store(db, 1),
    null,
    null,
    null,
  );
  const visit = (spoofed: string) =>
    strict
      .inject({ url: "/v1/features", headers: { "x-forwarded-for": `${spoofed}, 203.0.113.9` } })
      .then((response) => response.statusCode);
  const answers = [];
  for (const spoofed of ["1.1.1.1", "2.2.2.2", "3.3.3.3", "4.4.4.4"]) {
    answers.push(await visit(spoofed));
  }
  await strict.close();
  assert.deepEqual(answers, [200, 200, 200, 429]);
});

test("hostile text is stored and returned as plain text", async () => {
  const { id, owner, ids, expenses } = await flat("Aida", "Bek");
  const title = `'); drop table entries; -- <img src=x onerror=alert(1)>`;
  const { status } = await owner.write(expenses, {
    ...expense(ids[0] as string, ids, 900),
    title,
  });
  assert.equal(status, 201);
  type Page = { entries: Schemas["Entry"][] };
  const page = await owner.call<Page>("GET", `/v1/groups/${id}/entries`);
  assert.equal(page.body.entries[0]?.title, title);
});

test("simultaneous joins create one membership", async () => {
  const { id, inviteToken, owner } = await flat("Aida");
  const guest = await signIn("Bek");
  const joins = await Promise.all(
    Array.from({ length: 10 }, () => guest.call("POST", `/v1/invites/${inviteToken}`)),
  );
  assert.deepEqual([...new Set(joins.map((join) => join.status))], [200]);
  assert.equal((await owner.group(id)).members.length, 2);
});

test("the database refuses an unbalanced entry", async () => {
  const { id, ids } = await flat("Aida", "Bek");
  const insert = db.query(
    `with e as (
       insert into entries (group_id, kind, title, amount, currency, payer_id, created_by)
       select $1, 'expense', 'x', 10, 'KZT', $2, user_id from members where id = $2 returning id
     ) insert into postings select id, $1, $2, 'KZT', 10 from e`,
    [id, ids[0]],
  );
  await assert.rejects(insert, /not balanced/);
});

test("visit, feedback and sign-out", async () => {
  const visitor = new Person();
  const visit = await visitor.call("POST", "/v1/visits", { visitorId: randomUUID(), source: "tg" });
  assert.equal(visit.status, 204);
  const aida = await signIn("Aida");
  assert.equal(
    (await aida.call("POST", "/v1/feedback", { message: "Nice", score: 9 })).status,
    204,
  );
  assert.equal((await aida.call("DELETE", "/v1/session")).status, 204);
  assert.equal((await aida.call("GET", "/v1/me")).status, 401);
});

test("a receipt photo becomes a draft, for members and within the daily limit", async () => {
  const { id, owner } = await flat("Aida", "Bek");
  const url = `/v1/groups/${id}/receipts`;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const send = (person: Person, photo: Buffer) =>
    person.call("POST", url, photo, { "content-type": "image/jpeg" });
  assert.equal((await send(await signIn("Eve"), jpeg)).status, 404);
  assert.equal((await send(owner, Buffer.from("not a photo"))).status, 400);
  const draft = await send(owner, jpeg);
  assert.deepEqual(draft, {
    status: 200,
    body: { title: "Magnum", amount: 1245050, currency: "KZT" },
  });
  assert.equal((await send(owner, jpeg)).status, 200);
  assert.equal((await send(owner, jpeg)).status, 429);
  assert.deepEqual((await owner.group(id)).currencies, []);
});

let nextUpdate = 1;
async function fromTelegram(telegramId: number, what: object, secret = WEBHOOK_SECRET) {
  const payload = { update_id: nextUpdate++, ...what };
  const headers = { "x-telegram-bot-api-secret-token": secret };
  const deliver = () =>
    app.inject({ method: "POST", url: "/v1/telegram/webhook", payload, headers });
  const { statusCode } = await deliver();
  return { status: statusCode, again: deliver, telegramId };
}
const says = (id: number, text: string) =>
  fromTelegram(id, { message: { from: { id }, chat: { id, type: "private" }, text } });
const presses = (id: number, data: string) =>
  fromTelegram(id, {
    callback_query: { id: "q", from: { id }, data, message: { chat: { id }, message_id: 1 } },
  });

test("an expense sent to the bot is saved once, after the button", async () => {
  const { id, owner } = await flat("Aida", "Bek");
  const link = await owner.call<{ url: string }>("POST", `/v1/groups/${id}/telegram-link`);
  const start = new URL(link.body.url).searchParams.get("start");
  await says(501, `/start ${start}`);
  assert.match(String(sent.at(-1)?.body.text), /Готово, группа «Flat»/);

  const message = await says(501, "продукты 12 000 тг");
  const prompt = sent.at(-1)?.body;
  assert.match(String(prompt?.text), /^продукты, 12\s000\s₸/);
  const count = sent.length;
  assert.equal((await message.again()).statusCode, 200);
  assert.equal(sent.length, count, "a repeated update is ignored");
  assert.deepEqual((await owner.group(id)).currencies, []);

  const keyboard = prompt?.reply_markup as { inline_keyboard: { callback_data: string }[][] };
  const add = keyboard.inline_keyboard[0]?.[0]?.callback_data ?? "";
  await presses(777, add);
  assert.deepEqual((await owner.group(id)).currencies, [], "another account cannot press it");
  await Promise.all([presses(501, add), presses(501, add)]);
  assert.equal((await owner.group(id)).currencies[0]?.transfers[0]?.amount, 600000);
  await says(501, "/balance");
  assert.match(String(sent.at(-1)?.body.text), /Bek → Aida: 6\s000\s₸/);

  await says(502, `/start ${start}`);
  assert.match(String(sent.at(-1)?.body.text), /устарела/);
});

test("the webhook refuses a wrong secret and strangers", async () => {
  const forged = await fromTelegram(1, { message: { chat: { id: 1 } } }, "guess");
  assert.equal(forged.status, 401);
  await says(999, "такси 2500");
  assert.match(String(sent.at(-1)?.body.text), /Подключить Telegram/);
});

test("a database failure is a server fault, not a lost session", async () => {
  const broken = connect("postgres://nobody@127.0.0.1:1/none", 1);
  const isolated = await buildApp(
    config,
    new Store(broken, 1),
    async () => Promise.reject(new Error("unused")),
    new TelegramBot(new Store(broken, 1), async <T>() => ({}) as T, WEBHOOK_SECRET),
    null,
  );
  const answer = await isolated.inject({
    url: "/v1/groups",
    cookies: { bolisu_session: "a".repeat(43) },
  });
  assert.deepEqual([answer.statusCode, answer.json().code], [500, "internal"]);
  const stranger = await isolated.inject({ url: "/v1/groups" });
  assert.deepEqual([stranger.statusCode, stranger.json().code], [401, "signed_out"]);
  await isolated.close();
  await broken.end();
});

test("Google sign-in brings the same person back on another phone", async () => {
  type Cookies = Record<string, string>;
  const signIn = async (cookies: Cookies, subject: string, forge: Cookies = {}) => {
    const start = await app.inject({ url: "/v1/auth/google", cookies });
    const target = new URL(String(start.headers.location));
    assert.equal(target.searchParams.get("redirect_uri"), `${PUBLIC_URL}/v1/auth/google/callback`);
    const attempt = start.cookies.find(({ name }) => name === "bolisu_signin")?.value ?? "";
    claims = {
      iss: "https://accounts.google.com",
      aud: "bolisu",
      exp: Date.now() / 1000 + 60,
      nonce: target.searchParams.get("nonce"),
      sub: subject,
      given_name: "Аида",
      ...forge,
    };
    const state = forge.state ?? target.searchParams.get("state");
    const back = await app.inject({
      url: `/v1/auth/google/callback?code=c&state=${state}&scope=openid&authuser=0&prompt=none`,
      cookies: { ...cookies, bolisu_signin: attempt },
    });
    const session = back.cookies.find(({ name }) => name === "bolisu_session")?.value;
    return { location: back.headers.location, session };
  };
  const me = async (session = "") =>
    (await app.inject({ url: "/v1/me", cookies: { bolisu_session: session } })).json();

  const first = await app.inject({ method: "POST", url: "/v1/session", payload: { name: "Aida" } });
  const phone = first.cookies.find(({ name }) => name === "bolisu_session")?.value ?? "";
  const subject = randomUUID();
  assert.equal((await me(phone)).google, false);
  // The person keeps the session and the groups, only the account is attached.
  assert.deepEqual(await signIn({ bolisu_session: phone }, subject), {
    location: "/",
    session: undefined,
  });
  assert.equal((await me(phone)).google, true);

  const other = await signIn({}, subject);
  assert.equal((await me(other.session)).id, first.json().id);
  const stranger = await signIn({}, randomUUID());
  assert.notEqual((await me(stranger.session)).id, first.json().id);

  for (const forged of [
    { state: "x".repeat(43) },
    { aud: "another-app" },
    { nonce: "old" },
    { iss: "https://evil.test" },
    { exp: "1" },
  ]) {
    assert.deepEqual(
      await signIn({}, subject, forged),
      { location: "/?signin=failed", session: undefined },
      JSON.stringify(forged),
    );
  }
});

test("the funnel counts people from the first visit to the return after a week", async () => {
  const visitor = async (source: string) => {
    const visitorId = randomUUID();
    const body = { visitorId, source };
    const { cookies } = await app.inject({ method: "POST", url: "/v1/visits", payload: body });
    const person = new Person();
    person.cookie = `bolisu_visitor=${cookies.find((c) => c.name === "bolisu_visitor")?.value}`;
    return person;
  };
  const [author, guest] = [await visitor("funnel-test"), await visitor("funnel-test")];
  await visitor("funnel-test");
  await author.call("POST", "/v1/session", { name: "Aida" });
  await guest.call("POST", "/v1/session", { name: "Bek" });
  const created = await author.call<Schemas["GroupSummary"]>("POST", "/v1/groups", {
    name: "Flat",
    currency: "KZT",
  });
  const { inviteToken, myMemberId } = await author.group(created.body.id);
  await guest.call("POST", `/v1/invites/${inviteToken}`);
  const guestId = (await guest.group(created.body.id)).myMemberId;
  await author.write(
    `/v1/groups/${created.body.id}/expenses`,
    expense(myMemberId, [myMemberId, guestId], 900),
  );
  const row = async () => (await funnel(db)).find(({ source }) => source === "funnel-test");
  const counts = { source: "funnel-test", visited: 3, signed: 2, grouped: 2, spent: 2 };
  assert.deepEqual(await row(), { ...counts, due: 0, back: 0 });

  const ids = "select user_id from members where group_id = $1";
  await db.query(`update users set created_at = now() - interval '8 days' where id in (${ids})`, [
    created.body.id,
  ]);
  assert.deepEqual(await row(), { ...counts, due: 2, back: 2 });
});

test("an interview is saved once and without an account", async () => {
  const body = {
    id: randomUUID(),
    mode: "self",
    qualifies: true,
    seconds: 200,
    commitment: "trial",
    situation: "test",
    lastPurchase: "test",
    settled: "test",
    tracking: "test",
  };
  const send = (payload: object) =>
    app.inject({ method: "POST", url: "/v1/interviews", payload }).then((r) => r.statusCode);
  assert.deepEqual(await Promise.all([send(body), send(body)]), [204, 204]);
  assert.equal(await send({ ...body, id: randomUUID(), phone: "1" }), 400);
  const { rows } = await db.query("select answers from interviews");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].answers.situation, "test");
});

test("amounts are read from plain phrases", () => {
  assert.deepEqual(parseExpense("такси 2500"), { title: "такси", amount: 250000 });
  assert.deepEqual(parseExpense("1 250,50 тенге за воду"), { title: "за воду", amount: 125050 });
  assert.deepEqual(parseExpense("тг-канал 500 тг."), { title: "тг-канал", amount: 50000 });
  assert.equal(parseExpense("2 пиццы 6000"), null);
  assert.equal(parseExpense("просто текст"), null);
  assert.equal(parseExpense("12000"), null);
});

test("a group is renamed and deleted for everyone, and its ledger stays", async () => {
  const { id, people, owner, ids, expenses, inviteToken } = await flat("Aida", "Bek");
  const bek = people[1] as Person;
  await owner.write(expenses, expense(ids[0] as string, ids, 1000));
  const url = `/v1/groups/${id}`;

  const renamed = await bek.call<Schemas["GroupSummary"]>("PATCH", url, { name: "  Дача " });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.name, "Дача");
  assert.equal((await owner.group(id)).name, "Дача");
  assert.equal((await bek.call("PATCH", url, { name: " " })).status, 400);
  const stranger = await signIn("Eve");
  assert.equal((await stranger.call("PATCH", url, { name: "Mine" })).status, 404);
  assert.equal((await stranger.call("DELETE", url)).status, 404);

  const poisoned = '{"name":"x","__proto__":{"admin":true}}';
  const sent = { "content-type": "application/json" };
  assert.equal((await bek.call("PATCH", url, poisoned as never, sent)).status, 400);
  // A JSON content type with no body, as curl and some clients send it.
  assert.equal((await owner.call("DELETE", url, undefined, sent)).status, 204);
  const after = await Promise.all([
    owner.call("GET", url),
    bek.call("GET", url),
    bek.call("GET", `${url}/entries`),
    bek.write(expenses, expense(ids[0] as string, ids, 1000)),
    bek.call("PATCH", url, { name: "Back" }),
    bek.call("DELETE", url),
    new Person().call("GET", `/v1/invites/${inviteToken}`),
    (await signIn("Max")).call("POST", `/v1/invites/${inviteToken}`),
  ]);
  assert.deepEqual(
    after.map((a) => a.status),
    [404, 404, 404, 404, 404, 404, 404, 404],
  );
  const listed = await bek.call<{ groups: { id: string }[] }>("GET", "/v1/groups");
  assert.equal(
    listed.body.groups.some((g) => g.id === id),
    false,
  );
  const kept = await db.query("select count(*)::int as n from entries where group_id = $1", [id]);
  assert.equal(kept.rows[0].n, 1);
});

test("an edit reverses the old expense and records a new one that points to it", async () => {
  const { id, people, owner, ids, expenses } = await flat("Aida", "Bek");
  const [a, b] = ids as [string, string];
  const old = (await owner.write<Schemas["Entry"]>(expenses, expense(a, ids, 12000))).body;
  const url = `/v1/groups/${id}/entries/${old.id}`;

  const edited = await owner.call<Schemas["Entry"]>("PUT", url, {
    ...expense(b, ids, 9000),
    title: "Продукты",
  });
  assert.equal(edited.status, 201);
  assert.equal(edited.body.editOf, old.id);
  assert.equal(edited.body.title, "Продукты");
  assert.deepEqual((await owner.group(id)).currencies[0]?.transfers, [
    { from: a, to: b, amount: 4500 },
  ]);
  type Page = { entries: Schemas["Entry"][] };
  const { entries } = (await owner.call<Page>("GET", `/v1/groups/${id}/entries`)).body;
  assert.deepEqual(
    entries.map((e) => [e.kind, e.reversesId, e.editOf, e.reversed]),
    [
      ["expense", null, old.id, false],
      ["reversal", old.id, null, false],
      ["expense", null, null, true],
    ],
  );

  assert.equal((await owner.call("PUT", url, expense(a, ids, 100))).status, 409);
  const transfer = await owner.write<Schemas["Entry"]>(`/v1/groups/${id}/settlements`, {
    fromId: a,
    toId: b,
    amount: 4500,
    currency: "KZT",
  });
  const settlementUrl = `/v1/groups/${id}/entries/${transfer.body.id}`;
  const notExpense = await owner.call<{ code: string }>("PUT", settlementUrl, expense(a, ids, 1));
  assert.deepEqual([notExpense.status, notExpense.body.code], [409, "not_editable"]);
  const newUrl = `/v1/groups/${id}/entries/${edited.body.id}`;
  const stranger = await signIn("Eve");
  assert.equal((await stranger.call("PUT", newUrl, expense(a, ids, 100))).status, 404);
  const other = await flat("Max", "Nur");
  const foreign = expense(a, [a, other.ids[0] as string], 100);
  assert.equal((await owner.call("PUT", newUrl, foreign)).status, 422);

  const both = await Promise.all(people.map((p) => p.call("PUT", newUrl, expense(a, ids, 3000))));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  // The transfer stays: 4 500 back for the reversed version and 1 500 for the new one.
  assert.deepEqual((await owner.group(id)).currencies[0]?.transfers, [
    { from: b, to: a, amount: 6000 },
  ]);
});

test("the assistant answers members with a draft that nothing saves", async () => {
  const { id, owner, ids } = await flat("Aida", "Bek");
  const url = `/v1/groups/${id}/assistant`;
  modelSays = JSON.stringify({
    total: "2500",
    currency: "",
    title: "Такси",
    payer: 2,
    sharers: [],
    unknown: [],
    question: "",
  });
  const reply = await owner.call<{ kind: string; draft: object }>("POST", url, {
    message: "Бек заплатил за такси 2500",
  });
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body.draft, {
    title: "Такси",
    amount: 250000,
    currency: "KZT",
    payerId: ids[1],
    memberIds: ids,
  });
  assert.equal((await (await signIn("Eve")).call("POST", url, { message: "такси 1" })).status, 404);
  assert.equal((await owner.call("POST", url, { message: "  " })).status, 400);

  modelSays = "not json";
  const receipt = { title: "Magnum", amount: 1245050, currency: "KZT" };
  const photoOnly = await owner.call<{ kind: string }>("POST", url, { message: "", receipt });
  assert.equal(photoOnly.body.kind, "draft");
  assert.equal((await owner.call("POST", url, { message: "такси 1" })).status, 200);
  assert.equal((await owner.call("POST", url, { message: "такси 1" })).status, 429);
  assert.deepEqual((await owner.group(id)).currencies, []);
});

test("a sign-in code moves the same person to another device, once", async () => {
  const { id, owner } = await flat("Aida", "Bek");
  const me = (await owner.call<Schemas["Me"]>("GET", "/v1/me")).body;
  const issue = () => owner.call<Schemas["SigninCode"]>("POST", "/v1/session/codes");
  const claim = (code: string) =>
    new Person().call<Schemas["Error"]>("POST", "/v1/session/claim", { code });

  const issued = await issue();
  assert.equal(issued.status, 201);
  assert.match(issued.body.code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  const minutes = (Date.parse(issued.body.expiresAt) - Date.now()) / 60_000;
  assert.ok(minutes > 9 && minutes <= 10, `code lives ${minutes} minutes`);

  // Typed on a phone: lower case, a space instead of the dash.
  const phone = new Person();
  const typed = issued.body.code.toLowerCase().replace("-", " ");
  const claimed = await phone.call<Schemas["User"]>("POST", "/v1/session/claim", { code: typed });
  assert.equal(claimed.status, 201);
  assert.equal(claimed.body.id, me.id);
  assert.equal((await phone.group(id)).myMemberId, (await owner.group(id)).myMemberId);
  assert.equal((await owner.call("GET", "/v1/me")).status, 200, "the first device stays signed in");

  const reused = await claim(issued.body.code);
  assert.deepEqual([reused.status, reused.body.code], [400, "code_invalid"]);

  const older = (await issue()).body.code;
  const newer = (await issue()).body.code;
  assert.equal((await claim(older)).status, 400, "a newer code replaces the older one");

  await db.query(
    "update signin_codes set expires_at = now() - interval '1 second' where user_id = $1",
    [me.id],
  );
  assert.equal((await claim(newer)).status, 400, "an expired code is refused");

  const raced = (await issue()).body.code;
  const both = await Promise.all([claim(raced), claim(raced)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 400]);

  assert.equal((await new Person().call("POST", "/v1/session/codes")).status, 401);
  assert.equal((await claim("O0I1-ABCD")).status, 400);
  assert.equal((await claim("")).status, 400);
});

test("a café bill is split by its lines and keeps them", async () => {
  const { id, owner, people, ids, expenses } = await flat("Aida", "Bek", "Nadir");
  const [aida, bek, nadir] = ids as [string, string, string];
  const bill = {
    title: "Кафе",
    amount: 2350001,
    currency: "KZT",
    payerId: aida,
    items: [
      { title: "Салат", amount: 250000, memberIds: [nadir] },
      { title: "Стейк", amount: 900000, memberIds: [bek] },
      { title: "Стейк", amount: 900000, memberIds: [aida] },
      { title: "Сок", amount: 300001, memberIds: [nadir, bek, aida] },
    ],
  };
  const added = await owner.write<Schemas["Entry"]>(expenses, bill);
  assert.equal(added.status, 201);
  const owes = new Map(added.body.postings.map((p) => [p.memberId, p.amount]));
  // Salad 2500 + a third of the juice 1000; steak 9000 + a third of the juice. The juice is
  // 3000,01 ₸, so one of the three carries the extra tiyn, and the postings still sum to zero.
  const nadirOwes = -(owes.get(nadir) ?? 0);
  const bekOwes = -(owes.get(bek) ?? 0);
  const aidaGets = owes.get(aida) ?? 0;
  assert.ok(nadirOwes === 350000 || nadirOwes === 350001, `nadir owes ${nadirOwes}`);
  assert.ok(bekOwes === 1000000 || bekOwes === 1000001, `bek owes ${bekOwes}`);
  assert.equal(aidaGets, nadirOwes + bekOwes);
  const aidaShare = 2350001 - aidaGets;
  assert.equal(
    nadirOwes - 350000 + (bekOwes - 1000000) + (aidaShare - 1000000),
    1,
    "one extra tiyn",
  );
  assert.deepEqual(added.body.items, bill.items);

  const nadirView = await (people[2] as Person).group(id);
  const nadirBalance = nadirView.currencies[0]?.balances.find((b) => b.memberId === nadir);
  assert.ok(Math.abs((nadirBalance?.amount ?? 0) + 350000) <= 1);

  const wrong = await owner.write<Schemas["Error"]>(expenses, { ...bill, amount: 2350000 });
  assert.deepEqual([wrong.status, wrong.body.code], [400, "items_total"]);
  const both = await owner.write(expenses, { ...bill, shares: [{ memberId: aida, weight: 1 }] });
  assert.equal(both.status, 400);
  const { items: _lines, ...neither } = bill;
  assert.equal((await owner.write(expenses, neither)).status, 400);
  const stranger = await signIn("Eve");
  const strangerMember = (
    await stranger.call<Schemas["GroupSummary"]>("POST", "/v1/groups", {
      name: "Other",
      currency: "KZT",
    })
  ).body.myMemberId;
  const outsider = await owner.write(expenses, {
    ...bill,
    items: [...bill.items.slice(0, 3), { amount: 300001, memberIds: [strangerMember] }],
  });
  assert.equal(outsider.status, 422);

  const edited = await owner.call<Schemas["Entry"]>(
    "PUT",
    `/v1/groups/${id}/entries/${added.body.id}`,
    { ...bill, amount: 2100001, items: bill.items.filter((item) => item.title !== "Салат") },
  );
  assert.equal(edited.status, 201);
  assert.equal(edited.body.items?.length, 3);
  assert.equal(edited.body.editOf, added.body.id);
  assert.ok(!edited.body.postings.some((p) => p.memberId === nadir && p.amount < -200000));
});
