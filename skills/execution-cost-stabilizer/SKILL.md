---
name: execution-cost-stabilizer
description: Reduce unnecessary reruns, over-parallelization, unstable agent behavior, and avoidable Codex cost during delegated development workflows. Use before heavy Codex execution, when planning execution order, when choosing reasoning effort, or when repeated retries and parallel jobs threaten stability or efficiency.
---

# Execution Cost Stabilizer

Control cost and execution instability.

## Goal

Keep delegated development efficient, sequential, and stable.

## Execution owner

Run this skill as: `parent`

- This skill controls orchestration strategy and execution budget decisions.

## Inputs

Before running this skill, identify:

- planned delegated tasks
- current rerun or retry pressure
- parallelism candidates
- reasoning-effort choices under consideration
- `verification_capability`, local validation availability, and CI workflow triggers

## Plan validation from the change

For the initial change and each fix batch, map the diff and its direct effects
to repository checks. Use applicable document checks for prose-only edits,
focused regression checks for behavior changes, and checks of affected
consumers or jobs for Skill, contract, dependency, configuration or workflow
changes. Combine checks for mixed changes. Record the check, stage, reason and
result or evidence gap; this does not waive a repository-required check.

| Validation | When to run or reuse it |
| --- | --- |
| Focused inner-loop checks | Exercise the changed paths and direct regressions. Reuse evidence for the same verified source and check; before a commit, bind it to the tested tree or dirty-state fingerprint, not just the baseline HEAD. Do not turn it into exact-HEAD gate evidence. |
| Full local equivalence gate | On the local route, require the repository-defined gate for the final implementation candidate after normal convergence. Reuse a valid full-gate success for that exact HEAD; a focused or broader partial result cannot substitute for it. A new implementation candidate needs its own required result. |
| Exact-HEAD CI | Use matching CI as formal evidence when required on the remote-only route; do not wait for CI in the local inner loop. Keep the publication gate on the exact published HEAD (the report-attestation HEAD when applicable), and match the workflow, event and jobs required by each CI gate. |

Before reusing any success, confirm it covers the planned check and the
relevant inputs, configuration and execution environment still match. Use
[recorded source identity](../work-context-manager/SKILL.md#execution-environment-evidence)
for local results. Retain stale results as history. A missing, failed or
skipped required check cannot be counted as a pass.

## Focus areas

Control:

- unnecessary reruns
- oversized delegated jobs
- too many parallel background tasks
- inappropriate reasoning effort
- repeated work caused by unclear scoping

## Off-scope validation failures

- Check the task's acceptance criteria and the repository's required gates. Record
  the failing command or run, environment, HEAD and dirty state. Establish a
  separate cause, for example by reproducing it on the unchanged base or in an
  isolated fixture. A focused pass or a matching error message is not enough.
  If the cause or gate requirement is unclear, keep triage open.
- Once a CI, OS or tool failure is shown not to be a product blocker, link the
  existing Issue for that cause. Open one only if none matches and filing is
  authorized. Include the reproduction, impact and evidence of independence;
  if filing is unavailable, record the outstanding handoff, not a completed one.
  Return to in-scope work without repairing or retesting that separate problem.
  Reopen triage if new evidence ties it to the change.
- If the failing check is required, continue only work that does not depend on
  it. Resume the gated step only after the required check passes on the candidate
  HEAD. An Issue, focused pass or pass on another HEAD cannot replace that result.

## Rules

- Prefer sequential execution unless parallelism is clearly safe and useful.
- Prefer narrow scopes over large retries.
- Choose reasoning effort proportionate to task complexity.
- Reuse existing evidence and reports before rerunning expensive steps.
- Stop a proposed local-route inner loop that uses CI waiting when relevant
  local execution is available; require the route to be corrected first.
- For `local_execution_available`, distinguish focused inner-loop validation
  from broader validation and the repository-defined full local equivalence
  gate. Reuse focused inner-loop evidence; run the full gate once for the final
  publication candidate HEAD, retain exact-HEAD evidence, and rerun only when a
  content delta invalidates that candidate.
- Detect and record when one push triggers both `push` and `pull_request` CI
  for the same HEAD. Do not wait for redundant runs; propose a repository Issue
  only when the duplication is a repository workflow concern.

## Review budget

At intake, record finite `max_normal_review_rounds`, `max_independent_review_attempts`, and an absolute review deadline with its time zone. Honor limits set for this task by the user or repository. Choose a finite value for each unspecified field.

Count the initial normal review and each normal fix verification as normal rounds. Count the one exhaustive independent review and each same-reviewer closure as independent attempts. Count each when it starts. Keep the deadline and cumulative counts across new HEADs, reviewer continuations, and handoffs.

Before starting a round, check its remaining count and the deadline. Before dispatch, arrange a timed wait or non-blocking status checks with a wake at the deadline. Limit each wait to the remaining time. Do not use a blocking reviewer call that can run past the deadline. If neither route is available, return a capability gap without dispatching.

Near the deadline, prioritize the critical path and stop optional checks. Ask the reviewer to return their current findings, coverage, and verdict from available evidence. Do not waive required coverage.

At the deadline, stop waiting even if the reviewer is still running. An exhausted round count bars a new dispatch, not the wait for the last allowed round. Return the workflow as `blocked` if the deadline expires with required work pending or no round remains for the next required review. Record the target HEAD, deadline, counts, any in-flight reviewer and their status, open findings, unexplored requirements, and next action. Preserve any actual verdict with its reviewed HEAD. If the target HEAD has no verdict, record its absence.

Deadline expiry ends the wait. It is not a reason to cancel or replace the reviewer. Keep a late reply as handoff evidence, not a pass for the stopped workflow. Keep handoff evidence outside the frozen branch. Do not attest an incomplete review or advance it to final publication.

Accept a passing last attempt received before the deadline if all existing gates are met. The budget does not authorize a second exhaustive review or override reviewer approval, independence, or the exact-HEAD gates.

## Outputs

After this skill runs, the next delegated action should be scoped, justified, and unlikely to waste effort.

## Completion condition

This skill is complete only when the next execution plan is intentionally scoped and cost risks have been reduced as much as practical.

## Cross-cutting rule

If repeated cost or stability failures recur, call `feedback-points-manager`.
