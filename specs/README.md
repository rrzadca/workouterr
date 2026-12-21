# Specs

Each plan task is built from a spec: what changes and how we know it works, agreed before any code. One folder per
task, named after it (`060-remove-registration/`):

- `spec.md`: **what and why**. The behaviour a user or a client sees, as acceptance criteria that tests can prove,
  what is out of scope, the decisions taken, the questions still open, and the edits it makes to `project-scope.md`.
- `plan.md`: **how**. The technical approach, the changes by area, the test that proves each criterion, the order of
  work and the deploy risks. A small task (one side, no API or schema change) puts a Plan section in `spec.md`
  instead.

Each file has a `status` in its front matter: `draft` while it is written and reviewed, `approved` once the owner
approves it, `done` once the task is ticked. A spec is approved only with no open question left.

The work runs in three stops, each ending on the owner's review (`/next-task` runs the next one):

1. **Spec**: research the code and the scope, write `spec.md` with its open questions and a recommendation for each.
2. **Plan**: write `plan.md` from the approved spec.
3. **Build**: a failing test for each criterion first, then the code until they pass; the spec's scope changes go into
   `project-scope.md`.

`project-scope.md` stays the living description of the product; a spec is the record of one change to it. Templates:
`.claude/skills/next-task/spec-template.md` and `plan-template.md`.
