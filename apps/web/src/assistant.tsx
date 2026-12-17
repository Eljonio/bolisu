import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { client, type Schemas, unwrap, useFeatures } from "./api.ts";
import { type Currency, formatMoney } from "./money.ts";
import { type ExpenseDraft, nameOf } from "./people.ts";
import { type ReceiptDraft, readReceipt } from "./receipt.tsx";
import { Failure } from "./ui.tsx";

type Group = Schemas["GroupDetail"];
type Line =
  | { id: string; from: "me"; text: string; receipt: ReceiptDraft | null }
  | { id: string; from: "bot"; text: string; draft?: ExpenseDraft; added?: boolean };

const HELLO =
  "Напишите, на что потратили, например «такси 2000» или «продукты 12 500, я и Даня». Можно приложить фото чека.";

function DraftCard({ group, draft }: { group: Group; draft: ExpenseDraft }) {
  return (
    <dl className="draft">
      <dt>За что</dt>
      <dd>{draft.title}</dd>
      <dt>Сумма</dt>
      <dd>{formatMoney(draft.amount, draft.currency)}</dd>
      <dt>Платит</dt>
      <dd>{nameOf(group, draft.payerId)}</dd>
      <dt>Делим</dt>
      <dd>{draft.memberIds.map((id) => nameOf(group, id)).join(", ")}</dd>
    </dl>
  );
}

/** A chat that only drafts. An expense is saved when the person presses "Добавить". */
export function Assistant({
  group,
  onEdit,
}: {
  group: Group;
  onEdit: (draft: ExpenseDraft) => void;
}) {
  const features = useFeatures();
  const cache = useQueryClient();
  const [lines, setLines] = useState<Line[]>([]);
  const [receipt, setReceipt] = useState<ReceiptDraft | null>(null);
  const say = (line: Line) => setLines((all) => [...all, line]);
  const money = (draft: ReceiptDraft) =>
    formatMoney(draft.amount, (draft.currency ?? group.currency) as Currency);

  const read = useMutation({
    mutationFn: (file: File) => readReceipt(group.id, file),
    onSuccess: setReceipt,
  });
  const ask = useMutation({
    mutationFn: (body: { message: string; receipt?: ReceiptDraft }) =>
      unwrap(
        client.POST("/v1/groups/{groupId}/assistant", {
          params: { path: { groupId: group.id } },
          body,
        }),
      ),
    onSuccess: (reply) =>
      say({
        id: crypto.randomUUID(),
        from: "bot",
        text: reply.text,
        ...(reply.draft ? { draft: reply.draft } : {}),
      }),
  });
  const add = useMutation({
    // The line id is the idempotency key, so a second press does not add the expense twice.
    mutationFn: ({ line, draft }: { line: string; draft: ExpenseDraft }) =>
      unwrap(
        client.POST("/v1/groups/{groupId}/expenses", {
          params: { path: { groupId: group.id }, header: { "idempotency-key": line } },
          body: {
            title: draft.title,
            amount: draft.amount,
            currency: draft.currency,
            payerId: draft.payerId,
            shares: draft.memberIds.map((memberId) => ({ memberId, weight: 1 })),
          },
        }),
      ),
    onSuccess: (_entry, { line }) => {
      setLines((all) => all.map((l) => (l.id === line ? { ...l, added: true } : l)));
      return cache.invalidateQueries({ queryKey: ["group", group.id] });
    },
  });

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get("message") ?? "").trim();
    if (!message && !receipt) return;
    say({ id: crypto.randomUUID(), from: "me", text: message, receipt });
    ask.mutate({ message, ...(receipt ? { receipt } : {}) });
    setReceipt(null);
    form.reset();
  };

  if (!features.data) return null;
  if (!features.data.receipts) {
    return (
      <section className="panel stack">
        <h2>Помощник</h2>
        <p>Помощник сейчас выключен. Добавьте расход в форме ниже.</p>
      </section>
    );
  }
  return (
    <section className="panel stack chat" aria-label="Помощник">
      <h2>Помощник</h2>
      <ol className="lines" aria-live="polite">
        <li className="bot">
          <p>{HELLO}</p>
        </li>
        {lines.map((line) =>
          line.from === "me" ? (
            <li key={line.id} className="me">
              {line.text && <p>{line.text}</p>}
              {line.receipt && (
                <small>
                  Чек: {line.receipt.title}, {money(line.receipt)}
                </small>
              )}
            </li>
          ) : (
            <li key={line.id} className="bot">
              <p>{line.text}</p>
              {line.draft && <DraftCard group={group} draft={line.draft} />}
              {line.draft &&
                (line.added ? (
                  <p role="status">Добавлено</p>
                ) : (
                  <span className="actions">
                    <button
                      type="button"
                      className="primary"
                      disabled={add.isPending}
                      onClick={() => line.draft && add.mutate({ line: line.id, draft: line.draft })}
                    >
                      Добавить
                    </button>
                    <button type="button" onClick={() => line.draft && onEdit(line.draft)}>
                      Изменить
                    </button>
                  </span>
                ))}
            </li>
          ),
        )}
        {ask.isPending && (
          <li className="bot">
            <p>Читаю сообщение</p>
          </li>
        )}
      </ol>
      <Failure error={ask.error ?? read.error ?? add.error} />
      {receipt && (
        <p className="attached">
          Чек: {receipt.title}, {money(receipt)}
          <button type="button" className="quiet" onClick={() => setReceipt(null)}>
            Убрать
          </button>
        </p>
      )}
      <form className="say" onSubmit={send}>
        <label className="upload attach">
          <input
            type="file"
            accept="image/*"
            disabled={read.isPending}
            aria-label="Приложить фото чека"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) read.mutate(file);
            }}
          />
          {read.isPending ? "Читаю" : "Фото"}
        </label>
        <input
          name="message"
          maxLength={500}
          autoComplete="off"
          placeholder="такси 2000"
          aria-label="Сообщение помощнику"
        />
        <button type="submit" className="primary" disabled={ask.isPending || read.isPending}>
          Отправить
        </button>
      </form>
      <small className="hint">Сообщения и фото уходят в Google Gemini. Мы их не храним.</small>
    </section>
  );
}
