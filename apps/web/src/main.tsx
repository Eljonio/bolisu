import "@fontsource-variable/onest";
import "./styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Route, Switch } from "wouter";
import { isTemporary } from "./api.ts";
import { GroupPage } from "./group.tsx";
import { Home, Invite } from "./home.tsx";
import { InterviewPage } from "./interview.tsx";
import { Shell } from "./ui.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("no root element");

const queries = new QueryClient({
  defaultOptions: { queries: { retry: (count, error) => count < 2 && isTemporary(error) } },
});

// Only the built site: a worker on the dev server would keep serving old modules.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/g/:id">{({ id }) => <GroupPage id={id} />}</Route>
        <Route path="/i/:token">{({ token }) => <Invite token={token} />}</Route>
        <Route path="/interview" component={InterviewPage} />
        <Route>
          <Shell>
            <h1>Такой страницы нет</h1>
            <a href="/">На главную</a>
          </Shell>
        </Route>
      </Switch>
    </QueryClientProvider>
  </StrictMode>,
);
