import type { components } from "@bolisu/contract";

export type Currency = components["schemas"]["Currency"];

export const CURRENCIES: { code: Currency; label: string }[] = [
  { code: "KZT", label: "Тенге, ₸" },
  { code: "USD", label: "Доллар, $" },
  { code: "EUR", label: "Евро, €" },
  { code: "RUB", label: "Рубль, ₽" },
  { code: "TRY", label: "Турецкая лира" },
  { code: "KGS", label: "Кыргызский сом" },
  { code: "UZS", label: "Узбекский сум" },
  { code: "GEL", label: "Грузинский лари" },
  { code: "AED", label: "Дирхам ОАЭ" },
  { code: "THB", label: "Тайский бат" },
];

const MAX_WHOLE_DIGITS = 9;

/** Reads "12 000,50" as 1200050 without going through a float. */
export function parseAmount(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/\s/g, ""));
  if (!match?.[1] || match[1].length > MAX_WHOLE_DIGITS) return null;
  const amount = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return amount > 0 ? amount : null;
}

export function formatMoney(amount: number, currency: Currency): string {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    trailingZeroDisplay: "stripIfInteger",
  }).format(amount / 100);
}

export function plural(count: number, one: string, few: string, many: string): string {
  const rule = new Intl.PluralRules("ru").select(count);
  return `${count} ${rule === "one" ? one : rule === "few" ? few : many}`;
}
