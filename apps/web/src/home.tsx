import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { client, RequestError, recordVisit, unwrap, useFeatures } from "./api.ts";
import { EnterCode, InstallApp, SigninCode } from "./install.tsx";
import { CURRENCIES, type Currency, formatMoney, plural } from "./money.ts";
import { Arrow, Failure, Field, Shell } from "./ui.tsx";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => (await client.GET("/v1/me")).data ?? null,
  });
}

function CreateGroup({ signedIn }: { signedIn: boolean }) {
  const [, navigate] = useLocation();
  const cache = useQueryClient();
  const create = useMutation({
    mutationFn: async (form: FormData) => {
      if (!signedIn) {
        await unwrap(client.POST("/v1/session", { body: { name: String(form.get("me")) } }));
      }
      return unwrap(
        client.POST("/v1/groups", {
          body: {
            name: String(form.get("group")),
            currency: String(form.get("currency")) as Currency,
          },
        }),
      );
    },
    onSuccess: async (group) => {
      await cache.invalidateQueries();
      navigate(`/g/${group.id}`);
    },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate(new FormData(event.currentTarget));
  };
  return (
    <form className="panel stack" onSubmit={submit}>
      <h2>Новая группа</h2>
      {!signedIn && (
        <Field label="Как вас зовут">
          <input name="me" required maxLength={80} autoComplete="given-name" />
        </Field>
      )}
      <Field label="Название группы">
        <input name="group" required maxLength={80} placeholder="Квартира на Абая" />
      </Field>
      <Field label="Основная валюта">
        <select name="currency" defaultValue="KZT">
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <Failure error={create.error} />
      <button type="submit" className="primary" disabled={create.isPending}>
        Создать группу
      </button>
    </form>
  );
}

function Example() {
  return (
    <figure className="panel example">
      <figcaption>Пример: трое за неделю купили продукты, интернет и воду</figcaption>
      <ul className="transfers">
        <li>
          <span className="route">
            Бек <Arrow /> Аида
          </span>
          <strong>{formatMoney(640000, "KZT")}</strong>
        </li>
        <li>
          <span className="route">
            Дана <Arrow /> Аида
          </span>
          <strong>{formatMoney(215000, "KZT")}</strong>
        </li>
      </ul>
      <p>Девять покупок, а переводов всего два.</p>
    </figure>
  );
}

/** A plain link: Google needs the whole page, not a background request. */
function Google({ signedIn }: { signedIn: boolean }) {
  const features = useFeatures();
  const failed = new URLSearchParams(location.search).has("signin");
  if (!features.data?.google) return null;
  return (
    <section className="stack">
      <Failure error={failed ? new RequestError("signin_failed") : null} />
      <p>
        {signedIn
          ? "Группы привязаны к этому браузеру. Войдите через Google, чтобы открыть их на другом телефоне."
          : "Уже пользовались Bolisu на другом телефоне?"}
      </p>
      <a href="/v1/auth/google">Войти через Google</a>
    </section>
  );
}

export function Home() {
  const me = useMe();
  const signedIn = Boolean(me.data);
  const groups = useQuery({
    queryKey: ["groups"],
    enabled: signedIn,
    queryFn: () => unwrap(client.GET("/v1/groups")),
  });
  useEffect(recordVisit, []);
  if (me.isPending) return <Shell>{null}</Shell>;
  // Opened from the home screen without a network: say so instead of showing the sign-up page.
  if (me.isError) {
    return (
      <Shell>
        <section className="stack">
          <h1>Нет связи</h1>
          <p>Bolisu покажет ваши группы, когда интернет вернётся.</p>
          <button type="button" className="primary" onClick={() => me.refetch()}>
            Повторить
          </button>
        </section>
      </Shell>
    );
  }
  return (
    <Shell>
      {!signedIn && (
        <section className="hero">
          <div>
            <h1>Живёте или едете вместе? Считайте расходы в одном месте</h1>
            <p className="lead">
              Каждый записывает, за что заплатил. Bolisu показывает, кто кому должен и как
              рассчитаться минимумом переводов.
            </p>
            <Example />
          </div>
          <CreateGroup signedIn={false} />
        </section>
      )}
      {groups.data && groups.data.groups.length > 0 && (
        <section className="stack">
          <h1>Ваши группы</h1>
          <ul className="groups">
            {groups.data.groups.map((group) => (
              <li key={group.id}>
                <Link href={`/g/${group.id}`}>
                  <strong>{group.name}</strong>
                  <span>{plural(group.memberCount, "участник", "участника", "участников")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {signedIn && <CreateGroup signedIn />}
      {signedIn && <InstallApp />}
      {signedIn && <SigninCode />}
      {!signedIn && <EnterCode />}
      {!me.data?.google && <Google signedIn={signedIn} />}
    </Shell>
  );
}

export function Invite({ token }: { token: string }) {
  const [, navigate] = useLocation();
  const cache = useQueryClient();
  const me = useMe();
  const invite = useQuery({
    queryKey: ["invite", token],
    queryFn: () => unwrap(client.GET("/v1/invites/{token}", { params: { path: { token } } })),
  });
  const join = useMutation({
    mutationFn: async (form: FormData) => {
      if (!me.data) {
        await unwrap(client.POST("/v1/session", { body: { name: String(form.get("me")) } }));
      }
      return unwrap(client.POST("/v1/invites/{token}", { params: { path: { token } } }));
    },
    onSuccess: async (group) => {
      await cache.invalidateQueries();
      navigate(`/g/${group.id}`, { replace: true });
    },
  });
  useEffect(recordVisit, []);
  if (invite.isPending || me.isPending) return <Shell>{null}</Shell>;
  if (!invite.data) {
    return (
      <Shell>
        <h1>Приглашение не найдено</h1>
        <p>Попросите того, кто вас позвал, прислать ссылку ещё раз.</p>
      </Shell>
    );
  }
  return (
    <Shell>
      <form
        className="panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          join.mutate(new FormData(event.currentTarget));
        }}
      >
        <h1>Вас зовут в группу «{invite.data.groupName}»</h1>
        <p>
          Там уже {plural(invite.data.memberCount, "участник", "участника", "участников")}. Вы
          увидите общие расходы и сможете добавлять свои.
        </p>
        {me.data ? (
          <p>Вы войдёте как {me.data.name}.</p>
        ) : (
          <Field label="Как вас зовут">
            <input name="me" required maxLength={80} autoComplete="given-name" />
          </Field>
        )}
        <Failure error={join.error} />
        <button type="submit" className="primary" disabled={join.isPending}>
          Войти в группу
        </button>
      </form>
    </Shell>
  );
}
