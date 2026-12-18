import { createHash, randomBytes } from "node:crypto";
import type { components, operations } from "@bolisu/contract";
import {
  balances,
  expensePostings,
  itemShares,
  LedgerError,
  type Posting,
  type Share,
  settlementPostings,
  simplify,
} from "@bolisu/ledger";
import { type Db, type Tx, transaction } from "./db.ts";
import { ApiError, notFound } from "./errors.ts";

type Schemas = components["schemas"];
type Currency = Schemas["Currency"];
type Interview = operations["addInterview"]["requestBody"]["content"]["application/json"];

const hash = (value: string) => createHash("sha256").update(value).digest();
const token = (bytes: number) => randomBytes(bytes).toString("base64url");
/** No 0, O, 1 or I, so a code read off one screen is typed right on another. 32 letters: 256 % 32 is 0. */
const CODE_LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_MINUTES = 10;

const ENTRY = `
  select e.id, e.seq, e.kind, e.title, e.amount, e.currency, e.payer_id as "payerId",
    e.created_at as "createdAt", e.reverses_id as "reversesId", e.edit_of as "editOf", e.items,
    exists (select from entries r where r.reverses_id = e.id) as reversed,
    (select json_agg(json_build_object('memberId', p.member_id, 'amount', p.amount) order by p.member_id)
       from postings p where p.entry_id = e.id) as postings
  from entries e`;

type EntryRow = Omit<Schemas["Entry"], "createdAt"> & { createdAt: Date };
const toEntry = (row: EntryRow): Schemas["Entry"] => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  postings: row.postings ?? [],
});

type NewEntry = {
  kind: Schemas["Entry"]["kind"];
  title: string;
  amount: number;
  currency: Currency;
  payerId: string;
  postings: Posting[];
  reversesId?: string;
  editOf?: string;
  items?: Schemas["ExpenseItem"][];
};
type ExpenseInput = Schemas["ExpenseInput"];

/** An expense comes split by shares or by the lines of the bill, never both. */
function sharesOf(body: ExpenseInput): Share[] {
  const { items, shares } = body;
  if (items && shares) throw new ApiError(400, "invalid_request", "send shares or items, not both");
  if (items) {
    const sum = items.reduce((total, item) => total + item.amount, 0);
    if (sum !== body.amount) {
      throw new ApiError(400, "items_total", "the lines must add up to the amount");
    }
    return fromLedger(() => itemShares(items));
  }
  if (!shares) throw new ApiError(400, "invalid_request", "send shares or items");
  return shares;
}

/** Everyone the expense names: the payer, and every person in a share or a line. */
const peopleOf = (body: ExpenseInput) => [
  body.payerId,
  ...(body.items?.flatMap((item) => item.memberIds) ?? []),
  ...(body.shares?.map((share) => share.memberId) ?? []),
];

export class Store {
  readonly #db: Db;
  readonly #sessionDays: number;
  readonly #active = new Set<string>();
  #activeDay = "";

  constructor(db: Db, sessionDays: number) {
    this.#db = db;
    this.#sessionDays = sessionDays;
  }

  async ping(): Promise<void> {
    await this.#db.query("select 1");
  }

  async createSession(name: string, visitorId: string | null) {
    return transaction(this.#db, async (tx) => {
      const { rows } = await tx.query<Schemas["User"]>(
        "insert into users (name, visitor_id) values ($1, $2) returning id, name",
        [name.trim(), visitorId],
      );
      const created = rows[0];
      if (!created) throw new Error("user was not created");
      return { user: created, secret: await this.#startSession(tx, created.id) };
    });
  }

  async #startSession(tx: Tx, userId: string): Promise<string> {
    const secret = token(32);
    await tx.query(
      "insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))",
      [hash(secret), userId, this.#sessionDays],
    );
    return secret;
  }

  /**
   * A known Google account brings its person back. An unknown one is attached to whoever is signed
   * in, or becomes a new person. Returns a new session, or null when the current one stays.
   */
  async signInWithGoogle(
    account: { subject: string; name: string },
    currentSecret: string | null,
    visitorId: string | null,
  ): Promise<string | null> {
    const current = currentSecret ? await this.userBySession(currentSecret) : null;
    return transaction(this.#db, async (tx) => {
      const known = await tx.query<{ id: string }>("select id from users where google_sub = $1", [
        account.subject,
      ]);
      const knownId = known.rows[0]?.id;
      if (knownId) return knownId === current?.id ? null : this.#startSession(tx, knownId);
      if (current) {
        const attached = await tx.query(
          "update users set google_sub = $1 where id = $2 and google_sub is null",
          [account.subject, current.id],
        );
        if (attached.rowCount === 1) return null;
      }
      const { rows } = await tx.query<{ id: string }>(
        `insert into users (name, visitor_id, google_sub) values ($1, $2, $3)
         on conflict (google_sub) do update set google_sub = excluded.google_sub returning id`,
        [account.name, visitorId, account.subject],
      );
      const created = rows[0];
      if (!created) throw new Error("user was not created");
      return this.#startSession(tx, created.id);
    });
  }

  async userBySession(secret: string): Promise<Schemas["Me"] | null> {
    const { rows } = await this.#db.query<Schemas["Me"]>(
      `select u.id, u.name, u.google_sub is not null as google from sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now()`,
      [hash(secret)],
    );
    return rows[0] ?? null;
  }

  /** A newer code replaces the older one, so only the last code shown works. */
  async createSigninCode(userId: string): Promise<Schemas["SigninCode"]> {
    const letters = Array.from(randomBytes(8), (b) => CODE_LETTERS[b % 32]).join("");
    return transaction(this.#db, async (tx) => {
      await tx.query("delete from signin_codes where user_id = $1 or expires_at < now()", [userId]);
      const { rows } = await tx.query<{ expiresAt: Date }>(
        `insert into signin_codes (code_hash, user_id, expires_at)
         values ($1, $2, now() + make_interval(mins => $3)) returning expires_at as "expiresAt"`,
        [hash(letters), userId, CODE_MINUTES],
      );
      const expiresAt = rows[0]?.expiresAt;
      if (!expiresAt) throw new Error("sign-in code was not stored");
      return {
        code: `${letters.slice(0, 4)}-${letters.slice(4)}`,
        expiresAt: expiresAt.toISOString(),
      };
    });
  }

  /** The code is spent by the first claim, even when two devices send it at once. */
  async claimSigninCode(code: string) {
    const letters = code.toUpperCase().replace(/[\s-]/g, "");
    const invalid = new ApiError(400, "code_invalid", "sign-in code is wrong, used or expired");
    if (!/^[2-9A-HJ-NP-Z]{8}$/.test(letters)) throw invalid;
    return transaction(this.#db, async (tx) => {
      const { rows } = await tx.query<Schemas["User"]>(
        `with spent as (
           delete from signin_codes where code_hash = $1 and expires_at > now() returning user_id
         )
         select u.id, u.name from users u join spent on spent.user_id = u.id`,
        [hash(letters)],
      );
      const user = rows[0];
      if (!user) throw invalid;
      return { user, secret: await this.#startSession(tx, user.id) };
    });
  }

  async deleteSession(secret: string): Promise<void> {
    await this.#db.query("delete from sessions where token_hash = $1", [hash(secret)]);
  }

  /** Once a day per person is enough, so later views of the same day skip the database. */
  async markActive(userId: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.#activeDay) {
      this.#activeDay = today;
      this.#active.clear();
    }
    if (this.#active.has(userId)) return;
    await this.#db.query("insert into activity (user_id) values ($1) on conflict do nothing", [
      userId,
    ]);
    this.#active.add(userId);
  }

  async #assertMember(userId: string, groupId: string, tx: Db | Tx = this.#db): Promise<void> {
    const { rowCount } = await tx.query(
      `select from members m join groups g on g.id = m.group_id
       where m.group_id = $1 and m.user_id = $2 and g.deleted_at is null`,
      [groupId, userId],
    );
    if (!rowCount) throw notFound("group");
  }

  async #summaries(
    userId: string,
    groupId: string | null,
    tx: Db | Tx = this.#db,
  ): Promise<Schemas["GroupSummary"][]> {
    const { rows } = await tx.query<Schemas["GroupSummary"]>(
      `select g.id, g.name, g.currency, m.id as "myMemberId",
         (select count(*) from members c where c.group_id = g.id) as "memberCount"
       from members m join groups g on g.id = m.group_id
       where m.user_id = $1 and ($2::uuid is null or g.id = $2) and g.deleted_at is null
       order by g.created_at desc`,
      [userId, groupId],
    );
    return rows;
  }

  listGroups(userId: string) {
    return this.#summaries(userId, null);
  }

  async #summary(userId: string, groupId: string, tx?: Tx): Promise<Schemas["GroupSummary"]> {
    const [group] = await this.#summaries(userId, groupId, tx);
    if (!group) throw notFound("group");
    return group;
  }

  createGroup(userId: string, name: string, currency: Currency) {
    return transaction(this.#db, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        "insert into groups (name, currency, invite_token) values ($1, $2, $3) returning id",
        [name.trim(), currency, token(16)],
      );
      const id = rows[0]?.id;
      if (!id) throw new Error("group was not created");
      await tx.query("insert into members (group_id, user_id) values ($1, $2)", [id, userId]);
      return this.#summary(userId, id, tx);
    });
  }

  renameGroup(userId: string, groupId: string, name: string) {
    return transaction(this.#db, async (tx) => {
      await this.#assertMember(userId, groupId, tx);
      await tx.query("update groups set name = $2 where id = $1", [groupId, name.trim()]);
      return this.#summary(userId, groupId, tx);
    });
  }

  /** For every member at once. The entries stay, so a mistaken delete can be undone in the database. */
  async deleteGroup(userId: string, groupId: string): Promise<void> {
    await this.#assertMember(userId, groupId);
    await this.#db.query(
      "update groups set deleted_at = now() where id = $1 and deleted_at is null",
      [groupId],
    );
  }

  /** One round trip: under load the number of trips costs more than the work inside them. */
  async getGroup(userId: string, groupId: string): Promise<Schemas["GroupDetail"]> {
    type Row = Omit<Schemas["GroupDetail"], "currencies"> & {
      sums: (Posting & { currency: Currency })[];
    };
    const { rows } = await this.#db.query<Row>(
      `select g.id, g.name, g.currency, g.invite_token as "inviteToken", me.id as "myMemberId",
         (select json_agg(json_build_object('id', m.id, 'name', u.name) order by m.joined_at, m.id)
          from members m join users u on u.id = m.user_id where m.group_id = g.id) as members,
         (select coalesce(json_agg(s order by s.currency, s."memberId"), '[]') from (
            select currency, member_id as "memberId", sum(amount)::bigint as amount
            from postings where group_id = g.id group by currency, member_id) s) as sums
       from groups g join members me on me.group_id = g.id and me.user_id = $2
       where g.id = $1 and g.deleted_at is null`,
      [groupId, userId],
    );
    if (!rows[0]) throw notFound("group");
    const { sums, ...group } = rows[0];
    const currencies = [...Map.groupBy(sums, (row) => row.currency)].map(([currency, own]) => {
      const open = balances(own.map(({ memberId, amount }) => ({ memberId, amount })));
      return { currency, balances: open, transfers: simplify(open) };
    });
    return { ...group, currencies };
  }

  async listEntries(userId: string, groupId: string, before: number | null, limit: number) {
    await this.#assertMember(userId, groupId);
    const { rows } = await this.#db.query<EntryRow>(
      `${ENTRY} where e.group_id = $1 and ($2::bigint is null or e.seq < $2)
       order by e.seq desc limit $3`,
      [groupId, before, limit + 1],
    );
    const entries = rows.slice(0, limit).map(toEntry);
    return { entries, nextBefore: rows.length > limit ? (entries.at(-1)?.seq ?? null) : null };
  }

  async #entry(tx: Tx, groupId: string, entryId: string): Promise<Schemas["Entry"]> {
    const { rows } = await tx.query<EntryRow>(`${ENTRY} where e.group_id = $1 and e.id = $2`, [
      groupId,
      entryId,
    ]);
    if (!rows[0]) throw notFound("entry");
    return toEntry(rows[0]);
  }

  async #assertMembers(tx: Tx, groupId: string, ids: string[]): Promise<void> {
    const unique = [...new Set(ids)];
    const { rows } = await tx.query<{ count: number }>(
      "select count(*) from members where group_id = $1 and id = any($2::uuid[])",
      [groupId, unique],
    );
    if (rows[0]?.count !== unique.length) {
      throw new ApiError(422, "unknown_member", "everyone in the entry must belong to the group");
    }
  }

  async #insertEntry(tx: Tx, userId: string, groupId: string, entry: NewEntry): Promise<string> {
    if (entry.postings.length === 0) {
      throw new ApiError(422, "no_effect", "this expense does not change any balance");
    }
    const { rows } = await tx.query<{ id: string }>(
      `insert into entries (group_id, kind, title, amount, currency, payer_id, created_by, reverses_id, edit_of, items)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [
        groupId,
        entry.kind,
        entry.title.trim(),
        entry.amount,
        entry.currency,
        entry.payerId,
        userId,
        entry.reversesId ?? null,
        entry.editOf ?? null,
        entry.items ? JSON.stringify(entry.items) : null,
      ],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error("entry was not created");
    await tx.query(
      `insert into postings (entry_id, group_id, member_id, currency, amount)
       select $1, $2, * from unnest($3::uuid[], $4::text[], $5::bigint[])`,
      [
        id,
        groupId,
        entry.postings.map((p) => p.memberId),
        entry.postings.map(() => entry.currency),
        entry.postings.map((p) => p.amount),
      ],
    );
    return id;
  }

  /** A second request with the same key waits for the first one, then returns its entry. */
  #writeOnce(
    userId: string,
    groupId: string,
    key: string,
    request: unknown,
    build: () => NewEntry,
    memberIds: string[],
  ): Promise<Schemas["Entry"]> {
    const requestHash = hash(JSON.stringify([groupId, request]));
    return transaction(this.#db, async (tx) => {
      await this.#assertMember(userId, groupId, tx);
      const claimed = await tx.query(
        `insert into idempotency_keys (user_id, key, request_hash) values ($1, $2, $3)
         on conflict do nothing`,
        [userId, key, requestHash],
      );
      if (claimed.rowCount === 0) {
        const { rows } = await tx.query<{ request_hash: Buffer; entry_id: string }>(
          "select request_hash, entry_id from idempotency_keys where user_id = $1 and key = $2",
          [userId, key],
        );
        if (!rows[0]?.request_hash.equals(requestHash)) {
          throw new ApiError(409, "key_reused", "this idempotency key belongs to another request");
        }
        return this.#entry(tx, groupId, rows[0].entry_id);
      }
      await this.#assertMembers(tx, groupId, memberIds);
      const id = await this.#insertEntry(tx, userId, groupId, build());
      await tx.query("update idempotency_keys set entry_id = $3 where user_id = $1 and key = $2", [
        userId,
        key,
        id,
      ]);
      return this.#entry(tx, groupId, id);
    });
  }

  createExpense(userId: string, groupId: string, key: string, body: ExpenseInput) {
    return this.#writeOnce(
      userId,
      groupId,
      key,
      { expense: body },
      () => ({
        kind: "expense",
        title: body.title,
        amount: body.amount,
        currency: body.currency,
        payerId: body.payerId,
        postings: fromLedger(() => expensePostings(body.payerId, body.amount, sharesOf(body))),
        ...(body.items ? { items: body.items } : {}),
      }),
      peopleOf(body),
    );
  }

  /** The old expense is reversed and the new one points to it, in one transaction. */
  editExpense(userId: string, groupId: string, entryId: string, body: ExpenseInput) {
    return transaction(this.#db, async (tx) => {
      await this.#assertMember(userId, groupId, tx);
      await tx.query("select from entries where id = $1 for update", [entryId]);
      const original = await this.#entry(tx, groupId, entryId);
      if (original.kind !== "expense") {
        throw new ApiError(409, "not_editable", "only an expense can be edited");
      }
      if (original.reversed) {
        throw new ApiError(409, "already_reversed", "this expense was already undone or edited");
      }
      const shares = sharesOf(body);
      await this.#assertMembers(tx, groupId, peopleOf(body));
      const postings = fromLedger(() => expensePostings(body.payerId, body.amount, shares));
      await this.#insertEntry(tx, userId, groupId, {
        kind: "reversal",
        title: original.title,
        amount: original.amount,
        currency: original.currency,
        payerId: original.payerId,
        postings: original.postings.map((p) => ({ memberId: p.memberId, amount: -p.amount })),
        reversesId: original.id,
      });
      const id = await this.#insertEntry(tx, userId, groupId, {
        kind: "expense",
        title: body.title,
        amount: body.amount,
        currency: body.currency,
        payerId: body.payerId,
        postings,
        editOf: original.id,
        ...(body.items ? { items: body.items } : {}),
      });
      return this.#entry(tx, groupId, id);
    });
  }

  createSettlement(
    userId: string,
    groupId: string,
    key: string,
    body: { fromId: string; toId: string; amount: number; currency: Currency },
  ) {
    return this.#writeOnce(
      userId,
      groupId,
      key,
      { settlement: body },
      () => ({
        kind: "settlement",
        title: "settlement",
        amount: body.amount,
        currency: body.currency,
        payerId: body.fromId,
        postings: fromLedger(() => settlementPostings(body.fromId, body.toId, body.amount)),
      }),
      [body.fromId, body.toId],
    );
  }

  reverseEntry(userId: string, groupId: string, entryId: string) {
    return transaction(this.#db, async (tx) => {
      await this.#assertMember(userId, groupId, tx);
      await tx.query("select from entries where id = $1 for update", [entryId]);
      const original = await this.#entry(tx, groupId, entryId);
      if (original.kind === "reversal" || original.reversed) {
        throw new ApiError(409, "already_reversed", "this entry cannot be undone");
      }
      const id = await this.#insertEntry(tx, userId, groupId, {
        kind: "reversal",
        title: original.title,
        amount: original.amount,
        currency: original.currency,
        payerId: original.payerId,
        postings: original.postings.map((p) => ({ memberId: p.memberId, amount: -p.amount })),
        reversesId: original.id,
      });
      return this.#entry(tx, groupId, id);
    });
  }

  /** Counts a paid third-party call before it is made, for group members only. */
  async claimReceiptScan(userId: string, groupId: string, perDay: number): Promise<void> {
    await this.#assertMember(userId, groupId);
    const { rows } = await this.#db.query<{ scans: number }>(
      `insert into receipt_scans (user_id) values ($1)
       on conflict (user_id, day) do update set scans = receipt_scans.scans + 1 returning scans`,
      [userId],
    );
    if ((rows[0]?.scans ?? 0) > perDay) {
      throw new ApiError(429, "scan_limit", "daily limit of receipt photos is used up");
    }
  }

  async getInvite(inviteToken: string) {
    const { rows } = await this.#db.query<{ groupName: string; memberCount: number }>(
      `select name as "groupName", (select count(*) from members m where m.group_id = g.id) as "memberCount"
       from groups g where invite_token = $1 and deleted_at is null`,
      [inviteToken],
    );
    if (!rows[0]) throw notFound("invite");
    return rows[0];
  }

  joinGroup(userId: string, inviteToken: string) {
    return transaction(this.#db, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        "select id from groups where invite_token = $1 and deleted_at is null",
        [inviteToken],
      );
      const id = rows[0]?.id;
      if (!id) throw notFound("invite");
      await tx.query(
        "insert into members (group_id, user_id) values ($1, $2) on conflict (group_id, user_id) do nothing",
        [id, userId],
      );
      return this.#summary(userId, id, tx);
    });
  }

  async addFeedback(userId: string, message: string, score: number | null): Promise<void> {
    await this.#db.query("insert into feedback (user_id, message, score) values ($1, $2, $3)", [
      userId,
      message,
      score,
    ]);
  }

  /** The page chooses the id, so a repeated send does not count one person twice. */
  async addInterview(interview: Interview): Promise<void> {
    const { id, mode, sharedBy, qualifies, seconds, commitment, ...answers } = interview;
    await this.#db.query(
      `insert into interviews (id, mode, shared_by, qualifies, seconds, commitment, answers)
       values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing`,
      [id, mode, sharedBy ?? null, qualifies, seconds, commitment, JSON.stringify(answers)],
    );
  }

  async recordVisit(visitorId: string, source: string | null, campaign: string | null) {
    await this.#db.query(
      "insert into visits (visitor_id, source, campaign) values ($1, $2, $3) on conflict do nothing",
      [visitorId, source, campaign],
    );
  }

  async createTelegramLink(userId: string, groupId: string): Promise<string> {
    await this.#assertMember(userId, groupId);
    const secret = token(16);
    await this.#db.query(
      "insert into telegram_links (token_hash, user_id, group_id) values ($1, $2, $3)",
      [hash(secret), userId, groupId],
    );
    return secret;
  }

  /** One-time link. A Telegram account moves to whoever linked it last. Returns the group name. */
  linkTelegram(secret: string, telegramId: number): Promise<string | null> {
    return transaction(this.#db, async (tx) => {
      const { rows } = await tx.query<{ user_id: string; group_id: string; expired: boolean }>(
        "delete from telegram_links where token_hash = $1 returning user_id, group_id, expires_at < now() as expired",
        [hash(secret)],
      );
      const link = rows[0];
      if (!link || link.expired) return null;
      await tx.query("update users set telegram_id = null where telegram_id = $1", [telegramId]);
      await tx.query("update users set telegram_id = $2, telegram_group_id = $3 where id = $1", [
        link.user_id,
        telegramId,
        link.group_id,
      ]);
      return (await this.#summary(link.user_id, link.group_id, tx)).name;
    });
  }

  async telegramAccount(telegramId: number): Promise<{ userId: string; groupId: string } | null> {
    const { rows } = await this.#db.query<{ userId: string; groupId: string }>(
      `select u.id as "userId", u.telegram_group_id as "groupId" from users u
       join groups g on g.id = u.telegram_group_id and g.deleted_at is null
       where u.telegram_id = $1`,
      [telegramId],
    );
    return rows[0] ?? null;
  }

  async claimTelegramUpdate(updateId: number): Promise<boolean> {
    const { rowCount } = await this.#db.query(
      "insert into telegram_updates (update_id) values ($1) on conflict do nothing",
      [updateId],
    );
    return rowCount === 1;
  }

  async releaseTelegramUpdate(updateId: number): Promise<void> {
    await this.#db.query("delete from telegram_updates where update_id = $1", [updateId]);
  }

  async createTelegramDraft(
    account: { userId: string; groupId: string },
    title: string,
    amount: number,
  ): Promise<string> {
    const { rows } = await this.#db.query<{ id: string }>(
      "insert into telegram_drafts (user_id, group_id, title, amount) values ($1, $2, $3, $4) returning id",
      [account.userId, account.groupId, title, amount],
    );
    if (!rows[0]) throw new Error("draft was not created");
    return rows[0].id;
  }

  async telegramDraft(userId: string, draftId: string) {
    const { rows } = await this.#db.query<{
      id: string;
      userId: string;
      groupId: string;
      title: string;
      amount: number;
    }>(
      `select id, user_id as "userId", group_id as "groupId", title, amount from telegram_drafts
       where user_id = $1 and id::text = $2`,
      [userId, draftId],
    );
    return rows[0] ?? null;
  }
}

function fromLedger<T>(compute: () => T): T {
  try {
    return compute();
  } catch (error) {
    if (error instanceof LedgerError) throw new ApiError(422, "invalid_entry", error.message);
    throw error;
  }
}
