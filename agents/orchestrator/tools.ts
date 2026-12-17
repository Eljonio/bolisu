import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export type Shell = (
  command: string,
  args: string[],
  options?: { cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv },
) => Promise<{ ok: boolean; output: string }>;

/** Arguments go to the program as they are, so text from a phone never reaches a shell. */
export const shell: Shell = async (command, args, options = {}) => {
  try {
    const { stdout, stderr } = await run(command, args, {
      cwd: options.cwd,
      timeout: options.timeoutMs ?? 120_000,
      maxBuffer: 32 * 1024 * 1024,
      ...(options.env ? { env: options.env } : {}),
    });
    return { ok: true, output: `${stdout}${stderr}` };
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string; message: string };
    const output = `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
    return { ok: false, output: output || failure.message };
  }
};

export type Ask = {
  role: string;
  prompt: string;
  cwd: string;
  /** "read" agents cannot change files. "write" agents can edit and run the project's npm scripts. */
  access: "read" | "write";
  schema: object;
  maxUsd: number;
};
export type Answer = { data: Record<string, unknown>; usd: number; tokens: number };
export type Agent = (ask: Ask) => Promise<Answer>;

const READ = ["Read", "Grep", "Glob"];
const WRITE = [...READ, "Edit", "Write", "Bash"];
const COMMANDS = ["Bash(npm run *)", "Bash(npm test*)", "Bash(git diff*)", "Bash(git status*)"];
/** The agent works on text from outside, so it gets a path to its programs and nothing secret. */
const PASSED = ["PATH", "HOME", "LANG", "TERM", "TEST_DATABASE_URL"];
/** Checks run code the agent wrote, so they get the same bare environment and never the orchestrator's tokens. */
export const bareEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(PASSED.flatMap((key) => (process.env[key] ? [[key, process.env[key]]] : [])));

export const claude: Agent = async (ask) => {
  const write = ask.access === "write";
  const args = [
    "--print",
    "--output-format=json",
    "--no-session-persistence",
    "--setting-sources=project",
    "--strict-mcp-config",
    `--permission-mode=${write ? "acceptEdits" : "default"}`,
    `--max-budget-usd=${ask.maxUsd.toFixed(2)}`,
    `--json-schema=${JSON.stringify(ask.schema)}`,
    `--tools=${(write ? WRITE : READ).join(",")}`,
    `--append-system-prompt=${ask.role}`,
    ...(write ? [`--allowedTools=${[...READ, "Edit", "Write", ...COMMANDS].join(",")}`] : []),
    "--",
    ask.prompt,
  ];
  const { ok, output } = await shell("claude", args, {
    cwd: ask.cwd,
    timeoutMs: 1_200_000,
    env: bareEnv(),
  });
  const line = output.split("\n").findLast((text) => text.startsWith("{"));
  if (!line) throw new Error(ok ? "the agent gave no answer" : output.slice(0, 300));
  const result = JSON.parse(line);
  const usage = result.usage ?? {};
  if (result.is_error || !result.structured_output) {
    throw new Error(`the agent stopped: ${result.subtype ?? "no structured answer"}`);
  }
  return {
    data: result.structured_output,
    usd: result.total_cost_usd ?? 0,
    tokens:
      (usage.input_tokens ?? 0) +
      (usage.output_tokens ?? 0) +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0),
  };
};
