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
  /** Set when the expense was split by the lines of the bill. */
  items?: Schemas["ExpenseItem"][];
  /** Set when the form edits this expense instead of adding a new one. */
  entryId?: string;
  /** Set when the draft came from the assistant, so its message leaves the feed once saved. */
  fromLine?: string;
};

export const nameOf = (group: Group, memberId: string) =>
  memberId === group.myMemberId
    ? "Вы"
    : (group.members.find((m) => m.id === memberId)?.name ?? "Участник");
