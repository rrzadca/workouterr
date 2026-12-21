---
name: next-task
description: Take the next open plan task one stop further (spec, plan or build), then stop for the owner's review.
disable-model-invocation: true
---

# Next task

Each plan task is built **spec-first**, in three stops: spec, plan, build (`specs/README.md`). Every stop ends on the
owner's review, and each is also a **lesson**: the owner learns ASP.NET Core, Angular and running .NET on a server
from it. Take exactly one stop per run.

## 1. Find the stop

Take the first unticked task (`- [ ]`) in `implementation-plan.md`; with none open, say so and stop. Its folder is
`specs/<number>-<name>/` (the task's **Spec** line names it). The files decide the stop:

| Folder holds                                     | Stop                                      |
| ------------------------------------------------ | ----------------------------------------- |
| no `spec.md`                                     | Spec: write it                            |
| `spec.md` in `draft`                             | Spec: settle the owner's answers          |
| approved `spec.md`, no `plan.md`, task not small | Plan: write it                            |
| `plan.md` in `draft`                             | Plan: settle the owner's answers          |
| approved plan (or a small task's approved spec)  | Build                                     |

A file moves to `approved` only when the owner approves it in the conversation. A **small** task touches one side,
with no API or schema change: its plan is a Plan section in `spec.md`.

**Branch**: every task is built on its own branch, `feature/<number>-<name>` (as its folder). Starting a task (the
spec stop, no `spec.md` yet), pull `main` and create the branch from it; at a later stop, switch to the task's branch
if you are not on it. Never take a stop on `main`.

Done when: you can name the task, its folder and the stop, and you are on the task's branch.

## 2. Read what the task needs

- Every **Scope** section it lists, in `project-scope.md`.
- For UI: `docs/design/README.md` and every **Design** file it lists.
- The notes of each feature it touches: the feature's `CLAUDE.md`, else its entry in `api/CLAUDE.md` or
  `web/CLAUDE.md`.
- The code it changes, far enough to describe it as it is today.
- A task it refers to by number: `docs/history/completed-tasks.md`.

Done when: every source above that the stop depends on has been read.

## 3a. Spec stop

Write `spec.md` from `spec-template.md` (beside this file). Every acceptance criterion is checkable and names its test;
every question the code depends on and the scope doesn't answer is an open question with options and a
recommendation. On a draft the owner has answered: move each answer into Decisions, dated, and update the criteria
it changes; set `approved` only when the owner approves.

Done when: the spec describes today, the behaviour after, and criteria covering every behaviour line, and every
unresolved choice is an open question.

## 3b. Plan stop

Write `plan.md` from `plan-template.md`: the approach and why, the changes by area, a test for every acceptance
criterion, an order of work whose every step ends green, and the deploy risks. Settle answers as in the spec stop.

Done when: every criterion has its test, and every change the spec implies has its step.

## 3c. Build stop

Follow the plan; an API change goes through the `api-change` skill, a domain rule change through `domain-rule`.
For each criterion, write its test first and watch it fail for the right reason, then make it pass. Apply the
spec's Scope changes to `project-scope.md`; update the feature notes, `docs/server-setup.md` for a server change,
and a new command in its Commands section. A change to the session screen means `/ipad-check` is due after the deploy.

Done when: every acceptance criterion's test passes, and so do the checks of each side touched: `dotnet build`,
`dotnet test` (api); `npm run lint`, `npm run build`, `npm test -- --watch=false` (web); `npm run e2e` when a user
flow changed.

## 4. Teach it, then stop

Explain what the stop produced and why: in the spec, the decisions and their trade-offs; in the plan, the technical
concepts; in the build, each command, file and concept used. Name what you checked and what you did not. List the
open questions, if any, with your recommendations. Then stop for the owner's review, nothing committed.

## On approval of the build

Tick the task (`[x]`) and set its spec (and plan) to `done`; when that completes its milestone, move the milestone
to `docs/history/completed-tasks.md`. Commit with exactly the message the owner gives, with no trailer.
