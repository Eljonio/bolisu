import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { advance, loadRun, newRun } from "../orchestrator/graph.ts";
import { BUDGET, buildNodes } from "../orchestrator/nodes.ts";
import type { Agent, Ask, Shell } from "../orchestrator/tools.ts";

const ANSWERS: Record<string, object> = {
  intake: { verdict: "accept", reply: "Берём", title: "Show totals", label: "feature" },
  pm: { summary: "spec written" },
  review: { approved: true, comments: "fine" },
  dev: { summary: "built" },
  qa: { safe: true, findings: "" },
};
const nodeOf = (ask: Ask) =>
  ask.role.includes("deserves")
    ? "intake"
    : ask.role.includes("specifications that")
      ? "pm"
      : ask.role.includes("woken up")
        ? "review"
        : ask.role.includes("implement one")
          ? "dev"
          : "qa";

async function play(
  overrides: Record<string, object[]> = {},
  failChecks = 0,
  usd = 0.1,
  touched = "",
) {
  const dir = await mkdtemp(`${tmpdir()}/runs-`);
  const asked: string[] = [];
  const commands: string[][] = [];
  const agent: Agent = async (ask) => {
    const node = nodeOf(ask);
    asked.push(node);
    return { data: { ...ANSWERS[node], ...overrides[node]?.shift() }, usd, tokens: 1000 };
  };
  const shell: Shell = async (command, args) => {
    commands.push([command, ...args]);
    if (args[0] === "run" && args[1] === "check" && failChecks-- > 0)
      return { ok: false, output: "1 failing test" };
    if (args.includes("--name-only")) return { ok: true, output: touched };
    if (command === "gh") return { ok: true, output: `https://github.test/x/${args[0]}/77` };
    return { ok: true, output: "" };
  };
  const nodes = buildNodes({ repo: "/repo", worktrees: `${dir}/wt`, agent, shell });
  const run = await advance(newRun("r1", "покажи итоги за месяц", "phone"), nodes, BUDGET, dir);
  return { run, asked, commands, dir, nodes };
}

test("a good request goes through every node and leaves a trace with its price", async () => {
  const { run, asked, commands, dir } = await play();
  assert.equal(run.status, "done");
  assert.deepEqual(asked, ["intake", "pm", "review", "dev", "qa"]);
  assert.equal(run.usd, 0.5);
  const issue = commands.find((c) => c[0] === "gh" && c[1] === "issue") ?? [];
  assert.ok(issue.includes("phone-triggered"));
  assert.ok(
    !commands.some((c) => c[0] === "git" && c.includes("HEAD:refs/heads/main")),
    "never pushes to main",
  );
  const trace = (await readFile(`${dir}/r1/trace.jsonl`, "utf8")).trim().split("\n");
  assert.equal(trace.length, 6);
  assert.deepEqual(await loadRun(dir, "r1"), run);
});

test("a weak idea is refused before any development money is spent", async () => {
  const { run, asked, commands } = await play({
    intake: [{ verdict: "reject", reply: "Это уже есть в Kaspi" }],
  });
  assert.equal(run.status, "rejected");
  assert.equal(run.reply, "Это уже есть в Kaspi");
  assert.deepEqual([asked, commands], [["intake"], []]);
});

test("failed checks send the work back with the reason, then it passes", async () => {
  const { run, asked } = await play({}, 1);
  assert.equal(run.status, "done");
  assert.deepEqual(asked, ["intake", "pm", "review", "dev", "dev", "qa"]);
});

test("an agent that rewrites its own rules is stopped", async () => {
  const { run } = await play({}, 0, 0.1, "package.json");
  assert.equal(run.status, "escalated");
  assert.match(run.reply, /guarded files: package.json/);
});

test("the third failure stops the loop and calls a person", async () => {
  const { run, asked } = await play({}, 99);
  assert.equal(run.status, "escalated");
  assert.equal(asked.filter((node) => node === "dev").length, 3);
  assert.match(run.reply, /dev used all 3 attempts/);
});

test("a spent budget stops the run", async () => {
  const { run, asked } = await play({}, 0, 2.5);
  assert.equal(run.status, "escalated");
  assert.deepEqual(asked, ["intake", "pm"]);
});

test("a killed run continues from the saved node", async () => {
  const { dir, nodes } = await play();
  const saved = {
    ...newRun("r2", "x", "terminal"),
    node: "qa",
    issue: 5,
    branch: "5-agent",
    visits: { dev: 1 },
  };
  const run = await advance(saved, nodes, BUDGET, dir);
  assert.deepEqual([run.status, run.visits.dev, run.visits.qa], ["done", 1, 1]);
});
