---
name: ipad-check
description: Walk the owner through the iPad checklist after a deploy and record the run.
disable-model-invocation: true
---

# iPad check

The owner runs the checks on a real iPad against production; you guide and record. The checklist is
`docs/ipad-checklist.md`.

## 1. Prepare

Read the checklist. The version is the commit production runs: the latest commit on `origin/main`
(`git fetch` first), confirmed with the owner. Remind them of the "Before you start" line.

Done when: the owner is ready, with the version agreed.

## 2. Run each check

Go through the items in order. For each, give its **Check** and **Expected**, then ask Pass or Fail; on Fail, ask what
happened.

Done when: every item has Pass or Fail, and every Fail a description.

## 3. Record the run

Add a row to the Runs table: today's date, the version, each item's result in its column (`n/a` in a retired
column), and the notes: the conditions (orientation, anything unusual) and each failure in a few words.

Done when: the row is in the table.

## 4. Turn failures into tasks

Each failure becomes a task in `implementation-plan.md`, numbered after the last one, with **Scope** and a
**Done when** that a re-run of the item can prove.

Done when: every failure has its task. Then stop for the owner's review, nothing committed.
