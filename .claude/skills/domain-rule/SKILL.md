---
name: domain-rule
description: Change a domain rule test-first, from the shared cases in contracts/domain-cases/. Use before changing how progression, prefill, pre-select, rotation, chart values or personal records are worked out.
---

# Domain rule

The rules live in `api/src/Workouterr.Domain` (pure C#, the source of truth). Pre-select also runs in the browser
(`web/projects/domain`), so it changes in both. Both read the same JSON cases, so the cases change **first**.

## 1. Read the rule

The rule's section of `project-scope.md` (progression: Routines → Progression rules; the others under Session
tracking, Training plans and Progress), its case file in `contracts/domain-cases/` and the case format in
`contracts/README.md`.

Done when: you can say which cases the change adds, changes or removes.

## 2. Change the cases: red

Edit the rule's case file: one case per behaviour, each description unique and readable as a test name. Run the
tests and watch the new cases fail:

- `dotnet test --project tests/Workouterr.Domain.Tests` in `api/` (no Docker needed);
- for pre-select, also `npx ng test domain --watch=false` in `web/`.

Done when: each new or changed case fails for the reason it describes, and the others pass.

## 3. Change the code: green

Change the C# rule; for pre-select, the TypeScript one too (ES2022, sums through `addDecimals`). Keep the rule pure:
inputs in, result out, no database or clock.

Done when: the domain tests pass on every side that runs the rule, and `dotnet test` passes (the API tests use the
rules through the endpoints).

## 4. Record it

A rule that now behaves differently updates its section of `project-scope.md`.

Done when: the scope describes what the cases now check.
