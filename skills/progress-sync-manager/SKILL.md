---
name: progress-sync-manager
description: Synchronize tasks-status.md, phases-status.md, reports references, and related progress records with actual work results. Use after planning changes, after review, after commit/PR creation, or whenever tracking no longer matches the real state of the work.
---

# Progress Sync Manager

Keep tracking files truthful and current.

The existing parent workflow below is unchanged. The separate [ChatGPT status mode](#chatgpt-existing-task-status-mode) does not enter that workflow.

## Goal

Make recorded project status reflect actual execution state without delay.

## Execution owner

Run this skill as: `parent`

- This skill updates canonical tracking files and should remain under parent control.

## Inputs

Before running this skill, gather:

- latest task, review, verification, commit, or PR outcome
- current `tasks-status.md` and `phases-status.md`
- relevant `reports/` references to sync

## Update targets

Update as relevant:

- `tasks-status.md`
- `phases-status.md`
- progress summary sections
- overall progress sections
- report references
- PR references if tracked
- verification capability and separately recorded commit, push, and CI-wait state

If `tasks-status.md` or `phases-status.md` must be created during sync, include a top-of-file rule stating that the file may be updated only through `task-breakdown-planner`, `task-consistency-manager`, or `progress-sync-manager`.

## Required timing

Run this skill:

- after tasks are added or split
- after significant implementation milestones
- after review
- after commit and PR creation
- whenever tracking is discovered to be stale

## Rules for tasks-status.md

Ensure it reflects:

- current active task
- completed tasks
- new tasks from review or discoveries
- dependencies
- exit criteria
- PR/commit completion if part of done

## Rules for phases-status.md

Ensure it reflects:

- current phase position
- remaining phase count
- changed exit criteria
- completed milestones
- honest remaining estimates

## Strong rule

Do not leave tracking updates as optional end-of-day cleanup. Update close to the work that changed the state.

Do not require a report or tracking record to name its own future commit SHA.
Before commit, record `commit_pending`, the current `technical_head`, and an
`administrative_parent` when applicable. Record a resulting commit SHA only in
metadata that is written after that commit exists; never create an extra commit
solely to self-reference it.

## Outputs

After this skill runs, tracking should reflect:

- the current task and phase state
- latest report and PR references when applicable
- the real completion status of recent work

## Completion condition

This skill is complete only when canonical tracking matches the actual execution state.

## Cross-cutting rule

If stale tracking is a recurring problem, call `feedback-points-manager`.

## ChatGPT existing-task status mode

Only `chat-implementation-worker` may invoke `tracking_status_update` inside
the current ChatGPT chat with the user as parent. Do not enter from a Codex
child, a direct request to this Skill, or a handoff. This mode does not alter
the Codex parent-only entry above. Do not run the ordinary parent flow, create
or split tasks, change phase or lifecycle decisions, or start another agent.

Use the resolved context from `work-context-manager` and the current-chat
grant checked by the wrapper. Before saving:

- Match the grant to the exact repository, branch or worktree, canonical
  file, task ID and status change. Observe the base version and confirm the
  same regular file is in the allowed write scope. The file must already exist
  and the task and status field must each be unambiguous. Do not follow
  symlinks or silently change the destination.
- Respect repository policy and recorded freeze; do not mark a task done
  without the evidence that the project requires. If writing is out of scope,
  freeze status is unclear, or another tracking change would be required
  (including a phase change), do not make a partial update.
- Prepare a diff that changes only the approved status field on the exact
  task. Preserve every other byte, including other rows and line endings.
  If the status already matches, return unchanged without writing.

Make one save conditional on the observed version, or use a verified exclusive
storage lock through reading, saving and read-back. Never retry a conflict
or unclear result with an unconditional write. Read back from the same
authoritative destination; report applied only if the saved version and the
exact intended content are confirmed. On an ambiguous save result, read
before considering a retry; do not issue a second save under the same grant.

Return the exact target and task, before/after status, result (`applied`,
`unchanged`, `proposed`, `blocked`, `conflict`, or `unverified`), and any
observed versions or blocker. When no save is made, return the intended diff
if it could be resolved. Do not modify phase files, reports, handoffs, Issues
or PRs in this mode.
