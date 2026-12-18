import { readFile } from "node:fs/promises";
import type { operations } from "@bolisu/contract";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import openapiGlue from "fastify-openapi-glue";
import { parse } from "yaml";
import type { Assistant } from "./assistant.ts";
import type { Config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { type Attempt, type GoogleSignIn, newAttempt } from "./google.ts";
import { quickRedis, UpdateQueue } from "./queue.ts";
import type { ReceiptReader } from "./receipts.ts";
import type { Store } from "./store.ts";
import type { TelegramBot, Update } from "./telegram.ts";

const SPEC = new URL("../../../docs/specs/openapi.yaml", import.meta.url);
type RouteError = Error & { statusCode?: number; validation?: unknown; errors?: RouteError[] };

const SESSION_COOKIE = "bolisu_session";
const ATTEMPT_COOKIE = "bolisu_signin";
const ATTEMPT_PATH = "/v1/auth/google";
const ATTEMPT_SECONDS = 600;
const VISITOR_COOKIE = "bolisu_visitor";
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

declare module "fastify" {
  interface FastifyRequest {
    userId: string;
    userName: string;
    userGoogle: boolean;
  }
}

type Body<K extends keyof operations> = operations[K] extends {
  requestBody: { content: { "application/json": infer B } };
}
  ? B
  : never;
type Params = { groupId: string; entryId: string; token: string };

export async function buildApp(
  config: Config,
  store: Store,
  readReceipt: ReceiptReader | null,
  bot: TelegramBot | null,
  google: GoogleSignIn | null,
  assistant: Assistant | null = null,
) {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info",
      redact: ["req.headers.cookie", "req.headers.authorization"],
    },
    // Only our own proxies are believed. Anything further left in the header is typed by the visitor.
    trustProxy: ["loopback", "uniquelocal"],
    bodyLimit: 64 * 1024,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: "array" } },
  });
  const secure = config.publicUrl.startsWith("https://");
  const origin = new URL(config.publicUrl).origin;

  app.decorateRequest("userId", "");
  app.decorateRequest("userName", "");
  app.decorateRequest("userGoogle", false);
  // Some clients send a JSON content type on every request. An empty body then means no body.
  const json = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) =>
    body === "" ? done(null, undefined) : json(request, String(body), done),
  );
  app.addContentTypeParser(
    "image/jpeg",
    { parseAs: "buffer", bodyLimit: MAX_PHOTO_BYTES },
    (_request, body, done) => done(null, body),
  );
  await app.register(cookie);
  const redis = config.redisUrl ? quickRedis(config.redisUrl) : null;
  redis?.on("error", (err) => app.log.warn({ err }, "Valkey is not available"));
  await app.register(rateLimit, {
    max: config.rateLimitPerMinute,
    timeWindow: "1 minute",
    ...(redis ? { redis } : {}),
    // The site matters more than its limits. Traefik keeps its own limit meanwhile.
    skipOnError: true,
  });

  /** Browsers always send Origin on cross-site writes, so a foreign one is a forged request. */
  app.addHook("onRequest", async (request) => {
    const sent = request.headers.origin;
    if (request.method !== "GET" && request.method !== "HEAD" && sent && sent !== origin) {
      throw new ApiError(403, "bad_origin", "request came from another site");
    }
  });

  app.setErrorHandler((raised: RouteError, request, reply) => {
    // The router reports any failure of the session check as 401. The first cause is the true one.
    const error: RouteError = raised.errors?.[0] ?? raised;
    if (error instanceof ApiError) {
      return reply.code(error.status).send({ code: error.code, message: error.message });
    }
    if (error.validation) {
      return reply.code(400).send({ code: "invalid_request", message: error.message });
    }
    const status = error.statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ code: "rejected", message: error.message });
    request.log.error({ err: error }, "request failed");
    return reply.code(500).send({ code: "internal", message: "something went wrong" });
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ code: "not_found", message: "no such route" }),
  );

  const params = (request: FastifyRequest) => request.params as Params;
  const key = (request: FastifyRequest) => request.headers["idempotency-key"] as string;

  const visitorOf = (request: FastifyRequest) => {
    const visitor = request.cookies[VISITOR_COOKIE];
    return visitor && UUID.test(visitor) ? visitor : null;
  };
  const signIn = (reply: FastifyReply, secret: string) =>
    reply.setCookie(SESSION_COOKIE, secret, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge: config.sessionDays * 86_400,
    });

  const serviceHandlers = {
    async startGoogle(_request: FastifyRequest, reply: FastifyReply) {
      if (!google) throw new ApiError(503, "feature_off", "Google sign-in is switched off");
      const attempt = newAttempt();
      reply.setCookie(ATTEMPT_COOKIE, JSON.stringify(attempt), {
        path: ATTEMPT_PATH,
        httpOnly: true,
        sameSite: "lax",
        secure,
        maxAge: ATTEMPT_SECONDS,
      });
      return reply.redirect(google.startUrl(attempt));
    },
    async finishGoogle(request: FastifyRequest, reply: FastifyReply) {
      const { code, state } = request.query as { code?: string; state?: string };
      const saved = request.cookies[ATTEMPT_COOKIE];
      reply.clearCookie(ATTEMPT_COOKIE, { path: ATTEMPT_PATH });
      try {
        const attempt: Attempt | null = saved ? JSON.parse(saved) : null;
        // A foreign state means someone else started this sign-in.
        if (!google || !code || !attempt || attempt.state !== state) {
          return reply.redirect("/?signin=failed");
        }
        const account = await google.account(code, attempt);
        const current = request.cookies[SESSION_COOKIE];
        const secret = await store.signInWithGoogle(account, current ?? null, visitorOf(request));
        if (secret) signIn(reply, secret);
        return reply.redirect("/");
      } catch (err) {
        request.log.warn({ err }, "Google sign-in failed");
        return reply.redirect("/?signin=failed");
      }
    },
    async createSession(request: FastifyRequest, reply: FastifyReply) {
      const { name } = request.body as Body<"createSession">;
      const { user, secret } = await store.createSession(name, visitorOf(request));
      signIn(reply, secret);
      return reply.code(201).send(user);
    },
    async deleteSession(request: FastifyRequest, reply: FastifyReply) {
      await store.deleteSession(request.cookies[SESSION_COOKIE] ?? "");
      return reply.clearCookie(SESSION_COOKIE, { path: "/" }).code(204).send();
    },
    async createSigninCode(request: FastifyRequest, reply: FastifyReply) {
      return reply.code(201).send(await store.createSigninCode(request.userId));
    },
    async claimSigninCode(request: FastifyRequest, reply: FastifyReply) {
      const { code } = request.body as Body<"claimSigninCode">;
      const { user, secret } = await store.claimSigninCode(code);
      signIn(reply, secret);
      return reply.code(201).send(user);
    },
    async getMe(request: FastifyRequest) {
      return { id: request.userId, name: request.userName, google: request.userGoogle };
    },
    async listGroups(request: FastifyRequest) {
      await store.markActive(request.userId);
      return { groups: await store.listGroups(request.userId) };
    },
    async createGroup(request: FastifyRequest, reply: FastifyReply) {
      const { name, currency } = request.body as Body<"createGroup">;
      return reply.code(201).send(await store.createGroup(request.userId, name, currency));
    },
    async getGroup(request: FastifyRequest) {
      await store.markActive(request.userId);
      return store.getGroup(request.userId, params(request).groupId);
    },
    async renameGroup(request: FastifyRequest) {
      const { name } = request.body as Body<"renameGroup">;
      return store.renameGroup(request.userId, params(request).groupId, name);
    },
    async deleteGroup(request: FastifyRequest, reply: FastifyReply) {
      await store.deleteGroup(request.userId, params(request).groupId);
      return reply.code(204).send();
    },
    async listEntries(request: FastifyRequest) {
      const { before, limit } = request.query as { before?: number; limit: number };
      return store.listEntries(request.userId, params(request).groupId, before ?? null, limit);
    },
    async createExpense(request: FastifyRequest, reply: FastifyReply) {
      const body = request.body as Body<"createExpense">;
      const { groupId } = params(request);
      return reply
        .code(201)
        .send(await store.createExpense(request.userId, groupId, key(request), body));
    },
    async createSettlement(request: FastifyRequest, reply: FastifyReply) {
      const body = request.body as Body<"createSettlement">;
      const { groupId } = params(request);
      return reply
        .code(201)
        .send(await store.createSettlement(request.userId, groupId, key(request), body));
    },
    async editExpense(request: FastifyRequest, reply: FastifyReply) {
      const body = request.body as Body<"editExpense">;
      const { groupId, entryId } = params(request);
      return reply.code(201).send(await store.editExpense(request.userId, groupId, entryId, body));
    },
    async askAssistant(request: FastifyRequest) {
      if (!assistant) throw new ApiError(503, "feature_off", "the assistant is switched off");
      const { message, receipt } = request.body as Body<"askAssistant">;
      const { groupId } = params(request);
      if (!message.trim() && !receipt) {
        throw new ApiError(400, "invalid_request", "write a message or attach a receipt");
      }
      const group = await store.getGroup(request.userId, groupId);
      // A message costs a model call. A photo alone was already counted when it was read.
      if (message.trim())
        await store.claimReceiptScan(request.userId, groupId, config.receiptsPerDay);
      return assistant({
        message,
        receipt: receipt ?? null,
        members: group.members,
        myMemberId: group.myMemberId,
        currency: group.currency,
      });
    },
    async reverseEntry(request: FastifyRequest, reply: FastifyReply) {
      const { groupId, entryId } = params(request);
      return reply.code(201).send(await store.reverseEntry(request.userId, groupId, entryId));
    },
    async readReceipt(request: FastifyRequest) {
      if (!readReceipt) throw new ApiError(503, "feature_off", "receipt photos are switched off");
      const photo = request.body;
      if (!Buffer.isBuffer(photo) || photo.length < 4 || photo.readUInt16BE(0) !== 0xffd8) {
        throw new ApiError(400, "invalid_request", "send a JPEG photo");
      }
      await store.claimReceiptScan(request.userId, params(request).groupId, config.receiptsPerDay);
      return readReceipt(photo);
    },
    async getFeatures() {
      return { receipts: readReceipt !== null, telegram: bot !== null, google: google !== null };
    },
    async linkTelegram(request: FastifyRequest, reply: FastifyReply) {
      if (!bot) throw new ApiError(503, "feature_off", "Telegram is switched off");
      const url = await bot.linkUrl(request.userId, params(request).groupId);
      return reply.code(201).send({ url });
    },
    async getInvite(request: FastifyRequest) {
      return store.getInvite(params(request).token);
    },
    async joinGroup(request: FastifyRequest) {
      return store.joinGroup(request.userId, params(request).token);
    },
    async sendFeedback(request: FastifyRequest, reply: FastifyReply) {
      const { message, score } = request.body as Body<"sendFeedback">;
      await store.addFeedback(request.userId, message, score ?? null);
      return reply.code(204).send();
    },
    async addInterview(request: FastifyRequest, reply: FastifyReply) {
      await store.addInterview(request.body as Body<"addInterview">);
      return reply.code(204).send();
    },
    async recordVisit(request: FastifyRequest, reply: FastifyReply) {
      const { visitorId, source, campaign } = request.body as Body<"recordVisit">;
      await store.recordVisit(visitorId, source ?? null, campaign ?? null);
      reply.setCookie(VISITOR_COOKIE, visitorId, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure,
        maxAge: 30 * 86_400,
      });
      return reply.code(204).send();
    },
  };

  const securityHandlers = {
    async session(request: FastifyRequest) {
      const secret = request.cookies[SESSION_COOKIE];
      const user = secret ? await store.userBySession(secret) : null;
      if (!user) throw new ApiError(401, "signed_out", "sign in first");
      request.userId = user.id;
      request.userName = user.name;
      request.userGoogle = user.google;
    },
  };

  await app.register(openapiGlue, {
    specification: parse(await readFile(SPEC, "utf8")),
    serviceHandlers,
    securityHandlers,
  });

  if (bot) {
    const queue = config.redisUrl
      ? new UpdateQueue(
          config.redisUrl,
          (update) => bot.handle(update),
          (err) => app.log.warn({ err }, "bot queue"),
        )
      : null;
    app.addHook("onClose", async () => queue?.close());
    app.post("/v1/telegram/webhook", { config: { rateLimit: false } }, async (request) => {
      bot.assertGenuine(request.headers["x-telegram-bot-api-secret-token"]);
      const update = request.body as Update;
      await (queue ? queue.add(update) : bot.handle(update));
      return { ok: true };
    });
  }

  app.addHook("onClose", async () => redis?.disconnect());
  app.get("/healthz", { logLevel: "warn", config: { rateLimit: false } }, async () => ({
    ok: true,
  }));
  app.get("/readyz", { logLevel: "warn", config: { rateLimit: false } }, async () => {
    await store.ping();
    return { ok: true };
  });
  return app;
}
