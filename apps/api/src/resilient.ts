import { ApiError } from "./errors.ts";

export type Policy = {
  name: string;
  /** Limit for one attempt. */
  timeoutMs: number;
  attempts: number;
  backoffMs: number;
  /** Consecutive failed calls that open the circuit, and how long it stays open. */
  breakAfter: number;
  breakMs: number;
};

type Tools = {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  random: () => number;
};

const MAX_WAIT_MS = 5_000;
const real: Tools = {
  fetch: (...args) => fetch(...args),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: Date.now,
  random: Math.random,
};

const worthRetrying = (status: number) => status === 429 || status >= 500;

/**
 * Calls one third-party API: per-attempt timeout, exponential backoff with full jitter,
 * and a circuit breaker, so a broken provider costs the user one fast refusal, not a hang.
 */
export function resilientClient(policy: Policy, tools: Partial<Tools> = {}) {
  const { fetch: send, sleep, now, random } = { ...real, ...tools };
  let failures = 0;
  let openUntil = 0;
  const unavailable = () =>
    new ApiError(503, "provider_unavailable", `${policy.name} is not available right now`);

  return async function call(url: string, init: RequestInit): Promise<Response> {
    if (now() < openUntil) throw unavailable();
    for (let attempt = 1; ; attempt++) {
      const response = await send(url, {
        ...init,
        signal: AbortSignal.timeout(policy.timeoutMs),
      }).catch(() => null);
      if (response && !worthRetrying(response.status)) {
        failures = 0;
        return response;
      }
      await response?.body?.cancel();
      if (attempt >= policy.attempts) break;
      const asked = Number(response?.headers.get("retry-after")) * 1000;
      const backoff = random() * policy.backoffMs * 2 ** (attempt - 1);
      await sleep(Math.min(Math.max(backoff, asked || 0), MAX_WAIT_MS));
    }
    failures += 1;
    if (failures >= policy.breakAfter) {
      openUntil = now() + policy.breakMs;
      failures = 0;
    }
    throw unavailable();
  };
}
