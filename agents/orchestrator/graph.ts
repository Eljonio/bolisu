/** A small state-graph runner: every step is saved, every loop has a limit, every run has a price. */
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export type Status = "running" | "done" | "rejected" | "needs_answer" | "escalated";

export type Run = {
  id: string;
  request: string;
  source: "phone" | "terminal";
  status: Status;
  node: string;
  visits: Record<string, number>;
  usd: number;
  tokens: number;
  startedAt: string;
  finishedAt: string | null;
  issue: number | null;
  branch: string | null;
  pullRequest: string | null;
  /** What the next node needs to know from the previous ones. */
  notes: Record<string, string>;
  reply: string;
};

export type Outcome = {
  next: string;
  summary: string;
  usd?: number;
  tokens?: number;
  patch?: Partial<Run>;
};
export type Node = (run: Run) => Promise<Outcome>;
export type Budget = { usd: number; visits: Record<string, number> };

const ENDS: Record<string, Status> = {
  done: "done",
  rejected: "rejected",
  needs_answer: "needs_answer",
  escalated: "escalated",
};

export function newRun(id: string, request: string, source: Run["source"]): Run {
  return {
    id,
    request,
    source,
    status: "running",
    node: "intake",
    visits: {},
    usd: 0,
    tokens: 0,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    issue: null,
    branch: null,
    pullRequest: null,
    notes: {},
    reply: "",
  };
}

const statePath = (dir: string, id: string) => `${dir}/${id}/state.json`;

export async function loadRun(dir: string, id: string): Promise<Run> {
  return JSON.parse(await readFile(statePath(dir, id), "utf8"));
}

/** Continues from the saved node, so a killed process resumes instead of starting over. */
export async function advance(
  run: Run,
  nodes: Record<string, Node>,
  budget: Budget,
  dir: string,
  onStep: (run: Run, summary: string) => Promise<void> = async () => {},
): Promise<Run> {
  await mkdir(dirname(statePath(dir, run.id)), { recursive: true });
  const save = () => writeFile(statePath(dir, run.id), `${JSON.stringify(run, null, 2)}\n`);
  const trace = (event: object) =>
    appendFile(`${dir}/${run.id}/trace.jsonl`, `${JSON.stringify(event)}\n`);

  while (run.status === "running") {
    const name = run.node;
    const node = nodes[name];
    if (!node) throw new Error(`the graph has no node "${name}"`);
    const visit = (run.visits[name] ?? 0) + 1;
    const limit = budget.visits[name] ?? 1;
    const started = Date.now();
    let outcome: Outcome;
    if (visit > limit) {
      outcome = { next: "escalated", summary: `${name} used all ${limit} attempts` };
    } else if (run.usd >= budget.usd) {
      outcome = { next: "escalated", summary: `the budget of $${budget.usd} is spent` };
    } else {
      run.visits[name] = visit;
      await save();
      outcome = await node(run).catch((error: Error) => ({
        next: "escalated",
        summary: `${name} broke: ${error.message}`,
      }));
    }
    Object.assign(run, outcome.patch);
    run.usd = Math.round((run.usd + (outcome.usd ?? 0)) * 1e6) / 1e6;
    run.tokens += outcome.tokens ?? 0;
    run.node = outcome.next;
    run.status = ENDS[outcome.next] ?? "running";
    if (run.status !== "running") {
      run.finishedAt = new Date().toISOString();
      run.reply ||= outcome.summary;
    }
    await trace({
      at: new Date(started).toISOString(),
      node: name,
      visit,
      ms: Date.now() - started,
      usd: outcome.usd ?? 0,
      tokens: outcome.tokens ?? 0,
      next: outcome.next,
      summary: outcome.summary,
    });
    await save();
    await onStep(run, outcome.summary);
  }
  return run;
}
