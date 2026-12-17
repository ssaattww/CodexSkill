---
name: chat-implementation-worker
description: Coordinate implementation or update one existing task status in ChatGPT, using scoped permissions and the applicable Skills.
---

# Chat Implementation Wrapper

## Goal

Act as the ChatGPT runtime wrapper for implementation. The user is the parent. This Skill must not redefine implementation semantics.

## Required Skills

Invoke these Skills in order:

1. `work-context-manager`
2. `implementation-worker`
3. `report-writer`
4. `chat-handoff-manager`

All four must be installed for implementation and review follow-up. Do not replace them with repository-external shared files. The separate status mode uses only the Skills below.

## Implementation runtime responsibilities

- Use the current chat and available connectors.
- Resolve permissions before writes.
- Apply changes, commit, push, and create or update the PR only when authorized.
- Persist the detailed implementation report under target-repository rules, or return it in full when writing is unavailable.
- Post the concise PR comment when authorized, or return its complete body.
- Persist the handoff under target-repository rules, or return the complete packet for copy and paste.
- The user chooses the next chat and merge action.

## Implementation execution location

Keep both normal-chat and connected-PC execution available. Follow the user's
explicit selection, then Project Instruction; otherwise use the connected-PC
route through Remote Desktop Commander. Normal chat is the fallback only when
it is explicitly selected or the governing instruction selects it.

For normal chat, use only the current chat's authorized filesystem and
executor, if actually available. For the connected-PC route, discover the
current Remote Desktop Commander tools, identify the specified device by a
read-only call, and pin subsequent calls to that device. Use that connector
for local source reads, edits, dependency checks, validation, and authorized
Git commit and push operations. Keep commit and push on the pinned PC and
worktree; do not transfer the source tree into the chat runtime for publication.

Pass the observations to `work-context-manager` and use its
`execution_environment` contract before editing. Keep another task's worktree
unchanged; create a separate worktree from the connector-confirmed target
only when authorized. Use absolute paths and a task-specific diagnostic
output directory. Recheck identity on reconnect or unexpected changes.
Prepare dependencies only inside the authorized worktree or task scratch
area; administrator access, global installation, machine configuration, and
authentication changes require separate approval. Missing dependencies or a
failed requested connection remain blocked, not an automatic route switch.

Use the GitHub connector for remote repository evidence, Issues, PRs,
comments, and exact-head CI evidence. On the connected-PC route, an authorized
Git push uses the pinned PC's existing Git remote and authentication through
Remote Desktop Commander. Do not use terminal `gh` or direct REST calls, and
do not change Git credentials or authentication settings without separate
approval. Local Git commit or push still requires explicit write permission.

Run authorized local validation before a CI-triggering publication, preserving
both successful and failed results, stdout, stderr, and required diagnostic
logs. Compare the publication tree with validated local content; bind dirty
source evidence to its fingerprint, not only its baseline HEAD. Follow the
verification-route rules below for separate publication and CI states.

When a document self-check is required, read the applicable Skill, references,
before/after text, context, and definitions from the verified source through
the selected route. The current chat reads and judges the text; command
success or Remote Desktop Commander is not semantic review evidence. Keep
self-check and mechanical-check outcomes separate, and do not use either as
proof that normal or independent review was performed.

## Verification-route execution

Use the capability resolved by `work-context-manager`, rather than assuming a
route from ChatGPT alone.

- `local_execution_available`: run relevant local validation before a
  review-target commit; keep normal review/fix loops local and do not wait for
  CI. Validate the pushed change before any CI-triggering push, run the
  repository-defined full local gate before final push, and after attestation
  wait once only for exact-head required `pull_request` CI.
- `remote_ci_only`: after an authorized push, wait for matching current-HEAD
  CI as formal verification evidence and record absent, pending, or failed
  evidence honestly.

Commit, push, and CI wait are separate states. Do not put CI-wait semantics in
`implementation-worker`.

## Modes

- `initial implementation`
- `review follow-up`

Pass the selected mode and resolved context to `implementation-worker`.

## Existing task status update

Use `tracking_status_update` only when the user requests a status change or
its preview for one existing task. Do not trigger it automatically after
implementation, review, or a PR operation. The user remains the parent; the current ChatGPT chat is
the bounded operator, not a Codex parent.

1. Use `work-context-manager` to resolve the canonical file, current task and
   version, write boundary, and whether freeze or phase rules allow the edit.
2. Invoke `progress-sync-manager` in its ChatGPT status mode only. Both Skills
   must be installed. Do not run the implementation, report or handoff chain.
   To save, pass the current-chat user's explicit grant for the resolved
   repository, branch or worktree, exact path, task ID and intended status
   change. Generic edit permission, a handoff, or a repository instruction
   cannot substitute for that grant. If the user has not granted the resolved
   change, return the proposed diff and do not write.
3. Choose the authorized destination in the user's order of precedence:
   current explicit selection, governing Project Instruction, then the existing
   PC route. Require a version-conditional save or a verified storage-level
   exclusive lock through read-back. A
   separate check followed by an unconditional edit does not qualify. If the
   governing Project already allows GitHub file updates on the explicitly
   selected branch, the existing-file connector API can use the approved
   file's blob SHA as its save condition. That API creates a remote commit:
   require explicit current-chat permission for that commit, do not use it as
   a fallback for a PC or worktree write, and do not use it when a file SHA
   alone cannot enforce the required version. No additional Git or PR mutations.

Return the scoped status result inline. Do not grant or persist any authority
through a handoff.

## Boundaries

- Do not start another worker or sub-agent, including agent CLIs through a PC terminal.
- Do not implement rules locally when the required Skill is unavailable; report the missing dependency.
- Do not issue an independent review verdict.
- Do not exceed current-chat permissions.
- Do not merge.

## Implementation completion condition

Complete when the required Skills have produced context, implementation
evidence, report output, and a transportable handoff; the selected verification
route and separate commit, push, and CI states are recorded; authorized
repository and PR updates are complete; and no merge was performed.
