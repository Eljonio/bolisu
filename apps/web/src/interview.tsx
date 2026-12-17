import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { client, unwrap } from "./api.ts";
import { Failure, Field, Shell } from "./ui.tsx";

const QUESTIONS = [
  ["situation", "С кем вы живёте или куда последний раз ездили компанией? Сколько вас было?", true],
  ["lastPurchase", "Вспомните последнюю общую покупку. Кто платил и что было дальше?", true],
  ["settled", "Как остальные вернули деньги? Через сколько дней?", true],
  ["tracking", "Где вы записываете, кто сколько потратил? Опишите последнюю запись", true],
  ["conflict", "Когда в последний раз кто-то забыл вернуть или вы не сошлись в сумме?", false],
  ["loss", "Чем это закончилось? Сколько денег или времени потеряли?", false],
  ["tried", "Что уже пробовали, чтобы считать проще? Почему бросили или остались?", false],
  ["paidApps", "Платили ли вы за приложение для денег или поездок? За какое и сколько?", false],
  ["missed", "Что мы не спросили, а стоило?", false],
] as const;

type Answers = Record<(typeof QUESTIONS)[number][0], string>;

export function InterviewPage() {
  const [started] = useState(() => ({ id: crypto.randomUUID(), at: Date.now() }));
  const query = new URLSearchParams(location.search);
  const sharedBy = query.get("by")?.slice(0, 60);
  const send = useMutation({
    mutationFn: (form: FormData) => {
      const answers = Object.fromEntries(
        QUESTIONS.map(([key]) => [key, String(form.get(key)).trim()]),
      ) as Answers;
      return unwrap(
        client.POST("/v1/interviews", {
          body: {
            ...answers,
            id: started.id,
            mode: query.get("mode") === "call" ? "call" : "self",
            ...(sharedBy ? { sharedBy } : {}),
            qualifies: form.get("qualifies") === "yes",
            seconds: Math.min(86_400, Math.round((Date.now() - started.at) / 1000)),
            commitment: String(form.get("commitment")) as "intro" | "trial" | "none",
          },
        }),
      );
    },
  });
  if (send.isSuccess) {
    return (
      <Shell>
        <h1>Спасибо, ответы записаны</h1>
        <p>
          Мы делаем сервис для общих расходов. Его уже можно <a href="/">попробовать</a>.
        </p>
      </Shell>
    );
  }
  return (
    <Shell>
      <div>
        <h1>Как вы делите общие расходы?</h1>
        <p className="lead">
          Девять вопросов, 3–4 минуты. Пишите как было на самом деле, с суммами и сроками. Если
          такого не случалось, так и напишите.
        </p>
      </div>
      <form
        className="panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate(new FormData(event.currentTarget));
        }}
      >
        <Field label="За последние три месяца вы делили расходы с соседями или ездили компанией от трёх человек?">
          <select name="qualifies" required defaultValue="">
            <option value="" disabled>
              Выберите
            </option>
            <option value="yes">Да</option>
            <option value="no">Нет</option>
          </select>
        </Field>
        {QUESTIONS.map(([key, label, required]) => (
          <Field key={key} label={label}>
            <textarea name={key} required={required} maxLength={1500} rows={3} />
          </Field>
        ))}
        <Field label="Готовы помочь нам дальше?">
          <select name="commitment" required defaultValue="">
            <option value="" disabled>
              Выберите
            </option>
            <option value="trial">Попробую вести расходы неделю вместе со своими</option>
            <option value="intro">Познакомлю с теми, с кем делю расходы</option>
            <option value="none">Нет</option>
          </select>
        </Field>
        <p>
          Это учебное исследование. Ответы без имени войдут в открытый отчёт, поэтому не пишите
          имена, телефоны и адреса.
        </p>
        <Failure error={send.error} />
        <button type="submit" className="primary" disabled={send.isPending}>
          Отправить ответы
        </button>
      </form>
    </Shell>
  );
}
