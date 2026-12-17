/** Collects facts about an incident. Every call here only reads. */
type Get = (path: string) => Promise<unknown>;
type Series = { metric: Record<string, string>; value: [number, string] };
export type Alert = {
  fingerprint: string;
  labels: Record<string, string>;
  annotations: Record<string, string>;
  startsAt: string;
};

const METRIC = "http_server_request_duration_seconds";
const PROMETHEUS = "/api/datasources/proxy/uid/prometheus/api/v1/query?query=";
const LOKI = "/api/datasources/proxy/uid/loki/loki/api/v1/query_range?limit=20&since=10m&query=";

export function grafana(url: string, token: string): Get {
  return async (path) => {
    const response = await fetch(`${url}${path}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Grafana answered ${response.status}`);
    return response.json();
  };
}

/** Only the message and its cause. The rest of a log line is noise on a phone. */
function summary(line: string): string {
  try {
    const { msg, err } = JSON.parse(line) as { msg: string; err?: { message?: string } };
    return [msg, err?.message].filter(Boolean).join(": ").slice(0, 200);
  } catch {
    return line.slice(0, 200);
  }
}

export const firing = (get: Get) =>
  get("/api/alertmanager/grafana/api/v2/alerts?active=true&silenced=false") as Promise<Alert[]>;

export async function collect(
  get: Get,
  env: string,
  merges: () => Promise<string[]>,
): Promise<Record<string, string[]>> {
  const job = `job="${env}/bolisu-api"`;
  const ask = async (query: string, unit: (value: number) => string) => {
    const answer = (await get(PROMETHEUS + encodeURIComponent(query))) as {
      data: { result: Series[] };
    };
    return answer.data.result.map(
      ({ metric, value }) =>
        `${Object.values(metric).join(" ") || "all"}: ${unit(Number(value[1]))}`,
    );
  };
  const perMinute = (value: number) => `${Math.round(value)} per minute`;
  const ms = (value: number) => `${Math.round(value * 1000)} ms`;
  const questions: Record<string, () => Promise<string[]>> = {
    "5xx by endpoint": () =>
      ask(
        `topk(5, sum by (http_route, http_response_status_code)(rate(${METRIC}_count{${job},http_response_status_code=~"5.."}[5m])) * 60 > 0)`,
        perMinute,
      ),
    "slowest endpoints, p95": () =>
      ask(
        `topk(3, histogram_quantile(0.95, sum by (le, http_route)(rate(${METRIC}_bucket{${job}}[5m]))) > 0)`,
        ms,
      ),
    "API pods": () =>
      ask(
        `count(last_over_time(k8s_pod_memory_working_set_bytes{k8s_namespace_name="${env}",k8s_pod_name=~"bolisu-api.*"}[1m]))`,
        String,
      ),
    "requests waiting for a database connection": () =>
      ask(`sum(db_client_connection_pending_requests{${job}})`, String),
    "API log, warnings and errors": async () => {
      const query = `{k8s_namespace_name="${env}"} | json | __error__="" | k8s_pod_name=~"bolisu-api.*" | level >= 40`;
      const answer = (await get(LOKI + encodeURIComponent(query))) as {
        data: { result: { values: [string, string][] }[] };
      };
      const counts = new Map<string, number>();
      for (const [, line] of answer.data.result.flatMap((stream) => stream.values)) {
        const text = summary(line);
        counts.set(text, (counts.get(text) ?? 0) + 1);
      }
      return [...counts].slice(0, 8).map(([text, count]) => `${count} x ${text}`);
    },
    "last merged changes": merges,
  };
  // One broken source must not hide the others, and its silence is a fact too.
  const answers = await Promise.all(
    Object.entries(questions).map(async ([name, question]) => {
      const lines = await question().catch((error: Error) => [`not available: ${error.message}`]);
      return [name, lines.length ? lines : ["none"]] as const;
    }),
  );
  return Object.fromEntries(answers);
}

export const githubMerges = (repository: string) => async () => {
  const response = await fetch(`https://api.github.com/repos/${repository}/commits?per_page=3`, {
    signal: AbortSignal.timeout(8_000),
  });
  const commits = (await response.json()) as {
    sha: string;
    commit: { message: string; committer: { date: string } };
  }[];
  return commits.map(
    ({ sha, commit }) =>
      `${sha.slice(0, 7)} ${commit.committer.date} ${commit.message.split("\n")[0]}`,
  );
};
