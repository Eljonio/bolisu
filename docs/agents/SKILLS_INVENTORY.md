# Skills

Third-party skills are pinned by commit in `tools/skills.txt` and installed by `tools/install-skills.sh`. They are not copied into this repository. "Used" means the skill was read and its steps were applied to this code.

## From GitHub

| Skill                          | Source                                                                | Used for                      | What it produced                                                                                                                                            |
| ------------------------------ | --------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| office-hours                   | [garrytan/gstack](https://github.com/garrytan/gstack)                 | Testing the idea              | [office-hours.md](../product/office-hours.md): the target user narrowed, splitting restaurant bills cut                                                     |
| plan-ceo-review                | garrytan/gstack                                                       | Cutting scope                 | [ceo-review.md](../product/ceo-review.md): seven items cut                                                                                                  |
| plan-design-review             | garrytan/gstack                                                       | Reviewing screens             | [design-review.md](../product/design-review.md)                                                                                                             |
| plan-eng-review                | garrytan/gstack                                                       | Reviewing failure modes       | [eng-review.md](../product/eng-review.md)                                                                                                                   |
| agentic-actions-auditor        | [trailofbits/skills](https://github.com/trailofbits/skills)           | Auditing our own orchestrator | Its rule "allowed tools can be weaponised" exposed that a development agent could edit `package.json` and run anything. Guarded files and a test were added |
| security-and-hardening         | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | Checklist against the API     | Found: rate limits are counted per pod, `visits` has no retention limit, deletion on request is manual                                                      |
| shipping-and-launch            | addyosmani/agent-skills                                               | Pre-launch checklist          | Its rule about a fast rollback confirmed the smoke test and automatic rollback in `release.yml`                                                             |
| verification-before-completion | [obra/superpowers](https://github.com/obra/superpowers)               | Every claim in a PR           | The red-green cycle in PR #43: the test failed with 200, then passed with 429                                                                               |
| terraform-style-guide          | [hashicorp/agent-skills](https://github.com/hashicorp/agent-skills)   | `infra/terraform`             | Outputs moved to their own file, inputs described and validated                                                                                             |
| k6-browser-test                | [grafana/skills](https://github.com/grafana/skills)                   | `load-tests/users.js`         | Locators by role and label, limits on Core Web Vitals                                                                                                       |

## Our own

| Skill                                                            | Guards                                       | Helper                                                                                |
| ---------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| [ledger-review](../../.claude/skills/ledger-review/SKILL.md)     | Money rules in code and stored data          | `check.sh`, read-only, ran on 11,476 entries after a load test and found no violation |
| [contract-drift](../../.claude/skills/contract-drift/SKILL.md)   | Contract, handlers, pages and error messages | `check.ts`, runs in CI                                                                |
| [incident-triage](../../.claude/skills/incident-triage/SKILL.md) | Finding a cause without touching production  | Queries for Loki, Tempo and PostgreSQL                                                |
