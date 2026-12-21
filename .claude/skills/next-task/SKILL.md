---
name: next-task
description: Do the next open task of the implementation plan as a lesson, then stop for the owner's review.
disable-model-invocation: true
---

# Next task

One plan task, taught as a **lesson**: the owner learns ASP.NET Core, Angular and running .NET on a server from it.

## 1. Pick the task

Read `implementation-plan.md` and take the first unticked task (`- [ ]`). With none open, say so and stop.

Done when: you can name the task's number and its **Done when**.

## 2. Read what it names

- Every **Scope** section it lists, in `project-scope.md` (`Section → part` points to a bullet or heading).
- For UI: `docs/design/README.md` and every **Design** file it lists.
- The notes of each feature it touches: the feature's `CLAUDE.md` if it has one, else its entry in `api/CLAUDE.md` or
  `web/CLAUDE.md`.
- A task it refers to by number: `docs/history/completed-tasks.md`.

Done when: every Scope section, Design file and feature note the task needs has been read.

## 3. Settle the open decisions

A task that says **Decide first**, or a gap the scope leaves open, goes to the owner before any code: ask with the
options and your recommendation. Record each answer in `project-scope.md`, dated.

Done when: no decision the code depends on is still open.

## 4. Build it

Follow the conventions in the `CLAUDE.md` files. An API change goes through the `api-change` skill, a domain rule
change through `domain-rule`. A task that adds a command adds it to the matching Commands section.

Done when: the task's **Done when** holds, and the checks of each side you touched pass: `dotnet build`,
`dotnet test` (api); `npm run lint`, `npm run build`, `npm test -- --watch=false` (web); `npm run e2e` when a user
flow changed.

## 5. Update the records

- A decision made or changed: `project-scope.md`.
- A feature's rules: its notes (where step 2 found them).
- A change on the server: `docs/server-setup.md`.
- A change to the session screen: say that the iPad checklist (`/ipad-check`) is due after the deploy.

Done when: each record the task changed says what the code now does.

## 6. Teach it, then stop

Explain each command, file and concept the task used, and why it was done that way; name what you checked and what
you did not. Then stop for the owner's review: leave the task unticked and nothing committed.

## On approval

When the owner approves: tick the task (`[x]`); when that completes its milestone, move the milestone to
`docs/history/completed-tasks.md`. Commit with exactly the message the owner gives, with no trailer.
