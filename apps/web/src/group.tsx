import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { client, type Schemas, unwrap, useFeatures } from "./api.ts";
import { AssistantLine, type useAssistant as UseAssistant, useAssistant } from "./assistant.tsx";
import { IconBack, IconCamera, IconMore, IconPlus, IconSend } from "./icons.tsx";
import { InstallApp } from "./install.tsx";
import { ItemLines, type Line, newLine, readLines } from "./items.tsx";
import { CURRENCIES, type Currency, formatMoney, parseAmount, plural } from "./money.ts";
import { type ExpenseDraft, nameOf } from "./people.ts";
import { ReceiptPhoto } from "./receipt.tsx";
import { Sheet } from "./sheet.tsx";
import { Arrow, Failure, Field, Shell } from "./ui.tsx";

type Group = Schemas["GroupDetail"];
type Entry = Schemas["Entry"];
type Assistant = ReturnType<typeof UseAssistant>;
type Panel =
  | { kind: "expense"; draft: ExpenseDraft | null }
  | { kind: "settle" }
  | { kind: "entry"; entry: Entry }
  | { kind: "group" };

/** Keeps one key until the write succeeds, so a retry after a lost reply is not a second expense. */
function useIdempotencyKey() {
  const key = useRef<string>(crypto.randomUUID());
  return {
    header: () => ({ "idempotency-key": key.current }),
    renew: () => {
      key.current = crypto.randomUUID();
    },
  };
}

function useRefresh(groupId: string) {
  const cache = useQueryClient();
  return () => cache.invalidateQueries({ queryKey: ["group", groupId] });
}

/** Whole amounts are shown without cents, so "2000" stays "2000" in the form. */
const forForm = (amount: number) =>
  amount % 100 === 0 ? String(amount / 100) : (amount / 100).toFixed(2).replace(".", ",");

/**
 * Reads who shared an equal split back from its postings: everyone who owes, and the payer when
 * the payer kept a share.
 */
const sharersOf = (entry: Entry) =>
  entry.postings
    .filter((p) => p.amount < 0 || (p.memberId === entry.payerId && p.amount < entry.amount))
    .map((p) => p.memberId);

/** Without the assistant, "продукты 12 000" still opens the form with the title and the sum. */
function quickDraft(group: Group, text: string): ExpenseDraft {
  const found = /\d[\d\s]*(?:[.,]\d{1,2})?/.exec(text);
  const amount = found ? parseAmount(found[0]) : null;
  const title = (found ? text.replace(found[0], " ") : text).replace(/\s+/g, " ").trim();
  return {
    title: title.slice(0, 80),
    amount: amount ?? 0,
    currency: group.currency,
    payerId: group.myMemberId,
    memberIds: group.members.map((m) => m.id),
  };
}

const money = (amount: number, currency: Currency) => formatMoney(amount, currency);
const myBalance = (group: Group, currency: Group["currencies"][number]) =>
  currency.balances.find((b) => b.memberId === group.myMemberId)?.amount ?? 0;

function Header({
  group,
  onMenu,
  onSettle,
}: {
  group: Group;
  onMenu: () => void;
  onSettle: () => void;
}) {
  const open = group.currencies.filter((c) => c.transfers.length > 0);
  return (
    <header className="appbar">
      <div className="bar">
        <Link href="/" className="icon-button" aria-label="Все группы">
          <IconBack />
        </Link>
        <div className="title">
          <h1>{group.name}</h1>
          <span>{plural(group.members.length, "участник", "участника", "участников")}</span>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Настройки группы"
          onClick={onMenu}
        >
          <IconMore />
        </button>
      </div>
      <div className="summary">
        {open.length === 0 ? (
          <h2>Долгов нет</h2>
        ) : (
          <>
            <div>
              {open.map((c) => {
                const mine = myBalance(group, c);
                return (
                  <h2 key={c.currency} className={mine < 0 ? "owes" : mine > 0 ? "owed" : ""}>
                    {mine === 0
                      ? "Вы в расчёте"
                      : `${mine > 0 ? "Вам должны" : "Вы должны"} ${money(Math.abs(mine), c.currency)}`}
                  </h2>
                );
              })}
            </div>
            <button type="button" className="primary compact" onClick={onSettle}>
              Рассчитаться
            </button>
          </>
        )}
      </div>
    </header>
  );
}

function Settle({ group, onDone }: { group: Group; onDone: () => void }) {
  const refresh = useRefresh(group.id);
  const key = useIdempotencyKey();
  const settle = useMutation({
    mutationFn: (body: { fromId: string; toId: string; amount: number; currency: Currency }) =>
      unwrap(
        client.POST("/v1/groups/{groupId}/settlements", {
          params: { path: { groupId: group.id }, header: key.header() },
          body,
        }),
      ),
    onSuccess: async () => {
      key.renew();
      await refresh();
      onDone();
    },
  });
  const mineFirst = (t: { from: string; to: string }) =>
    t.from === group.myMemberId || t.to === group.myMemberId ? 0 : 1;
  return (
    <div className="stack">
      {group.currencies
        .filter((c) => c.transfers.length > 0)
        .map((c) => (
          <ul key={c.currency} className="transfers">
            {[...c.transfers]
              .sort((a, b) => mineFirst(a) - mineFirst(b))
              .map((t) => (
                <li key={`${t.from}-${t.to}`}>
                  <span className="route">
                    {nameOf(group, t.from)} <Arrow /> {nameOf(group, t.to)}
                  </span>
                  <strong>{money(t.amount, c.currency)}</strong>
                  <button
                    type="button"
                    disabled={settle.isPending}
                    onClick={() =>
                      settle.mutate({
                        fromId: t.from,
                        toId: t.to,
                        amount: t.amount,
                        currency: c.currency,
                      })
                    }
                  >
                    Переведено
                  </button>
                </li>
              ))}
          </ul>
        ))}
      <p className="hint">
        Это наименьшее число переводов. Нажмите «Переведено», когда деньги ушли, и это увидят все.
      </p>
      <Failure error={settle.error} />
    </div>
  );
}

function InviteLink({ group }: { group: Group }) {
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}/i/${group.inviteToken}`;
  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: `Группа «${group.name}»`, url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
  };
  return (
    <>
      <output className="link">{url}</output>
      <button type="button" className="primary" onClick={share}>
        {copied ? "Ссылка скопирована" : "Отправить ссылку"}
      </button>
    </>
  );
}

function dayOf(iso: string): string {
  const day = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) return "Сегодня";
  if (day.toDateString() === yesterday.toDateString()) return "Вчера";
  return day.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

function EntryItem({
  group,
  entry,
  oldVersion,
  onOpen,
}: {
  group: Group;
  entry: Entry;
  oldVersion: boolean;
  onOpen: (entry: Entry) => void;
}) {
  const time = new Date(entry.createdAt).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (entry.kind === "reversal") {
    const what = entry.title === "settlement" ? "перевод" : entry.title;
    return <li className="system">Отмена: {what}</li>;
  }
  if (entry.kind === "settlement") {
    const receiver = entry.postings.find((p) => p.amount < 0)?.memberId ?? "";
    return (
      <li className={entry.reversed ? "system undone" : "system"}>
        <button type="button" onClick={() => onOpen(entry)}>
          Перевод: {nameOf(group, entry.payerId)} → {nameOf(group, receiver)} ·{" "}
          {money(entry.amount, entry.currency)}
        </button>
      </li>
    );
  }
  const paidByMe = entry.payerId === group.myMemberId;
  const share = entry.postings.find((p) => p.memberId === group.myMemberId)?.amount ?? 0;
  const status = oldVersion ? "Старая версия · " : entry.reversed ? "Отменено · " : "";
  const effect =
    entry.reversed || share === 0
      ? ""
      : share > 0
        ? ` · вам вернут ${money(share, entry.currency)}`
        : ` · ваша доля ${money(-share, entry.currency)}`;
  const classes = ["entry", paidByMe && "mine", entry.reversed && "undone"].filter(Boolean);
  return (
    <li className={classes.join(" ")}>
      <button type="button" onClick={() => onOpen(entry)}>
        <span className="what">
          <strong>{entry.title}</strong>
          <span className="sum">{money(entry.amount, entry.currency)}</span>
        </span>
        <span className="meta">
          {status}
          {entry.editOf && "изменено · "}
          {paidByMe ? "Оплата: вы" : `Оплата: ${nameOf(group, entry.payerId)}`}
          {effect}
        </span>
        <time dateTime={entry.createdAt}>{time}</time>
      </button>
    </li>
  );
}

function Feed({
  group,
  assistant,
  onOpen,
  onEdit,
}: {
  group: Group;
  assistant: Assistant;
  onOpen: (entry: Entry) => void;
  onEdit: (draft: ExpenseDraft) => void;
}) {
  const entries = useInfiniteQuery({
    queryKey: ["group", group.id, "entries"],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        client.GET("/v1/groups/{groupId}/entries", {
          params: {
            path: { groupId: group.id },
            query: pageParam === undefined ? {} : { before: pageParam },
          },
        }),
      ),
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
  const loaded = entries.data?.pages.flatMap((page) => page.entries) ?? [];
  // An edit shows the new version and the crossed-out old one, without its reversal.
  const edited = new Set(loaded.flatMap((entry) => (entry.editOf ? [entry.editOf] : [])));
  const shown = loaded
    .filter((e) => !(e.kind === "reversal" && edited.has(e.reversesId ?? "")))
    .reverse();
  const end = useRef<HTMLDivElement>(null);
  // Like a chat: the newest item sits above the input and comes into view when it changes.
  const newest = assistant.lines.at(-1)?.id ?? shown.at(-1)?.id;
  useLayoutEffect(() => {
    if (newest) end.current?.scrollIntoView({ block: "end" });
  }, [newest]);

  const items: React.ReactNode[] = [];
  let day = "";
  for (const entry of shown) {
    const label = dayOf(entry.createdAt);
    if (label !== day) {
      day = label;
      items.push(
        <li key={`day-${label}`} className="day">
          {label}
        </li>,
      );
    }
    items.push(
      <EntryItem
        key={entry.id}
        group={group}
        entry={entry}
        oldVersion={edited.has(entry.id)}
        onOpen={onOpen}
      />,
    );
  }
  return (
    <main className="feed-area">
      {group.members.length === 1 && (
        <section className="panel stack invite">
          <h2>Позовите остальных</h2>
          <p>
            Отправьте ссылку в общий чат. Регистрация не нужна, достаточно имени. Делить траты
            можно, когда в группе двое или больше.
          </p>
          <InviteLink group={group} />
        </section>
      )}
      {entries.hasNextPage && (
        <button type="button" className="quiet older" onClick={() => entries.fetchNextPage()}>
          Показать раньше
        </button>
      )}
      <ol className="feed">
        {items}
        {assistant.lines.map((line) => (
          <AssistantLine
            key={line.id}
            line={line}
            group={group}
            onSave={assistant.save}
            onEdit={onEdit}
          />
        ))}
      </ol>
      {!entries.isPending &&
        group.members.length > 1 &&
        shown.length === 0 &&
        assistant.lines.length === 0 && (
          <div className="empty">
            <p>
              <strong>Здесь будут общие траты.</strong>
            </p>
            <p>
              {assistant.on
                ? "Напишите внизу, например «продукты 12 000» или «такси 2000, я и Бек», или сфотографируйте чек. Сообщения и фото читает Google Gemini, мы их не храним."
                : "Нажмите плюс внизу или напишите, например, «продукты 12 000»."}
            </p>
          </div>
        )}
      <div ref={end} />
    </main>
  );
}

function Composer({
  group,
  assistant,
  onForm,
}: {
  group: Group;
  assistant: Assistant;
  onForm: (draft: ExpenseDraft | null) => void;
}) {
  const [text, setText] = useState("");
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    if (assistant.on) void assistant.ask(message);
    else onForm(quickDraft(group, message));
    setText("");
  };
  return (
    <form className="composer" onSubmit={send}>
      <button
        type="button"
        className="icon-button"
        aria-label="Добавить расход вручную"
        onClick={() => onForm(null)}
      >
        <IconPlus />
      </button>
      {assistant.on && (
        <label className="icon-button file">
          <input
            type="file"
            accept="image/*"
            aria-label="Сфотографировать чек"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void assistant.photo(file, text.trim());
              setText("");
            }}
          />
          <IconCamera />
        </label>
      )}
      <input
        name="message"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={500}
        autoComplete="off"
        enterKeyHint="send"
        placeholder={assistant.on ? "такси 2000, я и Бек" : "продукты 12 000"}
        aria-label="Сообщение помощнику"
      />
      <button
        type="submit"
        className="icon-button send"
        aria-label="Отправить"
        disabled={!text.trim()}
      >
        <IconSend />
      </button>
    </form>
  );
}

function ExpenseForm({
  group,
  draft,
  onDone,
}: {
  group: Group;
  draft: ExpenseDraft | null;
  onDone: () => void;
}) {
  const refresh = useRefresh(group.id);
  const key = useIdempotencyKey();
  const [problem, setProblem] = useState<Error | null>(null);
  const editing = draft?.entryId;
  const everyone = group.members.map((m) => m.id);
  const [byLines, setByLines] = useState(Boolean(draft?.items));
  const [currency, setCurrency] = useState<Currency>(draft?.currency ?? group.currency);
  const [lines, setLines] = useState<Line[]>(
    () =>
      draft?.items?.map((item) => ({
        ...newLine(item.memberIds),
        title: item.title ?? "",
        amount: forForm(item.amount),
      })) ?? [newLine(everyone)],
  );
  const save = useMutation({
    mutationFn: (body: Schemas["ExpenseInput"]) =>
      editing
        ? unwrap(
            client.PUT("/v1/groups/{groupId}/entries/{entryId}", {
              params: { path: { groupId: group.id, entryId: editing } },
              body,
            }),
          )
        : unwrap(
            client.POST("/v1/groups/{groupId}/expenses", {
              params: { path: { groupId: group.id }, header: key.header() },
              body,
            }),
          ),
  });
  const form = useRef<HTMLFormElement>(null);
  const fill = (name: string, value: string) => {
    const field = form.current?.elements.namedItem(name);
    if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
      field.value = value;
  };
  /** The split part of the body: the lines of the bill, or equal shares of the whole sum. */
  const splitOf = (
    data: FormData,
  ): Error | Pick<Schemas["ExpenseInput"], "amount" | "shares" | "items"> => {
    if (byLines) {
      const read = readLines(lines);
      const items: Schemas["ExpenseItem"][] = [];
      for (const [i, line] of read.entries()) {
        if (line.amount === null) return new Error(`Позиция ${i + 1}: введите сумму числом`);
        if (line.memberIds.length === 0) return new Error(`Позиция ${i + 1}: отметьте, кто`);
        items.push({
          ...(line.title ? { title: line.title } : {}),
          amount: line.amount,
          memberIds: line.memberIds,
        });
      }
      return { amount: items.reduce((sum, item) => sum + item.amount, 0), items };
    }
    const amount = parseAmount(String(data.get("amount")));
    const members = data.getAll("member").map(String);
    if (amount === null) return new Error("Введите сумму числом, например 12 500");
    if (members.length === 0) return new Error("Отметьте, на кого делим");
    return { amount, shares: members.map((memberId) => ({ memberId, weight: 1 })) };
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const split = splitOf(data);
    if (split instanceof Error) return setProblem(split);
    setProblem(null);
    save.mutate(
      {
        title: String(data.get("title")),
        currency: String(data.get("currency")) as Currency,
        payerId: String(data.get("payer")),
        ...split,
      },
      {
        onSuccess: async () => {
          key.renew();
          await refresh();
          onDone();
        },
      },
    );
  };
  return (
    <form ref={form} className="stack" onSubmit={submit} onChange={key.renew}>
      {editing && <p className="hint">Старая запись останется в ленте зачёркнутой.</p>}
      <div className="segmented" role="radiogroup" aria-label="Как делим">
        <label>
          <input type="radio" name="split" checked={!byLines} onChange={() => setByLines(false)} />
          Поровну
        </label>
        <label>
          <input type="radio" name="split" checked={byLines} onChange={() => setByLines(true)} />
          По позициям
        </label>
      </div>
      {!editing && !byLines && (
        <ReceiptPhoto
          groupId={group.id}
          onDraft={(read) => {
            key.renew();
            fill("title", read.title);
            fill("amount", (read.amount / 100).toFixed(2).replace(".", ","));
            if (read.currency) fill("currency", read.currency);
          }}
        />
      )}
      <Field label="За что">
        <input
          name="title"
          required
          maxLength={80}
          placeholder="Продукты"
          defaultValue={draft?.title}
        />
      </Field>
      <div className={byLines ? "" : "pair"}>
        {!byLines && (
          <Field label="Сумма">
            <input
              name="amount"
              required
              inputMode="decimal"
              autoComplete="off"
              placeholder="12 000"
              defaultValue={draft && draft.amount > 0 ? forForm(draft.amount) : undefined}
            />
          </Field>
        )}
        <Field label="Валюта">
          <select
            name="currency"
            defaultValue={draft?.currency ?? group.currency}
            onChange={(event) => setCurrency(event.target.value as Currency)}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Кто заплатил">
        <select name="payer" defaultValue={draft?.payerId ?? group.myMemberId}>
          {group.members.map((m) => (
            <option key={m.id} value={m.id}>
              {nameOf(group, m.id)}
            </option>
          ))}
        </select>
      </Field>
      {byLines ? (
        <ItemLines group={group} lines={lines} currency={currency} onChange={setLines} />
      ) : (
        <fieldset>
          <legend>Делим поровну между</legend>
          {group.members.map((m) => (
            <label key={m.id} className="check">
              <input
                type="checkbox"
                name="member"
                value={m.id}
                defaultChecked={draft ? draft.memberIds.includes(m.id) : true}
              />
              {nameOf(group, m.id)}
            </label>
          ))}
        </fieldset>
      )}
      <Failure error={problem ?? save.error} />
      <button type="submit" className="primary" disabled={save.isPending}>
        {editing ? "Сохранить" : "Добавить"}
      </button>
    </form>
  );
}

function EntryDetails({
  group,
  entry,
  onEdit,
  onDone,
}: {
  group: Group;
  entry: Entry;
  onEdit: (draft: ExpenseDraft) => void;
  onDone: () => void;
}) {
  const refresh = useRefresh(group.id);
  const [sure, setSure] = useState(false);
  const undo = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/v1/groups/{groupId}/entries/{entryId}/reversal", {
          params: { path: { groupId: group.id, entryId: entry.id } },
        }),
      ),
    onSuccess: async () => {
      await refresh();
      onDone();
    },
  });
  const when = new Date(entry.createdAt).toLocaleString("ru-RU", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
  const canEdit = entry.kind === "expense" && !entry.reversed;
  const canUndo = entry.kind !== "reversal" && !entry.reversed;
  return (
    <div className="stack">
      <p className="big-sum">{money(entry.amount, entry.currency)}</p>
      <dl className="draft">
        <dt>Оплата</dt>
        <dd>{nameOf(group, entry.payerId)}</dd>
        <dt>Когда</dt>
        <dd>{when}</dd>
      </dl>
      {entry.items && (
        <section className="stack tight">
          <h3>Что в чеке</h3>
          <ul className="shares">
            {entry.items.map((item, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines have no id and never reorder here
              <li key={i}>
                <span>
                  {item.title || `Позиция ${i + 1}`}
                  <small className="hint">
                    {" "}
                    ·{" "}
                    {item.memberIds.length === group.members.length
                      ? "все"
                      : item.memberIds.map((id) => nameOf(group, id)).join(", ")}
                  </small>
                </span>
                <strong>{money(item.amount, entry.currency)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      {entry.kind === "expense" && (
        <section className="stack tight">
          <h3>Что это меняет</h3>
          <ul className="shares">
            {entry.postings.map((p) => (
              <li key={p.memberId}>
                <span>{nameOf(group, p.memberId)}</span>
                <strong className={p.amount > 0 ? "owed" : "owes"}>
                  {p.amount > 0 ? "вернут " : "доля "}
                  {money(Math.abs(p.amount), entry.currency)}
                </strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      {entry.reversed && <p className="hint">Эту запись уже отменили или изменили.</p>}
      {sure ? (
        <section className="stack tight" aria-label="Отменить запись">
          <p>Отменить эту запись? Долги пересчитаются у всех, а запись останется в ленте.</p>
          <span className="actions">
            <button
              type="button"
              className="danger"
              disabled={undo.isPending}
              onClick={() => undo.mutate()}
            >
              Да, отменить
            </button>
            <button type="button" onClick={() => setSure(false)}>
              Нет
            </button>
          </span>
        </section>
      ) : (
        <span className="actions">
          {canEdit && (
            <button
              type="button"
              className="primary"
              onClick={() =>
                onEdit({
                  title: entry.title,
                  amount: entry.amount,
                  currency: entry.currency,
                  payerId: entry.payerId,
                  memberIds: sharersOf(entry),
                  ...(entry.items ? { items: entry.items } : {}),
                  entryId: entry.id,
                })
              }
            >
              Изменить
            </button>
          )}
          {canUndo && (
            <button type="button" onClick={() => setSure(true)}>
              Отменить запись
            </button>
          )}
        </span>
      )}
      <Failure error={undo.error} />
    </div>
  );
}

function GroupOptions({ group }: { group: Group }) {
  const cache = useQueryClient();
  const features = useFeatures();
  const [, navigate] = useLocation();
  const [sure, setSure] = useState(false);
  const path = { params: { path: { groupId: group.id } } };
  const rename = useMutation({
    mutationFn: (name: string) =>
      unwrap(client.PATCH("/v1/groups/{groupId}", { ...path, body: { name } })),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["group", group.id] }),
  });
  const remove = useMutation({
    mutationFn: () => unwrap(client.DELETE("/v1/groups/{groupId}", path)),
    onSuccess: () => {
      cache.removeQueries({ queryKey: ["group", group.id] });
      cache.invalidateQueries({ queryKey: ["groups"] });
      navigate("/", { replace: true });
    },
  });
  const telegram = useMutation({
    mutationFn: () => unwrap(client.POST("/v1/groups/{groupId}/telegram-link", path)),
  });
  const feedback = useMutation({
    mutationFn: (message: string) => unwrap(client.POST("/v1/feedback", { body: { message } })),
  });
  return (
    <div className="stack options">
      <section className="stack tight">
        <h3>Пригласить</h3>
        <p className="hint">
          {plural(group.members.length, "участник", "участника", "участников")}:{" "}
          {group.members.map((m) => nameOf(group, m.id)).join(", ")}
        </p>
        <InviteLink group={group} />
      </section>
      <InstallApp heading="h3" />
      {features.data?.telegram && (
        <section className="stack tight">
          <h3>Расходы из Telegram</h3>
          <p className="hint">Пишете боту «продукты 12 000», и он добавляет расход в эту группу.</p>
          {telegram.data ? (
            <a className="button" href={telegram.data.url} target="_blank" rel="noreferrer">
              Открыть бота
            </a>
          ) : (
            <button type="button" disabled={telegram.isPending} onClick={() => telegram.mutate()}>
              Подключить Telegram
            </button>
          )}
          <Failure error={telegram.error} />
        </section>
      )}
      <form
        className="stack tight"
        onChange={() => rename.reset()}
        onSubmit={(event) => {
          event.preventDefault();
          rename.mutate(String(new FormData(event.currentTarget).get("name")));
        }}
      >
        <Field label="Название группы">
          <input name="name" required maxLength={80} defaultValue={group.name} />
        </Field>
        <button type="submit" disabled={rename.isPending}>
          {rename.isSuccess ? "Сохранено" : "Переименовать"}
        </button>
        <Failure error={rename.error} />
      </form>
      {feedback.isSuccess ? (
        <p className="hint">Спасибо, прочитаем сегодня.</p>
      ) : (
        <form
          className="stack tight"
          onSubmit={(event) => {
            event.preventDefault();
            feedback.mutate(String(new FormData(event.currentTarget).get("message")));
          }}
        >
          <Field label="Что неудобно или чего не хватает?">
            <textarea name="message" required minLength={3} maxLength={2000} rows={2} />
          </Field>
          <button type="submit" disabled={feedback.isPending}>
            Отправить отзыв
          </button>
          <Failure error={feedback.error} />
        </form>
      )}
      {sure ? (
        <section className="stack tight" aria-label="Удалить группу">
          <p>
            Группа пропадёт у всех участников: лента, долги и ссылка-приглашение. Вернуть её из
            приложения нельзя.
          </p>
          <span className="actions">
            <button
              type="button"
              className="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Да, удалить для всех
            </button>
            <button type="button" onClick={() => setSure(false)}>
              Оставить
            </button>
          </span>
          <Failure error={remove.error} />
        </section>
      ) : (
        <button type="button" className="quiet warn" onClick={() => setSure(true)}>
          Удалить группу
        </button>
      )}
    </div>
  );
}

function Toast({ text, onGone }: { text: string | null; onGone: (text: null) => void }) {
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => onGone(null), 3500);
    return () => clearTimeout(timer);
  }, [text, onGone]);
  return text ? (
    <p className="toast" role="status">
      {text}
    </p>
  ) : null;
}

export function GroupPage({ id }: { id: string }) {
  const [panel, showPanel] = useState<Panel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A sheet covers the page, so an old notice should not wait behind it.
  const setPanel = (next: Panel | null) => {
    if (next) setNotice(null);
    showPanel(next);
  };
  const group = useQuery({
    queryKey: ["group", id],
    queryFn: () =>
      unwrap(client.GET("/v1/groups/{groupId}", { params: { path: { groupId: id } } })),
    refetchInterval: 15_000,
  });
  const assistant = useAssistant(id, (draft) =>
    setNotice(`Добавлено: ${draft.title}, ${money(draft.amount, draft.currency)}`),
  );
  const close = () => setPanel(null);
  const openForm = (draft: ExpenseDraft | null) => setPanel({ kind: "expense", draft });

  if (group.isPending) return <div className="app" />;
  if (!group.data) {
    return (
      <Shell>
        <h1>Группа не открылась</h1>
        <Failure error={group.error} />
        <Link href="/">Все группы</Link>
      </Shell>
    );
  }
  const data = group.data;
  const expense = panel?.kind === "expense" ? panel.draft : null;
  return (
    <div className="app">
      <Header
        group={data}
        onMenu={() => setPanel({ kind: "group" })}
        onSettle={() => setPanel({ kind: "settle" })}
      />
      <Feed
        group={data}
        assistant={assistant}
        onOpen={(entry) => setPanel({ kind: "entry", entry })}
        onEdit={openForm}
      />
      <Composer group={data} assistant={assistant} onForm={openForm} />
      <Toast text={notice} onGone={setNotice} />

      <Sheet
        open={panel?.kind === "expense"}
        title={expense?.entryId ? "Изменить расход" : "Новый расход"}
        onClose={close}
      >
        <ExpenseForm
          group={data}
          draft={expense}
          onDone={() => {
            if (expense?.fromLine) assistant.dismiss(expense.fromLine);
            setNotice(expense?.entryId ? "Сохранено" : "Добавлено");
            close();
          }}
        />
      </Sheet>
      <Sheet open={panel?.kind === "settle"} title="Как рассчитаться" onClose={close}>
        <Settle group={data} onDone={close} />
      </Sheet>
      <Sheet
        open={panel?.kind === "entry"}
        title={
          panel?.kind === "entry"
            ? panel.entry.kind === "settlement"
              ? "Перевод"
              : panel.entry.title
            : ""
        }
        onClose={close}
      >
        {panel?.kind === "entry" && (
          <EntryDetails group={data} entry={panel.entry} onEdit={openForm} onDone={close} />
        )}
      </Sheet>
      <Sheet open={panel?.kind === "group"} title="Группа" onClose={close}>
        <GroupOptions group={data} />
      </Sheet>
    </div>
  );
}
