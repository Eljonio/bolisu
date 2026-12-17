/** Reports gaps between the contract, the API and the web app. Usage: node .claude/skills/contract-drift/check.ts */
import { readdirSync, readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const all = (dir: string) =>
  readdirSync(dir)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => read(`${dir}/${name}`))
    .join("\n");
const found = (text: string, pattern: RegExp) =>
  new Set([...text.matchAll(pattern)].map((match) => match[1] as string));

/** A person cannot cause these from the page, so the general message is enough. */
const INTERNAL = new Set([
  "bad_origin",
  "bad_signature",
  "feature_off",
  "invalid_entry",
  "key_reused",
  "unknown_member",
]);

const spec = read("docs/specs/openapi.yaml");
const api = all("apps/api/src");
const web = all("apps/web/src");
const operations = found(spec, /operationId: (\w+)/g);
const handlers = found(read("apps/api/src/app.ts"), /^ {4}async (\w+)\(/gm);
handlers.delete("session");

const paths = new Map<string, string>();
let path = "";
for (const line of spec.split("\n")) {
  path = /^ {2}(\/v1\S*):/.exec(line)?.[1] ?? path;
  const id = /operationId: (\w+)/.exec(line)?.[1];
  if (id) paths.set(id, path);
}
// Google sends the browser there, the page never calls it.
paths.delete("finishGoogle");
const problems = [
  ...[...operations].filter((id) => !handlers.has(id)).map((id) => `no handler: ${id}`),
  ...[...handlers].filter((id) => !operations.has(id)).map((id) => `not in the contract: ${id}`),
  ...[...paths]
    .filter(([, at]) => !web.includes(`"${at}"`))
    .map(([id]) => `unused by the web app: ${id}`),
  ...[...found(api, /ApiError\(\s*\d+,\s*"(\w+)"/g)]
    .filter((code) => !INTERNAL.has(code))
    .filter((code) => !new RegExp(`^ {2}${code}:`, "m").test(web))
    .map((code) => `no message for the error code: ${code}`),
];
console.log(problems.length ? problems.join("\n") : "ok");
process.exitCode = problems.length ? 1 : 0;
