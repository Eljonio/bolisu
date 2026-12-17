import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { client, type Schemas, unwrap, useFeatures } from "./api.ts";
import { type Currency, formatMoney } from "./money.ts";
import { type ExpenseDraft, nameOf } from "./people.ts";
import { type ReceiptDraft, readReceipt } from "./receipt.tsx";

type Group = Schemas["GroupDetail"];
type Reply = { kind: string; text: string; draft?: ExpenseDraft };

export type Line =
  | { id: string; from: "me"; text: string; receipt: ReceiptDraft | null }
  | { id: string; from: "wait"; replyTo: string; text: string }
  | {
      id: string;
      from: "bot";
      replyTo: string;
      text: string;
      draft?: ExpenseDraft;
      failed?: boolean;
      saving?: boolean;
      error?: string;
    };
export type BotLine = Extract<Line, { from: "bot" }>;

/**
 * The chat lives in the feed: a message or a receipt photo goes in, a draft or one question comes
 * back. Nothing is saved until the person presses "Добавить". The chat stays in this tab only.
 */
export function useAssistant(groupId: string, onSaved: (draft: ExpenseDraft) => void) {
  const features = useFeatures();
  const cache = useQueryClient();
  const [lines, setLines] = useState<Line[]>([]);
  const replace = (id: string, line: Line) =>
    setLines((all) => all.map((l) => (l.id === id ? line : l)));
  const dismiss = (botId: string) =>
    setLines((all) => {
      const bot = all.find((l) => l.id === botId);
      const pair = bot && "replyTo" in bot ? [botId, bot.replyTo] : [botId];
      return all.filter((l) => !pair.includes(l.id));
    });

  const askServer = (message: string, receipt: ReceiptDraft | null) =>
    unwrap<Reply>(
      client.POST("/v1/groups/{groupId}/assistant", {
        params: { path: { groupId } },
        body: { message, ...(receipt ? { receipt } : {}) },
      }),
    );

  /** Shows the person's message and a "reading" bubble at once, then puts the answer in its place. */
  async function converse(
    mine: Extract<Line, { from: "me" }>,
    waiting: string,
    work: (update: (line: Line) => void) => Promise<Reply>,
  ) {
    const wait: Line = { id: crypto.randomUUID(), from: "wait", replyTo: mine.id, text: waiting };
    setLines((all) => [...all, mine, wait]);
    try {
      const reply = await work((line) => replace(mine.id, line));
      replace(wait.id, {
        id: wait.id,
        from: "bot",
        replyTo: mine.id,
        text: reply.text,
        ...(reply.draft ? { draft: { ...reply.draft, fromLine: wait.id } } : {}),
      });
    } catch (error) {
      replace(wait.id, {
        id: wait.id,
        from: "bot",
        replyTo: mine.id,
        text: (error as Error).message,
        failed: true,
      });
    }
  }

  const ask = (message: string) =>
    converse(
      { id: crypto.randomUUID(), from: "me", text: message, receipt: null },
      "Читаю сообщение",
      () => askServer(message, null),
    );

  const photo = (file: File, message: string) => {
    const mine: Extract<Line, { from: "me" }> = {
      id: crypto.randomUUID(),
      from: "me",
      text: message,
      receipt: null,
    };
    return converse(mine, "Читаю чек", async (update) => {
      const receipt = await readReceipt(groupId, file);
      update({ ...mine, receipt });
      return askServer(message, receipt);
    });
  };

  async function save(line: BotLine) {
    const draft = line.draft;
    if (!draft) return;
    replace(line.id, { ...line, saving: true, error: "" });
    try {
      // The line id is the idempotency key, so a second tap does not add the expense twice.
      await unwrap(
        client.POST("/v1/groups/{groupId}/expenses", {
          params: { path: { groupId }, header: { "idempotency-key": line.id } },
          body: {
            title: draft.title,
            amount: draft.amount,
            currency: draft.currency,
            payerId: draft.payerId,
            shares: draft.memberIds.map((memberId) => ({ memberId, weight: 1 })),
          },
        }),
      );
      dismiss(line.id);
      onSaved(draft);
      await cache.invalidateQueries({ queryKey: ["group", groupId] });
    } catch (error) {
      replace(line.id, { ...line, saving: false, error: (error as Error).message });
    }
  }

  return { on: Boolean(features.data?.receipts), lines, ask, photo, save, dismiss };
}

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
      <dd>
        {draft.memberIds.length === group.members.length
          ? "на всех"
          : draft.memberIds.map((id) => nameOf(group, id)).join(", ")}
      </dd>
    </dl>
  );
}

export function AssistantLine({
  line,
  group,
  onSave,
  onEdit,
}: {
  line: Line;
  group: Group;
  onSave: (line: BotLine) => void;
  onEdit: (draft: ExpenseDraft) => void;
}) {
  if (line.from === "me") {
    return (
      <li className="bubble me">
        {line.text && <p>{line.text}</p>}
        {line.receipt && (
          <small>
            Чек: {line.receipt.title},{" "}
            {formatMoney(
              line.receipt.amount,
              (line.receipt.currency ?? group.currency) as Currency,
            )}
          </small>
        )}
        {!line.text && !line.receipt && <small>Фото чека</small>}
      </li>
    );
  }
  if (line.from === "wait") {
    return (
      <li className="bubble bot wait">
        <span className="dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {line.text}
      </li>
    );
  }
  const draft = line.draft;
  return (
    <li className={line.failed ? "bubble bot failed" : "bubble bot"}>
      {draft ? (
        <>
          <DraftCard group={group} draft={draft} />
          <p className="hint">{line.text}</p>
          {line.error && (
            <p className="failure" role="alert">
              {line.error}
            </p>
          )}
          <span className="actions">
            <button
              type="button"
              className="primary"
              disabled={line.saving}
              onClick={() => onSave(line)}
            >
              Добавить
            </button>
            <button type="button" onClick={() => onEdit(draft)}>
              Изменить
            </button>
          </span>
        </>
      ) : (
        <p>{line.text}</p>
      )}
    </li>
  );
}
