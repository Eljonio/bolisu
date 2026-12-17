# Orchestrator

Turns one message into a reviewed pull request. Code: `agents/orchestrator`. Tests with a fake agent: `agents/test/graph.test.ts`.

```mermaid
flowchart LR
  M[Phone: text or voice] --> I[Intake]
  I -->|no value| X[Refuse with a reason]
  I -->|unclear| Q[Ask one question]
  I -->|issue and worktree| P[Specification]
  P --> R[Engineer review]
  R -->|once| P
  R --> D[Development]
  D --> T[Checks, then attack review]
  T -->|up to 3 attempts| D
  T -->|attempts or money spent| H[A person]
  T --> O[PR with evidence]
  O --> C[CI, merge, deploy to dev]
  C -->|a person approves| L[Production]
```

| Guarantee                        | How                                                                          | Test                                            |
| -------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------- |
| A run survives a crash           | State is saved before and after every node, `--resume` continues             | a killed run continues from the saved node      |
| No endless loops                 | Development and checks run at most 3 times                                   | the third failure stops the loop                |
| A price limit                    | $5 per run, a smaller limit for each agent                                   | a spent budget stops the run                    |
| Every step is traceable          | `.runs/<id>/trace.jsonl`: node, time, tokens, dollars, where it went next    | a good request leaves a trace                   |
| `main` is out of reach           | Own worktree, own branch, a protected `main`                                 | never pushes to main                            |
| Checks decide, not opinions      | `npm run check`, the contract and browser tests run outside the agent        | failed checks send the work back                |
| An agent cannot loosen its rules | A change to workflows, infrastructure, skills or package files stops the run | an agent that rewrites its own rules is stopped |

## Start it

```sh
node agents/orchestrator/run.ts "показывать итог за месяц"
node agents/orchestrator/run.ts --resume <run id>
node agents/orchestrator/run.ts --costs
TEAM_BOT_TOKEN=... TEAM_CHAT_ID=... GEMINI_API_KEY=... node agents/phone.ts
```

## On call

`agents/oncall/responder.ts` watches Grafana alerts with a viewer token. For each new alert it collects failing and slow endpoints, running pods, log errors and the last merges, asks Gemini for a likely cause and sends everything to the phone. Without Gemini it sends the facts alone. It has no credentials that could change anything. [Drill](oncall-drill.md)

## Status

- **No live run has happened.** The graph is tested with a fake agent, so there are no real traces and no cost per feature yet.
- The phone bot and the diagnosis wait for their keys.
- Development agents run code they wrote. Until the runner lives in its own container or OS user, it must not run on a machine with personal keys.
