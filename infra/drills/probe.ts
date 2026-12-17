/**
 * Asks the same question four times a second and reports when the answers stopped and came back.
 * Usage: COOKIE='bolisu_session=...' node infra/drills/probe.ts <url> <seconds>
 */
const [url = "", seconds = "60"] = process.argv.slice(2);
const EVERY_MS = 250;
const until = Date.now() + Number(seconds) * 1000;
const results: { at: number; ok: boolean; status: string; ms: number }[] = [];
const pending: Promise<void>[] = [];

async function ask() {
  const at = Date.now();
  const status = await fetch(url, {
    headers: { cookie: process.env.COOKIE ?? "" },
    signal: AbortSignal.timeout(6_000),
  }).then(
    async (response) => {
      await response.arrayBuffer();
      return String(response.status);
    },
    (error: Error) => error.name,
  );
  results.push({ at, ok: status === "200", status, ms: Date.now() - at });
}
while (Date.now() < until) {
  pending.push(ask());
  await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
}
await Promise.all(pending);

const failed = results.filter(({ ok }) => !ok).sort((a, b) => a.at - b.at);
const clock = (at: number) => new Date(at).toISOString().slice(11, 23);
const counts = Object.groupBy(failed, ({ status }) => status);
const slowest = Math.max(...results.map(({ ms }) => ms));
console.log(`${results.length} requests, ${failed.length} failed, slowest answer ${slowest} ms`);
const [first, last] = [failed[0], failed.at(-1)];
if (first && last) {
  console.log(
    `from ${clock(first.at)} to ${clock(last.at)}, ${((last.at - first.at) / 1000).toFixed(1)} s`,
  );
  console.log(
    Object.entries(counts)
      .map(([status, all]) => `${status}: ${all?.length}`)
      .join(", "),
  );
}
