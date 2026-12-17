/**
 * Starts or resumes a run, or prints what past runs cost.
 *   node agents/orchestrator/run.ts "what to build"
 *   node agents/orchestrator/run.ts --resume <run id>
 *   node agents/orchestrator/run.ts --costs
 */
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { advance, loadRun, newRun, type Run } from "./graph.ts";
import { BUDGET, buildNodes } from "./nodes.ts";
import { claude, shell } from "./tools.ts";

const repo = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const runs = `${repo}/.runs`;

export const start = (
  request: string,
  source: Run["source"],
  onStep?: (run: Run, summary: string) => Promise<void>,
) => resume(newRun(randomUUID().slice(0, 8), request, source), onStep);

export const resume = (run: Run, onStep?: (run: Run, summary: string) => Promise<void>) =>
  advance(
    run,
    buildNodes({ repo, worktrees: `${runs}/worktrees`, agent: claude, shell }),
    BUDGET,
    runs,
    onStep,
  );

async function costs(): Promise<string> {
  const ids = existsSync(runs)
    ? readdirSync(runs).filter((id) => existsSync(`${runs}/${id}/state.json`))
    : [];
  const all = await Promise.all(ids.map((id) => loadRun(runs, id)));
  const shipped = all.filter((run) => run.status === "done");
  const spent = all.reduce((sum, run) => sum + run.usd, 0);
  const rows = all.map(
    (run) =>
      `| ${run.id} | ${run.status} | ${run.issue ? `#${run.issue}` : ""} | ${run.visits.dev ?? 0} | ${run.tokens} | $${run.usd.toFixed(2)} |`,
  );
  const perFeature = shipped.length
    ? `$${(spent / shipped.length).toFixed(2)}`
    : "no shipped features yet";
  return `| Run | Result | Issue | Dev attempts | Tokens | Cost |\n| --- | --- | --- | ---: | ---: | ---: |\n${rows.join("\n")}\n\nCost per shipped feature, failed runs included: ${perFeature}.`;
}

if (import.meta.main) {
  const [first, second] = process.argv.slice(2);
  const say = async (run: Run, summary: string) => console.log(`[${run.node}] ${summary}`);
  if (first === "--costs") console.log(await costs());
  else if (first === "--resume" && second) await resume(await loadRun(runs, second), say);
  else if (first) await start(first, "terminal", say);
  else console.error('Usage: run.ts "what to build" | --resume <run id> | --costs');
}
