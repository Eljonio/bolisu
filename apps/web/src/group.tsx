import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { client, type Schemas, unwrap, useFeatures } from "./api.ts";
import { CURRENCIES, type Currency, formatMoney, parseAmount } from "./money.ts";
import { ReceiptPhoto } from "./receipt.tsx";
import { Arrow, Failure, Field, Shell } from "./ui.tsx";

type Group = Schemas["GroupDetail"];
type Entry = Schemas["Entry"];

const nameOf = (group: Group, memberId: string) =>
  memberId === group.myMemberId
    ? "Вы"
    : (group.members.find((m) => m.id === memberId)?.name ?? "Участник");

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

function AddExpense({ group }: { group: Group }) {
  const refresh = useRefresh(group.id);
  const key = useIdempotencyKey();
  const [problem, setProblem] = useState<Error | null>(null);
  const add = useMutation({
    mutationFn: (body: {
      title: string;
      amount: number;
      currency: Currency;
      payerId: string;
      shares: { memberId: string; weight: number }[];
    }) =>
      unwrap(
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
          return refresh();
        },
      },
    );
  };
  return (
    <form ref={form} className="panel stack" onSubmit={submit} onChange={key.renew}>
      <h2>Добавить расход</h2>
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
        <input name="title" required maxLength={80} placeholder="Продукты" />
      </Field>
      <div className="pair">
        <Field label="Сумма">
          <input name="amount" required inputMode="decimal" autoComplete="off" />
        </Field>
        <Field label="Валюта">
          <select name="currency" defaultValue={group.currency}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Кто заплатил">
        <select name="payer" defaultValue={group.myMemberId}>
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
            <input type="checkbox" name="member" value={m.id} defaultChecked />
            {nameOf(group, m.id)}
          </label>
        ))}
      </fieldset>
      <Failure error={problem ?? add.error} />
      <button type="submit" className="primary" disabled={add.isPending}>
        Добавить
      </button>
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

function History({ group }: { group: Group }) {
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
  const all = entries.data?.pages.flatMap((page) => page.entries) ?? [];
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
              <button
                type="button"
                className="quiet"
                disabled={undo.isPending}
                onClick={() => undo.mutate(entry.id)}
              >
                Отменить
              </button>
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
          <AddExpense key={group.data.members.length} group={group.data} />
        </div>
        <div className="stack log">
          <History group={group.data} />
        </div>
        <div className="stack more">
          {group.data.members.length > 1 && <InviteLink group={group.data} />}
          <ConnectTelegram groupId={group.data.id} />
          <Feedback />
        </div>
      </div>
    </Shell>
  );
}
