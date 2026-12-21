---
spec: spec.md
status: draft
---

# Plan: <number>. <Title>

## Approach

The technical shape of the solution in a few sentences, and why this shape over the alternatives considered.

## Changes

By area; leave out the ones the task doesn't touch.

- **API**: endpoints, request and response types, services, configuration (through the `api-change` skill).
- **Domain**: rules and their cases (through the `domain-rule` skill).
- **Database**: entities and the migration; what happens to existing rows.
- **Web**: pages, components, services, translations, routes.
- **End-to-end**: specs added, changed or removed.
- **Docs and server**: `CLAUDE.md` files and feature notes, `docs/server-setup.md`, configuration on the server.

## Tests

One row per acceptance criterion: the test that proves it and where it lives. Each is written first and seen failing.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1      |      |       |

## Order of work

Steps that each end with every check passing, so the work can stop safely between them.

1. <Step>

## Deploy and risks

What the deploy must do or watch: migrations and existing rows, configuration, old clients, rollback.
