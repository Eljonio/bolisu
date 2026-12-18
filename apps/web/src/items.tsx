import { itemShares } from "@bolisu/ledger";
import type { Schemas } from "./api.ts";
import { IconClose, IconPlus } from "./icons.tsx";
import { type Currency, formatMoney, parseAmount } from "./money.ts";
import { nameOf } from "./people.ts";

type Group = Schemas["GroupDetail"];
export type Line = { key: string; title: string; amount: string; memberIds: string[] };

export const newLine = (memberIds: string[]): Line => ({
  key: crypto.randomUUID(),
  title: "",
  amount: "",
  memberIds,
});

/** The lines as numbers. A line whose sum is not a number keeps amount null. */
export const readLines = (lines: Line[]) =>
  lines.map((line) => ({
    title: line.title.trim(),
    amount: parseAmount(line.amount),
    memberIds: line.memberIds,
  }));

/**
 * One bill, line by line: who had what. The preview comes from the ledger, the same code the
 * server uses, so what the form shows is what gets saved.
 */
export function ItemLines({
  group,
  lines,
  currency,
  onChange,
}: {
  group: Group;
  lines: Line[];
  currency: Currency;
  onChange: (lines: Line[]) => void;
}) {
  const everyone = group.members.map((m) => m.id);
  const change = (key: string, patch: Partial<Line>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const counted = readLines(lines).flatMap((line) =>
    line.amount !== null && line.memberIds.length > 0
      ? [{ amount: line.amount, memberIds: line.memberIds }]
      : [],
  );
  const total = counted.reduce((sum, line) => sum + line.amount, 0);
  const order = (id: string) => everyone.indexOf(id);
  const shares = counted.length
    ? itemShares(counted).sort((a, b) => order(a.memberId) - order(b.memberId))
    : [];
  return (
    <div className="stack tight">
      <ol className="lines">
        {lines.map((line, i) => (
          <li key={line.key} className="line">
            <div className="line-top">
              <input
                aria-label={`Позиция ${i + 1}: что`}
                placeholder={i === 0 ? "Салат" : "Сок"}
                maxLength={80}
                value={line.title}
                onChange={(event) => change(line.key, { title: event.target.value })}
              />
              <input
                aria-label={`Позиция ${i + 1}: сумма`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="2 500"
                value={line.amount}
                onChange={(event) => change(line.key, { amount: event.target.value })}
              />
              {lines.length > 1 && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Убрать позицию ${i + 1}`}
                  onClick={() => onChange(lines.filter((other) => other.key !== line.key))}
                >
                  <IconClose />
                </button>
              )}
            </div>
            <fieldset className="chips" aria-label={`Позиция ${i + 1}: кто`}>
              {group.members.map((m) => (
                <label key={m.id} className="chip">
                  <input
                    type="checkbox"
                    checked={line.memberIds.includes(m.id)}
                    onChange={(event) =>
                      change(line.key, {
                        memberIds: event.target.checked
                          ? everyone.filter((id) => id === m.id || line.memberIds.includes(id))
                          : line.memberIds.filter((id) => id !== m.id),
                      })
                    }
                  />
                  {nameOf(group, m.id)}
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="add-line"
        onClick={() => onChange([...lines, newLine(everyone)])}
      >
        <IconPlus />
        Добавить позицию
      </button>
      {shares.length > 0 && (
        <section className="split-preview" aria-label="Кто сколько платит">
          <h3>Итого {formatMoney(total, currency)}</h3>
          <ul>
            {shares.map((share) => (
              <li key={share.memberId}>
                <span>{nameOf(group, share.memberId)}</span>
                <strong>{formatMoney(share.weight, currency)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
