---
name: report-writer
description: Produce evidence-faithful implementation, review, verification, independent-final-review, or consolidated reports without depending on a Codex parent or ChatGPT chat runtime.
---

# Report Writer

## Goal

Transform supplied work context and execution evidence into a durable, accurate report and an optional concise PR summary, while preserving the exact reviewed and current target identities.

## Required input

Use the output of `work-context-manager` plus implementation or review evidence. The caller owns repository writes, file naming, PR commenting, cross-runtime transport, and validation of any report-attestation commit.

For an independent-final-review report, require:

- the immutable reviewed implementation HEAD,
- initial independent reviewed HEAD, closure reviewed-HEAD chain, reviewer continuity, closure scope, and finding completeness matrix when closure occurred,
- reviewer identity and independence evidence,
- complete coverage dispositions, findings, held and unexplored items, validation assessment, and verdict,
- the pre-reserved report path or paths,
- the intended persistence mode.

## Modes

- implementation report,
- review report,
- verification report,
- independent final review report,
- consolidated report,
- pre-freeze normal-report correction record,
- concise PR comment.

## Evidence rules

- Preserve exact target identity, including branch, base, current HEAD, reviewed implementation HEAD, relevant commit range, verification capability, separate commit/push/CI-wait state, and report-attestation head when supplied.
- Preserve supplied `execution_environment`, per-command source fingerprints,
  dependency checks, and successful/failed diagnostic paths. Keep machine-local
  paths distinct from uploaded artifacts and current-runtime paths.
- Do not convert missing, failed, blocked, or unavailable checks into success.
- Distinguish direct evidence from inference.
- Keep findings, held items, unexplored areas, unknowns, and remaining risks explicit.
- Preserve full findings rather than shortening away identity, severity, origin, location, impact, evidence, or required action.
- Preserve a source finding's severity through fix verification and consolidation. Change it only when the authoritative review evidence includes `source_severity`, `new_severity`, an evidence-based reason, and the approving authority.
- Treat an unexplained downstream severity difference as a discrepancy. Keep historical reports unchanged and emit a current erratum or correction record rather than silently normalizing the value.
- A concise PR comment summarizes but does not replace the detailed report.
- A handoff transports state but does not replace the detailed report.
- For a pre-freeze normal-report correction, use only supplied authoritative evidence and the parent-assigned target, editor authority, section, common base version, technical target HEAD, and freeze-state evidence. For a batch, produce one record per finding ID with its own reason, evidence reference, and before/after diff; record the common base version, technical target HEAD, saved version, and read-back result once for the batch. State whether an atomic conditional save or persistence-target lock was established; if neither is available, the record must be stopped and must not authorize an edit. Preserve the source version and keep specifications, implementation, verification conditions/results, finding identity/severity/action, verdict, rationale, and coverage unchanged. If any invariant cannot be established, return a stopped record to the parent rather than changing the content or conclusion.
- Do not claim that a report-attestation commit was reviewed as implementation.
- Do not include a report-attestation SHA inside the report body when that SHA cannot exist until the report is committed. The caller records that SHA in PR metadata, a PR comment, or another external reference after persistence.

## Report language

Use the language the user requested. Otherwise, follow the target repository's report language. For IbisDuck and its Tracker, default to Japanese.

Apply the report language to explanatory prose in the report and in user-facing PR or commit text that references it. Preserve fixed template labels, keys, identifiers, commands, and verbatim evidence. Judge the explanatory prose, not the language of those preserved items.

Do not accept a report if its explanatory prose is mainly in another language, even if its headings are in the required language. Keep the original as evidence. Ask the original author for a corrected report, or prepare a report in the required language from the original evidence. Preserve finding identities, severity, required actions, coverage, verdict, reviewed HEAD, and unresolved risks. If you cannot preserve that evidence, leave the report incomplete.

## Required structure

A detailed report should include, as applicable:

- metadata and target identity,
- purpose, scope, and non-goals,
- authoritative requirements and design,
- inspected and changed files,
- implementation or review activity,
- validation commands and results,
- CI runs, jobs, and artifacts tied to the target HEAD,
- full findings and dispositions,
- initial independent HEAD, closure reviewed-HEAD chain, reviewer continuity, closure scope, and completeness matrix,
- severity reclassification records or severity errata,
- intentionally untouched areas,
- blocked, unknown, held, and unexplored items,
- remaining risks,
- next action,
- persistence mode and reserved path,
- merge boundary.

For a failed independent review, carry each unresolved finding ID, reviewer identity, target HEAD and verdict into the report, summary and handoff. The next action is to fix and validate those findings, complete normal fix verification and return to the same independent reviewer for finding/CI-delta closure on the updated HEAD. A fresh full review or new reviewer is not a valid next action. If supplied evidence requests either, keep the original unchanged, flag the discrepancy and return it to the parent for correction before issuing a handoff. Do not produce an attestation while findings remain unresolved.

## Independent-final-review attestation content

When `report_type` is `independent final review report` and persistence mode is `report_attestation_commit`, the report must state:

- `reviewed_implementation_head`,
- that the technical verdict applies to that implementation HEAD,
- that the report is intended for one administrative attestation commit,
- the reserved report path,
- that the attestation commit must change no other path,
- that the attestation SHA will be recorded externally after commit,
- that any later Git commit invalidates completion unless normal fix verification and the same independent reviewer's bounded finding/CI-delta closure are performed.

The report must not request changes to task tracking, design, Skills, workflows, configuration, implementation, or handoff after independent final review.

## Output contract

Return:

```yaml
report_type: implementation_report | review_report | verification_report | independent_final_review_report | consolidated_report | concise_pr_comment
complete_body: string
evidence_sources:
  - string
target_identity:
  branch: string | unknown
  base_ref: string | null
  current_head: full_sha | unknown
  reviewed_implementation_head: full_sha | null
verification:
  capability: local_execution_available | remote_ci_only | unknown
  technical_head: full_sha | unknown
  administrative_parent: full_sha | null
  commit_state: commit_pending | committed | not_required | unknown
  push_state: push_pending | pushed | not_required | unauthorized | unknown
  ci_wait_state: ci_wait_pending | ci_wait_completed | not_required | unavailable | unknown
execution_environment: object | null  # Preserve the supplied work-context object.
independent_closure:
  initial_independent_reviewed_head: full_sha | null
  closure_reviewed_heads:
    - full_sha
  reviewer_continuity: string | null
  closure_scope:
    - finding_or_ci_delta: string
  completeness_matrix:
    - finding_id: string
      required_action: string
      production_path: string
      actual_composition_fixture: string
      focused_evidence: string
severity_records:
  - finding_id: string
    source_severity: blocking | high | medium | low
    new_severity: blocking | high | medium | low | null
    reason: string | null
    approved_by: string | null
    record_type: preserved | reclassified | erratum
persistence:
  mode: repository_file | report_attestation_commit | external_artifact | copy_paste
  reserved_paths:
    - string
  report_attestation_head: null
concise_pr_comment_body: string | null
unresolved_discrepancies:
  - string
```

For `pre-freeze normal-report correction record`, return the following instead of a general report body. For a batch, `items` contains one entry for every finding ID while version and read-back fields remain common. `read_back` remains `pending` until the caller retrieves the persisted version; report generation alone never marks a correction complete.

```yaml
report_type: pre_freeze_normal_report_correction
status: prepared | stopped | complete
editor: string
target: string
authorized_section: string
freeze_state: pre_freeze | unknown | frozen
write_protection:
  mechanism: atomic_conditional_save | persistence_target_exclusive_lock | unavailable
  evidence: string
base_version: string
technical_target_head: string
saved_version: string | null
items:
  - finding_id: string
    reason: string
    evidence_reference: string
    before_after_diff: string
invariants_unchanged:
  technical_target_head: true | false | unknown
  specification_and_implementation: true | false | unknown
  verification_scope_and_result: true | false | unknown
  finding_identity_severity_action: true | false | unknown
  verdict_rationale_and_coverage: true | false | unknown
read_back:
  state: pending | passed | failed | unavailable
  retrieved_version: string | null
  content_and_diff_match: true | false | unknown
  evidence_reference_matches: true | false | unknown
blockers:
  - string
```

`report_attestation_head` remains null in the generated report result because the caller creates and validates that commit after generation. A generated report must use `commit_pending`, `technical_head`, and `administrative_parent` rather than require a future self-referential commit SHA.

## Boundaries

- Do not invent evidence or findings.
- Do not change implementation or review conclusions supplied by their owning Skills without identifying the discrepancy.
- Do not silently change finding identity or severity.
- Do not assume a particular reports directory or PR API; the caller supplies persistence rules.
- Do not write task, design, Skill, workflow, configuration, implementation, or handoff content as part of report-attestation mode.
- Do not merge.

## Completion condition

Complete when the report is internally consistent, evidence-faithful, preserves finding identity and severity or records an explicit reclassification or erratum, is explicit about uncertainty, records the exact reviewed implementation identity and persistence requirements, is suitable for the caller to persist or publish, and does not imply that an administrative report commit changes the reviewed implementation verdict or authorizes a merge.
