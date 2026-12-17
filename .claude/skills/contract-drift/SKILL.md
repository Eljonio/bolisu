---

name: contract-drift
description: Checks that openapi.yaml, generated types, API handlers, web calls and user-facing error messages agree. Use after changing docs/specs/openapi.yaml, adding or renaming a route, adding an error code, or when the web app shows a generic error for a case that has its own code.
---

# Contract drift

The contract is written first. The compiler catches wrong types, and this skill covers what it cannot see.

## Steps

1. Change `docs/specs/openapi.yaml`, then run `npm run contract`. Never edit `packages/contract/src/schema.ts`.
2. Run `node .claude/skills/contract-drift/check.ts`. It reports:
   - operations without a handler, and handlers without an operation,
   - operations no client uses,
   - error codes the API can send that have no message in `apps/web/src/api.ts`.
3. An operation may stay unused only if something outside the web app calls it. Name the caller in its `summary`.
4. Adding a required request field breaks pages that are already open. Make it optional first, require it one release later.

## Done when

The script prints `ok`, `npm run check` passes and `git diff --exit-code packages/contract` is clean after regenerating.
