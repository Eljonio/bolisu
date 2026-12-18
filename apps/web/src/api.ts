import type { components, paths } from "@bolisu/contract";
import { useQuery } from "@tanstack/react-query";
import createClient from "openapi-fetch";

export type Schemas = components["schemas"];

export const client = createClient<paths>({ baseUrl: "/" });

const MESSAGES: Record<string, string> = {
  signin_failed: "Не получилось войти через Google. Попробуйте ещё раз",
  signed_out: "Сначала войдите",
  code_invalid: "Код не подошёл. Он действует 10 минут и только один раз: получите новый",
  not_found: "Такой страницы или группы нет, либо у вас нет к ней доступа",
  already_reversed: "Эту запись уже отменили или изменили",
  not_editable: "Изменить можно только расход. Перевод отмените и запишите заново",
  no_effect: "Этот расход ничего не меняет: человек заплатил только за себя",
  items_total: "Сумма позиций не совпадает с итогом. Проверьте позиции",
  invalid_request: "Проверьте поля формы",
  bad_photo: "Не получилось открыть это фото. Попробуйте другое",
  receipt_unreadable: "Не видно итоговой суммы. Введите её вручную",
  scan_limit: "На сегодня фото чеков закончились. Введите расход вручную",
  provider_unavailable: "Распознавание сейчас не работает. Введите расход вручную",
};

export class RequestError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(MESSAGES[code] ?? "Не получилось. Проверьте интернет и попробуйте ещё раз");
    this.code = code;
  }
}

/** Only a lost connection or a server fault can go away on its own. */
export function isTemporary(error: Error): boolean {
  return !(error instanceof RequestError) || ["offline", "internal"].includes(error.code);
}

/** Turns an openapi-fetch result into data or a message a person can act on. */
export async function unwrap<T>(
  request: Promise<{ data?: T; error?: { code: string } | undefined }>,
): Promise<T> {
  const { data, error } = await request.catch(() => ({
    data: undefined,
    error: { code: "offline" },
  }));
  if (error) throw new RequestError(error.code ?? "unknown");
  return data as T;
}

export function recordVisit(): void {
  const stored = localStorage.getItem("bolisu_visitor");
  const visitorId = stored ?? crypto.randomUUID();
  localStorage.setItem("bolisu_visitor", visitorId);
  const query = new URLSearchParams(location.search);
  const source = query.get("utm_source")?.slice(0, 60);
  const campaign = query.get("utm_campaign")?.slice(0, 60);
  void client
    .POST("/v1/visits", {
      body: { visitorId, ...(source ? { source } : {}), ...(campaign ? { campaign } : {}) },
    })
    .catch(() => {});
}

export function useFeatures() {
  return useQuery({
    queryKey: ["features"],
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: () => unwrap(client.GET("/v1/features")),
  });
}
