import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { client, unwrap } from "./api.ts";
import { Failure, Field } from "./ui.tsx";

type InstallOffer = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

// The browser makes its offer once per page, often before React has drawn anything, so this module
// listens from the moment it loads and keeps the offer for whoever asks later.
let offer: InstallOffer | null = null;
const waiting = new Set<() => void>();
const tell = () => {
  for (const notify of waiting) notify();
};
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  offer = event as InstallOffer;
  tell();
});
window.addEventListener("appinstalled", () => {
  offer = null;
  tell();
});

function useOffer(): InstallOffer | null {
  const [, redraw] = useState(0);
  useEffect(() => {
    const notify = () => redraw((n) => n + 1);
    waiting.add(notify);
    return () => {
      waiting.delete(notify);
    };
  }, []);
  return offer;
}

const installed = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;
// iPadOS says "Macintosh", so a Mac with a touch screen counts as an iPad.
const apple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const touch = () => navigator.maxTouchPoints > 0;

type Heading = "h2" | "h3";

/** Nothing inside the app itself; elsewhere the button the browser allows, or the steps to take. */
export function InstallApp({ heading: H = "h2" }: { heading?: Heading }) {
  const current = useOffer();
  if (installed()) return null;
  if (current) {
    return (
      <section className="stack tight install">
        <H>Bolisu на главном экране</H>
        <p className="hint">Открывается как приложение, без адресной строки.</p>
        <button
          type="button"
          className="primary"
          onClick={async () => {
            await current.prompt();
            await current.userChoice;
            offer = null;
            tell();
          }}
        >
          Установить приложение
        </button>
      </section>
    );
  }
  if (apple()) {
    return (
      <section className="stack tight install">
        <H>Bolisu на главном экране</H>
        <p className="hint">
          В Safari нажмите «Поделиться», затем «На экран „Домой“». Если приложение откроется без
          ваших групп, введите в нём код входа: его выдаёт главная страница Bolisu, раздел «Вход на
          другом устройстве».
        </p>
      </section>
    );
  }
  if (!touch()) return null;
  return (
    <section className="stack tight install">
      <H>Bolisu на главном экране</H>
      <p className="hint">
        В меню браузера выберите «Установить приложение» или «Добавить на главный экран».
      </p>
    </section>
  );
}

/** A code for ten minutes and one use: it carries this account to the app or another device. */
export function SigninCode() {
  const issue = useMutation({
    mutationFn: () => unwrap(client.POST("/v1/session/codes")),
  });
  const until = issue.data
    ? new Date(issue.data.expiresAt).toLocaleTimeString("ru-RU", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  return (
    <section className="stack tight">
      <h2>Вход на другом устройстве</h2>
      <p className="hint">
        Код переносит ваш вход в приложение на главном экране, на другой телефон или компьютер.
      </p>
      {issue.data && (
        <>
          <output className="code" aria-label="Код входа">
            {issue.data.code}
          </output>
          <p className="hint">Действует до {until} и только один раз.</p>
        </>
      )}
      <Failure error={issue.error} />
      <button type="button" disabled={issue.isPending} onClick={() => issue.mutate()}>
        {issue.data ? "Новый код" : "Получить код"}
      </button>
    </section>
  );
}

/** The other half: typed where the person is not signed in yet. */
export function EnterCode() {
  const cache = useQueryClient();
  const claim = useMutation({
    mutationFn: (code: string) =>
      unwrap(client.POST("/v1/session/claim", { body: { code: code.trim() } })),
    onSuccess: () => cache.invalidateQueries(),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    claim.mutate(String(new FormData(event.currentTarget).get("code")));
  };
  return (
    <form className="panel stack" onSubmit={submit}>
      <h2>Уже пользуетесь Bolisu?</h2>
      <p className="hint">
        Там, где вы уже вошли, откройте главную страницу и нажмите «Получить код».
      </p>
      <Field label="Код входа">
        <input
          name="code"
          required
          maxLength={20}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABCD-EFGH"
        />
      </Field>
      <Failure error={claim.error} />
      <button type="submit" disabled={claim.isPending}>
        Войти по коду
      </button>
    </form>
  );
}
