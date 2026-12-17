import type { Schemas } from "./api.ts";
import type { Currency } from "./money.ts";

type Group = Schemas["GroupDetail"];

/** What fills the expense form: from the assistant, or from an expense being edited. */
export type ExpenseDraft = {
  title: string;
  amount: number;
  currency: Currency;
  payerId: string;
  memberIds: string[];
  /** Set when the form edits this expense instead of adding a new one. */
  entryId?: string;
};

export const nameOf = (group: Group, memberId: string) =>
  memberId === group.myMemberId
    ? "Вы"
    : (group.members.find((m) => m.id === memberId)?.name ?? "Участник");
