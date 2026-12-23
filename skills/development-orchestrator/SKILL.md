---
name: development-orchestrator
description: Orchestrate iterative development work from task selection through design update, project-defined implementation and validation, Codex delegation, review, progress reflection, commit, and PR creation. Use when resuming development, starting a new issue or task, or continuing implementation across multiple tasks and phases. This Skill acts as the parent coordinator and calls specialized child Skills rather than performing detailed work itself.
---

# Development Orchestrator

## Goal

Advance one task at a time through the target project's required development lifecycle until commit and PR creation.

This is the single standard entry point for implementation and resume flows.

## Required Skills

Use independent Skills rather than repository-external shared files:

- `work-context-manager` resolves authority, scope, target identity, policy, validation evidence, and write boundaries.
- `feedback-autonomy-boundary-manager` owns the pre-implementation decision on unresolved behavior alternatives.
- `implementation-executor` is the Codex wrapper that invokes `implementation-worker`.
- `report-output-manager` owns normal report phases used before the terminal independent-review lifecycle. Independent-final reservation and attestation are invoked only by `review-enforcer`.
- `review-enforcer` is the Codex wrapper that invokes `review-worker` and owns the independent-final terminal lifecycle from report reservation through final exact-head CI.
- [git-commit-manager](../git-commit-manager/SKILL.md#pre-commit-checks) is required for every commit this Skill creates, including initial review targets, fix and end-of-Issue commits, and changes requested by the independent reviewer.

If a required Skill is unavailable, stop with a missing dependency. Do not reproduce its rules locally and do not fall back to `shared/` files.

The target repository owns its development method and testing order. This orchestrator must not impose TDD when the target repository does not require it.

## Execution owner

Run this Skill as: `parent`.

- This Skill owns task selection, lifecycle routing, pre-freeze readiness, and final workflow decisions. Apply the [delegated-result gate](#delegated-result-gate) at every dependent transition, including after resume.
- `review-enforcer` exclusively owns independent-final report reservation, reviewed-HEAD freeze, independent reviewer lifecycle, report attestation, final publication, and exact-head merge-gate CI.
- For IbisDuck or an explicit manager-only assignment, apply the manager-only executor boundary in `codex-delegation-executor` before detailed work, including design or investigation before step 12. Keep acceptance, integration, and PR reporting in the parent.
- End-of-Issue Skill-gap reflection is parent work, not sub-agent work.
- This Skill owns the start-of-workflow check that repository-local Skills are current enough to trust.
- Restart and handover flows re-enter through this Skill.

## Inputs

Before running this Skill, establish:

- current local Skill state under `/home/ibis/AI/CodexSkill`,
- repository-root `AGENTS.md` and its Skill-first constraints,
- the user's intended work when it is not already explicit,
- the target repository's development and testing policy,
- any explicit user or repository model, reasoning, budget, availability, fork, or agent-role override for delegated work,
- current `tasks-status.md` and `phases-status.md`,
- recent relevant `reports/`,
- active `/home/ibis/AI/CodexSkill/feedback-points/feedback-points.md`,
- repository state needed to select one task.

When no explicit dispatch override exists, do not ask the user to choose an implementation sub-agent model routinely. `codex-delegation-executor` and `sub-agent-task-manager` derive a profile from the bounded task. The exceptions are approval-gated Sol `xhigh` / Sol `max` proposals and eligible Astra high escalation, including role/default-role or inheritance paths. Astra additionally requires same-task prior-attempt evidence and scoped authorization before each work-starting operation, as owned by `sub-agent-task-manager`.

## Required flow

For both normal-review fixes (step 15) and independent-review returns (step 22), the parent must first [check the reported claims against the task evidence](../sub-agent-task-manager/SKILL.md#minimum-evidence-contents). Resolve contradictions before accepting completion or creating a task. Before resuming implementation, assigning a new task ID, or updating tracking, [classify the finding against the approved design and fixed task list](../task-consistency-manager/SKILL.md#required-actions). Continue only on the route that classification permits.

1. Check whether `/home/ibis/AI/CodexSkill` is current enough for this run.
2. Check `AGENTS.md` before trusting the workflow entry. If either required Skill-first instruction is missing, notify the user explicitly before selecting a task.
3. If the local Skill repository is clean and behind its intended source, update it before continuing.
4. If it is dirty, diverged, or unsafe to update automatically, stop and resolve that state explicitly before trusting the workflow.
5. For a resumed or restarted session, call `restart-handover-manager` to reconstruct the current position.
6. At the first applicable user confirmation, establish the intended work and any explicit dispatch override or budget constraint. When intended work is not explicit, read [start intake policy](references/start-intake-policy.md) and establish the work target. Do not request routine confirmation of an automatically selected implementation model.
7. Invoke `work-context-manager` to resolve authority, current state, scope candidates, policy, validation targets, and write boundaries.
8. Select exactly one next task from the resolved context.
9. Call `task-consistency-manager` as usual; before it creates any new document whose location is undecided, consult `design-doc-maintainer`'s placement guidance. This applies when adding documents to an existing project as well as initializing a new one; make the new project's initial placement decision once before creating its first documents.
10. For unresolved alternatives, apply `feedback-autonomy-boundary-manager` before choosing a design or implementing a candidate. Carry its decision boundary into delegated investigation and implementation briefs, and apply the checklist again if new alternatives emerge.
    Call `design-doc-maintainer` when the decision needs a design record, design impact exists, or the location of any new document must be decided. For a new location, consult placement guidance before creation and reuse a step 9 consultation for that same location. This deduplicates only rereading the guidance; never omit design-impact judgment, required design updates, or the normal `task-consistency-manager` call.
11. If and only if the target repository explicitly requires TDD for selected work, call `tdd-executor`. Otherwise record TDD as not applicable with governing source and continue.
12. Call `codex-delegation-executor` to classify the task, choose an executor, and decide whether independently bounded workstreams justify multi-agent decomposition when decomposition is allowed. For each sub-agent task, `sub-agent-task-manager` selects model/reasoning/fork, preserves truthful decomposability separately from decomposition policy, plans explicit/default agent-role effects, and records runtime profile observability. If initial or role-adjusted planning proposes Sol `xhigh`/`max` or eligible Astra high, present rationale/cost and stop before dispatch until the applicable explicit approval. Astra must pass the task manager's eligibility and operation-level authorization gate, not just a generic model override. If role impact cannot be inspected sufficiently to enforce the gate, stop with capability gap rather than dispatch.
13. Route validation, commit, push, and CI waiting by `verification_capability`. For `local_execution_available`, reuse focused inner-loop evidence before review-target commits, keep normal review/fix loops local without CI waits, and keep broader validation distinct from full local equivalence gate. For `remote_ci_only`, use matching current-HEAD CI after authorized push as formal verification evidence.
14. Before review, create/update implementation and verification reports through `report-output-manager`, synchronize task/phase tracking, and create review-target commit. Do not require local-route review round to push or wait for CI.
15. Call `review-enforcer` for normal review cycle. Persist normal-review/fix-verification reports before selecting independent-final-review target. Required fixes return through `implementation-executor`, followed by route-appropriate validation, report/tracking synchronization, commit, and another normal fix-verification round. Any initial/role-adjusted Sol `xhigh`/`max` or Astra review proposal remains subject to its approval stop; existing Astra reviewers also require operation-level authorization for new work.
16. After normal cycle converges, make parent-owned end-of-Issue Skill-gap decision: `no skill action needed`, `update an existing skill`, or `propose a new skill`.
17. When chosen Skill action should execute in current scope, call `skill-authoring-wrapper`. Otherwise record follow-up before final-review freeze.
18. Call `feedback-points-manager` for reusable process feedback, Skillization state, or follow-up Issue. Persist any repository-backed normal handoff, feedback ledger, report, or tracking change now.
19. If steps 16 through 18 changed repository files, run route-appropriate validation, update reports/tracking, commit, and verify the changed records against their sources. Apply review-enforcer step 11: only the issuing normal reviewer verifies a finding-related delta. Route unrelated work separately; do not repeat the initial full review.
20. Ensure every non-final repository change is committed. After normal convergence, run the repository-defined full local equivalence gate exactly once for the final publication candidate HEAD; record exact-HEAD identity, retain invalidated prior runs, and rerun only if a content delta changes the candidate. **Do not reserve an independent-final report path and do not freeze the reviewed implementation HEAD here.** Mark the lifecycle as `pre_freeze_ready` and pass the completed pre-freeze evidence to `review-enforcer`.
21. Continue the same `review-enforcer` lifecycle for independent final review. `review-enforcer` alone performs the exactly-once reservation-only phase, records `reservation_owner: review-enforcer` and the stable reservation identity, freezes `reviewed_implementation_head`, selects/dispatches the fresh independent reviewer, retains structured evidence, handles same-reviewer bounded closure, persists at most one report-attestation commit, validates the attestation diff, performs the final authorized push/PR publication, and waits once for exact-head required `pull_request` CI. If profile/role planning proposes Sol `xhigh`/`max` or eligible Astra high, surface the proposal and stop before dispatch until the applicable user approval. If role-profile safety is unresolved, stop with capability gap. Astra continuity stays subject to the task manager's authorization gate without changing terminal ownership.
22. If `review-enforcer` returns a required repository-change disposition, invalidate terminal readiness and execute only the requested implementation, validation, reporting, tracking, feedback, or Skill-action work. Commit the changes, complete normal fix verification, then return to the **same** `review-enforcer` independent lifecycle so it can reuse its reviewer/reservation evidence as defined by that Skill. Do not create a second reservation or a new terminal owner.
23. When `review-enforcer` returns a passing terminal result, consume its completion evidence: `reviewed_implementation_head`, reservation identity/path evidence, independent reviewer verdict/coverage, `report_attestation_head` or explicit absence, attestation allowlist validation, final push state, PR publication state, and exact-head CI state. **Do not call `report-output-manager` attestation-persistence phase, create another attestation commit, invoke `git-pr-submitter` again, push again, or wait for CI again.**
24. After terminal completion, allow only Git-HEAD-neutral caller work that is not already represented by the returned evidence, such as a concise PR comment, review request, external Issue update, or inline/branch-external handoff transport. Apply [the parent handoff requirement](#user-review-handoff) before inviting user review. Do not duplicate final publication or CI waiting already owned by `review-enforcer`.
25. Do not commit task, design, Skill, workflow, configuration, feedback, handoff, report, or implementation changes after the attestation head. Return final handoff inline/outside reviewed PR branch.
26. Return to task confirmation. Starting another task begins a new lifecycle and must not append commits to the completed attestation pair. A prior Astra grant does not authorize that next task.

When a previously working behavior fails and the task is to establish which changes restore it, the executor selected in step 12 uses `manual-reproduction-investigator` before proposing automation. Resume the normal validation and reporting flow with the observed results and unknowns; other tasks do not require this Skill.

### Delegated-result gate

- Before dispatch or a work-starting follow-up, record the delegated task, the steps that require its result (or none), and why. Classify an investigation as blocking for a step if its result can change that step's design, scope, or expected behavior. Otherwise classify it as non-blocking for that step and record the reason in the task plan or report.
- Until the parent checks and accepts the result, do not start dependent design changes, test-first work, or implementation. Do not close a dependent review, commit dependent changes, or update their PR. Do not give a final response that claims completion while required evidence is pending. Continue authorized work that does not depend on the result.
- Use the completion notification or a wait with enough time for the work. Do not repeatedly request progress at short intervals. A timeout, status update, or child completion notice alone does not satisfy the gate.
- Read the returned report, diff, and validation evidence as applicable. Resolve discrepancies before accepting the result. On acceptance, continue to the next eligible step without routine user confirmation. If the result is still unavailable or an actual specification or approval blocker remains, record the unresolved step and its resume condition. Preserve all existing approval and review ownership rules.

### User review handoff

The parent applies [the visual evidence gate](../review-enforcer/SKILL.md#visual-evidence-before-user-review) immediately before any user review invitation, including during draft or after terminal completion. The handoff includes the exact version, page images, and the parent's inspection result. Hold the review request if the evidence is incomplete.

### Pre-freeze normal-report corrections

Before the independent-final-review freeze, a reviewer may correct a report-only error through the normal report path only when the parent confirms that the document is a current normal report, freeze has not started, the evidence supports the correction, the assigned reviewer has edit authority for that exact child-owned section, and the proposed diff leaves technical content and review conclusions unchanged. The parent assigns one editor for the target and records the target, authorized section, and recoverable base version; this assignment does not expand section ownership. From assignment through successful read-back or an explicitly recorded abort, no parent or other role may edit or freeze that report. The editor remains assigned for that whole interval; transfer requires ending the current correction attempt first. Keep the original version recoverable.

Before writing, the reviewer must use an atomic conditional save against the recorded base version, or verify that the persistence target itself has an effective exclusive lock that remains held through save and read-back. A check followed by an unconditional write is not sufficient. If neither compare-and-save nor a persistence-level lock is available, do not edit; abort the correction and return it to the existing report owner. A version conflict, missing authority, unclear freeze state, unsupported change, or out-of-scope section is returned without overwriting or being marked complete. The correction record must include the finding identifier, editor and target, base and saved versions, section, reason, evidence reference, before/after diff, read-back result, unchanged technical target identity/conclusions, and completed or stopped state. Completion requires retrieving the saved report and confirming version/content identity, intended-only diff, and evidence-reference consistency. If persistence creates a new repository HEAD, preserve the report's referenced technical target HEAD and its evidence relationship, then continue the existing HEAD-specific validation and normal review convergence. Do not treat report correction as review or validation evidence.

When batching multiple eligible corrections, apply them together to the same recorded base version and persist them once. Keep one item per finding ID with its own reason, evidence reference, and before/after diff; record the base version, technical target HEAD, saved version, and read-back result once as shared batch metadata. If any item fails eligibility or changes technical meaning, exclude it from the batch and return it to its existing owner; do not partially save the batch as if all items completed.

## Independent-final terminal ownership

The independent-final terminal lifecycle has exactly one owner: `review-enforcer`.

`development-orchestrator` owns only readiness before that boundary and consumption after it. It must not directly invoke any of these terminal operations:

- independent-final `report-output-manager` reservation-only phase,
- reviewed implementation HEAD freeze,
- independent reviewer identity/lifecycle management,
- report-attestation persistence,
- report-attestation commit creation or allowlist validation,
- final push,
- final PR creation/update,
- exact-head required `pull_request` CI wait.

A returned `review-enforcer` terminal result is authoritative lifecycle evidence. Repeating any terminal operation after that result risks a second reservation, a second attestation commit, duplicate publication, or duplicate CI gating and is prohibited.

## Dispatch-profile policy

The workflow must preserve the distinction between:

- executor choice and multi-agent decomposition, owned by `codex-delegation-executor`
- per-task model, reasoning effort, fork policy, truthful decomposability, decomposition policy, agent-role/default-role planning, expensive-profile proposal state, Astra operation authorization, and runtime-profile observability, owned by `sub-agent-task-manager`
- explicit user/repository overrides, subject to mandatory Sol approval and Astra eligibility/scoped-authorization gates

The parent records delegation assessment, proposal/approval evidence, requested profile, role plan, planned runtime profile, runtime observability, exact applied profile when observable, and application status. It does not infer success from a model name in child prompt or from spawn success alone.

When final model/reasoning metadata is not parent-visible, preserve `applied: null` and an explicit state such as `spawn_succeeded_profile_unverified`; do not fabricate an exact applied profile. This unverified state is valid lifecycle evidence, not automatic success/failure of the delegated task itself.

Sol `xhigh` and Sol `max` are a user-confirmation boundary for cost optimization. If initial selection or role/default-role planning proposes either, parent must explain why Sol `high` is insufficient, disclose higher execution cost, and stop before dispatch. Repository policy cannot waive confirmation. Explicit current-task user instruction counts as approval; prior unrelated approval/silence does not.

Astra high is an escalation-only sub-agent profile. Pass the same-task failed/blocked attempt, continuation-insufficiency judgment, task/scope identity, cost notice, and grant history to `sub-agent-task-manager`. It owns the complete eligibility and `single_turn` / explicitly selected `task_until_completion` rules. Honor its approval or capability stop for spawn, inheritance, reuse, resume, and retry; do not route around that stop through the main agent or parent `codex exec`. Retain grant/usage evidence and preserve current-chat authority on handoff. General instructions to implement or continue do not silently broaden the grant.

Before delegating follow-up work to an existing sub-agent, apply `sub-agent-task-manager`'s existing-agent scope gate and put the context-retention reason in an allowed follow-up request. Route a scope change through fresh dispatch, not the previous agent. `review-enforcer` applies the same gate to its reviewer continuations.

A dispatch classification must be recomputed when investigation/implementation changes task kind, uncertainty, change radius, criticality, or known role-adjusted runtime plan. Failed deterministic verification becomes investigation. Independently separable work returns to `codex-delegation-executor` only when decomposition policy permits; identity-sensitive review may preserve `decomposability: independent_workstreams` while suppressing decomposition by policy. Full-history/role constraints remain explicit runtime planning evidence. If user rejects an expensive-profile proposal, recompute under the rejected profile's exclusion rules; rejection must not automatically authorize another gated profile.

## Report-attestation terminal rule

`review-enforcer` owns application of this terminal rule. `development-orchestrator` consumes and checks the returned evidence but does not re-execute the rule.

An independent-final-review verdict remains attached to its reviewed implementation HEAD. A later Git HEAD may be accepted only as a report-attestation head when all conditions below hold:

- exactly one commit follows reviewed implementation HEAD,
- its first parent is reviewed implementation HEAD,
- only independent-final-review report path(s) reserved by the `review-enforcer` pre-freeze reservation identity are changed,
- report identifies reviewed implementation HEAD and states commit is administrative attestation rather than reviewed implementation,
- automated/explicit diff check confirms no executable, Skill, design, workflow, configuration, task-tracking, feedback, handoff, or product file changed,
- no later repository commit exists.

Completion identity is `reviewed implementation HEAD + validated report-attestation HEAD`. Any other post-review commit invalidates completion and requires normal fix verification followed by same independent reviewer's bounded finding/CI-delta closure under `review-enforcer`.

After terminal completion, only operations that do not change Git HEAD are permitted: PR body/comment updates not already performed, review requests, external Issue operations, and branch-external/inline transport. Discovery of required repository write invalidates terminal state and returns workflow to normal cycle through `review-enforcer`.

## Core rules

- Work on one task at a time.
- Do not start implementation/resume flows from another standard entry point.
- Do not select a task while run target remains ambiguous.
- Do not treat implementation as complete before required validation, review, progress synchronization, commit, and PR creation.
- Do not skip task reconciliation, design reflection, review, or progress updates.
- Do not enter workflow on stale local Skills when safe latest synchronization was available.
- Do not trust workflow entry until `AGENTS.md` contains required Skill-first constraints or user has been explicitly notified.
- Do not skip parent-owned end-of-Issue Skill-gap reflection.
- Complete Skill action decisions, feedback classification/ledger synchronization, normal handoff persistence, reports, and tracking before independent-final terminal lifecycle begins.
- If any of those actions changes repository, validate the changes and apply the bounded verification in step 19 before entering the terminal lifecycle.
- Do not leave substantial local Skill changes without explicit caller.
- Do not choose parent versus sub-agent implementation outside `codex-delegation-executor`.
- Do not hardcode or routinely confirm implementation sub-agent model when no explicit override exists, except mandatory Sol `xhigh`/`max` and Astra approval gates.
- Never dispatch Sol `xhigh` or Sol `max` without explicit current-task user approval, including role-adjusted proposals.
- Never start or continue Astra work without the task manager's eligibility and scoped authorization; do not transfer a grant to another agent/task/session or reuse a consumed grant.
- Do not bypass `sub-agent-task-manager` profile/role planning for delegated work.
- Do not falsify `decomposability` to enforce one-agent policy; record policy separately.
- Do not claim exact `applied` when final runtime profile is hidden.
- Treat design editing, test authoring, code authoring, documentation, configuration, and workflow editing as implementation work owned through applicable executor.
- Do not call `tdd-executor` merely because code/tests may change. Call it only when target repository explicitly requires TDD.
- CodexSkill repository maintenance is non-TDD unless user explicitly changes that policy.
- When work is delegated, make sub-agent read applicable wrapper/core Skill files instead of relying only on paraphrased prompt.
- Do not make delegated tasks re-enter this orchestration Skill unless orchestration analysis itself was delegated.
- Do not use deleted or repository-external `shared/` contracts as fallback.
- Stop/re-plan when required work is missing from task tracking.
- Do not reserve the independent-final report path or freeze the reviewed implementation HEAD outside `review-enforcer`.
- Do not call attestation persistence, create a second report-attestation commit, repeat final push/PR publication, or wait for final exact-head CI after `review-enforcer` has completed those operations.
- After report attestation, do not call any Skill that can write to reviewed repository branch.

## Outputs

After this Skill runs, workflow has:

- one explicitly selected task,
- structured context from `work-context-manager`,
- governing target-project development/testing policy,
- concrete route through applicable wrapper/core Skills,
- executor and decomposition decision/policy,
- delegation assessment plus proposal/approval and Astra grant/usage evidence when applicable,
- requested profile, role/default-role plan, planned runtime profile, runtime observability, and exact applied profile when observable or explicit unverified/capability state for every dispatched sub-agent task,
- resolved `verification_capability` and separate commit/push/CI-wait evidence,
- implementation/validation evidence or explicit blocking condition,
- review/report/tracking/Skill-action/feedback state,
- `review-enforcer` terminal evidence including the single reservation identity, reviewed implementation HEAD, report-attestation head or explicit absence, attestation validation, final publication state, and exact-head CI state.

## Completion condition

A task cycle is complete only when:

- accepted implementation is complete or explicitly blocked,
- target-project-required tests/validation are recorded,
- TDD was applied only when required and otherwise recorded not applicable,
- normal review and independent final review are complete,
- delegated work records requested/role-plan evidence and either exact applied profile or an explicit unverified/inherited/fallback/capability state,
- every completed step that depends on a delegated result satisfies the delegated-result gate,
- any initial/role-adjusted Sol `xhigh`/`max` dispatch has explicit current-task approval evidence,
- every Astra work-starting operation has task/scope-bound eligibility, approval, and grant-usage evidence,
- required non-final reports/tracking/Skill decisions/feedback/normal handoffs were committed before independent-final terminal lifecycle,
- any repository change discovered during pre-freeze finalization returned through validation/normal review,
- `review-enforcer` created exactly one independent-final reservation identity and, when persistence was required, at most one validated report-attestation commit,
- this Skill did not repeat reservation, attestation persistence, final push, PR publication, or exact-head CI waiting after consuming `review-enforcer` completion,
- no repository-writing Skill ran after attestation head,
- terminal PR/CI evidence is complete or explicitly blocked,
- no merge was performed.

## What this Skill must not do

- Do not contain detailed agent profile selection matrix.
- Do not contain detailed TDD instructions.
- Do not contain detailed Git instructions beyond lifecycle boundary needed to keep review finite.
- Do not contain detailed review criteria.
- Do not directly replace child Skills.
- Do not bypass `codex-delegation-executor` when executable work needs an owner decision.
