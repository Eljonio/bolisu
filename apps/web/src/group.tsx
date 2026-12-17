import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { client, type Schemas, unwrap, useFeatures } from "./api.ts";
import { Assistant } from "./assistant.tsx";
import { CURRENCIES, type Currency, formatMoney, parseAmount } from "./money.ts";
import { type ExpenseDraft, nameOf } from "./people.ts";
import { ReceiptPhoto } from "./receipt.tsx";
import { Arrow, Failure, Field, Shell } from "./ui.tsx";

type Group = Schemas["GroupDetail"];
type Entry = Schemas["Entry"];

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
    <section className="panel stack">
      <h2>{group.members.length === 1 ? "Позовите остальных" : "Пригласить ещё"}</h2>
      <p>Отправьте ссылку в чат. Регистрация не нужна, достаточно имени.</p>
      <output className="link">{url}</output>
      <button type="button" onClick={share}>
        {copied ? "Ссылка скопирована" : "Отправить ссылку"}
      </button>
    </section>
  );
}

function Debts({ group }: { group: Group }) {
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
    onSuccess: () => {
      key.renew();
      return refresh();
    },
  });
  const open = group.currencies.filter((c) => c.transfers.length > 0);
  if (open.length === 0) {
    return (
      <section className="panel stack">
        <h2>Долгов нет</h2>
        <p>Добавьте первый общий расход, и здесь появится, кто кому должен.</p>
      </section>
    );
  }
  return (
    <section className="panel stack">
      <h2>Как рассчитаться</h2>
      {open.map((c) => {
        const mine = c.balances.find((b) => b.memberId === group.myMemberId)?.amount ?? 0;
        return (
          <div key={c.currency} className="stack">
            <p className={mine < 0 ? "total owes" : "total"}>
              {mine === 0
                ? "Вы в расчёте"
                : `${mine > 0 ? "Вам должны" : "Вы должны"} ${formatMoney(Math.abs(mine), c.currency)}`}
            </p>
            <ul className="transfers">
              {c.transfers.map((t) => (
                <li key={`${t.from}-${t.to}`}>
                  <span className="route">
                    {nameOf(group, t.from)} <Arrow /> {nameOf(group, t.to)}
                  </span>
                  <strong>{formatMoney(t.amount, c.currency)}</strong>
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
          </div>
        );
      })}
      <Failure error={settle.error} />
    </section>
  );
}

type ExpenseBody = Schemas["ExpenseInput"];

function AddExpense({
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
  const add = useMutation({
    mutationFn: (body: ExpenseBody) =>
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
  // The form is built again for each draft, so the draft only has to come into view.
  useEffect(() => {
    if (draft) form.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [draft]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const data = new FormData(element);
    const amount = parseAmount(String(data.get("amount")));
    const members = data.getAll("member").map(String);
    if (amount === null) return setProblem(new Error("Введите сумму числом, например 12 500"));
    if (members.length === 0) return setProblem(new Error("Отметьте, на кого делим"));
    setProblem(null);
    add.mutate(
      {
        title: String(data.get("title")),
        amount,
        currency: String(data.get("currency")) as Currency,
        payerId: String(data.get("payer")),
        shares: members.map((memberId) => ({ memberId, weight: 1 })),
      },
      {
        onSuccess: () => {
          key.renew();
          element.reset();
          onDone();
          return refresh();
        },
      },
    );
  };
  return (
    <form ref={form} className="panel stack" onSubmit={submit} onChange={key.renew}>
      <h2>{editing ? "Изменить расход" : "Добавить расход"}</h2>
      {editing && <p>Старая запись останется в истории зачёркнутой.</p>}
      <ReceiptPhoto
        groupId={group.id}
        onDraft={(draft) => {
          key.renew();
          fill("title", draft.title);
          fill("amount", (draft.amount / 100).toFixed(2).replace(".", ","));
          if (draft.currency) fill("currency", draft.currency);
        }}
      />
      <Field label="За что">
        <input
          name="title"
          required
          maxLength={80}
          placeholder="Продукты"
          defaultValue={draft?.title}
        />
      </Field>
      <div className="pair">
        <Field label="Сумма">
          <input
            name="amount"
            required
            inputMode="decimal"
            autoComplete="off"
            defaultValue={draft ? forForm(draft.amount) : undefined}
          />
        </Field>
        <Field label="Валюта">
          <select name="currency" defaultValue={draft?.currency ?? group.currency}>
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
      <Failure error={problem ?? add.error} />
      <button type="submit" className="primary" disabled={add.isPending}>
        {editing ? "Сохранить" : "Добавить"}
      </button>
      {draft && (
        <button type="button" onClick={onDone}>
          {editing ? "Не менять" : "Очистить"}
        </button>
      )}
    </form>
  );
}

function ConnectTelegram({ groupId }: { groupId: string }) {
  const features = useFeatures();
  const link = useMutation({
    mutationFn: () =>
      unwrap(client.POST("/v1/groups/{groupId}/telegram-link", { params: { path: { groupId } } })),
  });
  if (!features.data?.telegram) return null;
  return (
    <section className="panel stack">
      <h2>Расходы из Telegram</h2>
      <p>Напишите боту «продукты 12 000», и он добавит расход в эту группу.</p>
      {link.data ? (
        <a className="button" href={link.data.url} target="_blank" rel="noreferrer">
          Открыть бота
        </a>
      ) : (
        <button type="button" disabled={link.isPending} onClick={() => link.mutate()}>
          Подключить Telegram
        </button>
      )}
      <Failure error={link.error} />
    </section>
  );
}

function describe(group: Group, entry: Entry): string {
  const payer = nameOf(group, entry.payerId);
  if (entry.kind === "reversal")
    return `Отмена: ${entry.title === "settlement" ? "перевод" : entry.title}`;
  if (entry.kind === "settlement") {
    const receiver = entry.postings.find((p) => p.amount < 0)?.memberId ?? "";
    return `Перевод: ${payer} → ${nameOf(group, receiver)}`;
  }
  return entry.title;
}

function History({ group, onEdit }: { group: Group; onEdit: (draft: ExpenseDraft) => void }) {
  const refresh = useRefresh(group.id);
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
  const undo = useMutation({
    mutationFn: (entryId: string) =>
      unwrap(
        client.POST("/v1/groups/{groupId}/entries/{entryId}/reversal", {
          params: { path: { groupId: group.id, entryId } },
        }),
      ),
    onSettled: refresh,
  });
  const loaded = entries.data?.pages.flatMap((page) => page.entries) ?? [];
  // An edit is shown as the new version plus the crossed-out old one, without its reversal.
  const edited = new Set(loaded.flatMap((entry) => (entry.editOf ? [entry.editOf] : [])));
  const all = loaded.filter((e) => !(e.kind === "reversal" && edited.has(e.reversesId ?? "")));
  if (all.length === 0) return null;
  return (
    <section className="stack">
      <h2>История</h2>
      <ul className="history">
        {all.map((entry) => (
          <li key={entry.id} className={entry.reversed ? "undone" : undefined}>
            <div>
              <strong>{describe(group, entry)}</strong>
              <span>
                {edited.has(entry.id) && "Старая версия, "}
                {entry.editOf && "изменено, "}
                {entry.kind === "expense" &&
                  `Оплата: ${entry.payerId === group.myMemberId ? "вы" : nameOf(group, entry.payerId)}, `}
                {new Date(entry.createdAt).toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "long",
                })}
              </span>
            </div>
            <span className="sum">{formatMoney(entry.amount, entry.currency)}</span>
            {entry.kind !== "reversal" && !entry.reversed && (
              <span className="actions">
                {entry.kind === "expense" && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() =>
                      onEdit({
                        title: entry.title,
                        amount: entry.amount,
                        currency: entry.currency,
                        payerId: entry.payerId,
                        memberIds: sharersOf(entry),
                        entryId: entry.id,
                      })
                    }
                  >
                    Изменить
                  </button>
                )}
                <button
                  type="button"
                  className="quiet"
                  disabled={undo.isPending}
                  onClick={() => undo.mutate(entry.id)}
                >
                  Отменить
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <Failure error={undo.error} />
      {entries.hasNextPage && (
        <button type="button" onClick={() => entries.fetchNextPage()}>
          Показать ещё
        </button>
      )}
    </section>
  );
}

function GroupSettings({ group }: { group: Group }) {
  const cache = useQueryClient();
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
  return (
    <section className="panel stack">
      <h2>Группа</h2>
      <form
        className="stack"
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
      </form>
      {sure ? (
        <div className="stack" role="alertdialog" aria-label="Удалить группу">
          <p>
            Группа пропадёт у всех участников: история, долги и ссылка-приглашение. Вернуть её из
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
        </div>
      ) : (
        <button type="button" className="quiet warn" onClick={() => setSure(true)}>
          Удалить группу
        </button>
      )}
      <Failure error={rename.error ?? remove.error} />
    </section>
  );
}

function Feedback() {
  const send = useMutation({
    mutationFn: (message: string) => unwrap(client.POST("/v1/feedback", { body: { message } })),
  });
  if (send.isSuccess) return <p className="panel">Спасибо, прочитаем сегодня.</p>;
  return (
    <form
      className="panel stack"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate(String(new FormData(event.currentTarget).get("message")));
      }}
    >
      <Field label="Что неудобно или чего не хватает?">
        <textarea name="message" required minLength={3} maxLength={2000} rows={3} />
      </Field>
      <Failure error={send.error} />
      <button type="submit" disabled={send.isPending}>
        Отправить отзыв
      </button>
    </form>
  );
}

export function GroupPage({ id }: { id: string }) {
  const [draft, setDraft] = useState<ExpenseDraft | null>(null);
  // Each draft builds the form again with the draft as its starting values and a new key.
  const [round, setRound] = useState(0);
  const prepare = (next: ExpenseDraft | null) => {
    setDraft(next);
    setRound((n) => n + 1);
  };
  const group = useQuery({
    queryKey: ["group", id],
    queryFn: () =>
      unwrap(client.GET("/v1/groups/{groupId}", { params: { path: { groupId: id } } })),
    refetchInterval: 15_000,
  });
  if (group.isPending) return <Shell>{null}</Shell>;
  if (!group.data) {
    return (
      <Shell>
        <h1>Группа не открылась</h1>
        <Failure error={group.error} />
      </Shell>
    );
  }
  return (
    <Shell>
      <h1>{group.data.name}</h1>
      {group.data.members.length === 1 && <InviteLink group={group.data} />}
      <div className="columns">
        <div className="stack debts">
          <Debts group={group.data} />
        </div>
        <div className="stack add">
          <Assistant group={group.data} onEdit={prepare} />
          <AddExpense
            key={`${group.data.members.length}-${round}`}
            group={group.data}
            draft={draft}
            onDone={() => prepare(null)}
          />
        </div>
        <div className="stack log">
          <History group={group.data} onEdit={prepare} />
        </div>
        <div className="stack more">
          {group.data.members.length > 1 && <InviteLink group={group.data} />}
          <ConnectTelegram groupId={group.data.id} />
          <GroupSettings group={group.data} />
          <Feedback />
        </div>
      </div>
    </Shell>
  );
}
