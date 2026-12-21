---
task: <number>
status: draft
---

# <number>. <Title>

## Why

The problem or decision behind the task, and what it should achieve. Link the dated decision in `project-scope.md`.

## Today

What exists now that the task changes: endpoints, tables, jobs, pages, emails, configuration, docs. Enough for the
reviewer to see the task's reach without opening the code.

## Behaviour

What a user, a client or the owner sees once the task is done, one scenario per line or short paragraph. Plain
language, no implementation.

## Acceptance criteria

Each criterion is checkable, and names the kind of test that proves it (domain case, API test, web unit test,
end-to-end, or a manual check with its reason).

- **AC-1** Given <state>, when <action>, then <observable result>. _(API test)_

## Out of scope

What the task deliberately leaves alone, and anything noticed on the way that belongs to another task.

## Decisions

Settled questions, each dated, with the reason.

## Open questions

Each with its options, their trade-offs, and a recommendation. The spec is approved only once this section is empty.

### Q1. <Question>

- **a) <Option>**: <consequences>.
- **b) <Option>**: <consequences>.

Recommendation: <option>, because <reason>.

## Scope changes

The edits to `project-scope.md` this task lands, applied when it is built.
