---
name: design-executor
description: Execute concrete design-document updates after design scope has been decided. Use when a design doc, breaking-changes log, or related design artifact must be edited as implementation work.
---

# Design Executor

Perform the actual design-document editing work.

## Goal

Turn an already-decided design change into concrete document updates without re-deciding scope.

## Execution owner

Run this skill as: `parent`

- This skill describes the execution work for design-document editing.
- `codex-delegation-executor` may assign that editing work to the parent or a `sub-agent`.

## Inputs

Before running this skill, make sure the parent has already decided:

- which design files must change
- what the intended behavioral or contract change is
- whether `Design/BreakingChanges.md` must be updated
- the explicit Markdown file list that this skill creates or edits, for `markdown-word-checker`

## Use this skill when

- `design-doc-maintainer` has already determined that design documentation must change
- a breaking change entry must be added or updated
- an existing design doc needs concrete edits to reflect already-approved intent

## Required flow

1. read the target design files; for a new design document or substantial revision, start from the copyable [design document template](../design-doc-maintainer/references/design-document-template.md); for a minor addition, preserve the existing document structure and update only the necessary sections
2. edit only the files needed for the decided design scope; do not bulk-migrate unrelated design documents
3. keep terminology and structure aligned with nearby design docs; apply the [term footnote rules](../design-doc-maintainer/SKILL.md#term-footnotes) to the text you edit
4. update `Design/BreakingChanges.md` when the change is breaking and already approved as such
5. After creating or editing Markdown, call `markdown-word-checker` with the explicit list of Markdown files changed by this skill.
6. Use focused lint by default immediately after authoring; at task completion or review gate, have the caller consider whether full lint is also required.
7. If a changed Markdown file is under `reports/` or another path that may be outside full lint targets, record focused lint feasibility and the reason in the caller report.
8. report which files changed, the Markdown check result, and any remaining ambiguity

## Rules

- Do not re-decide whether design work is needed; `design-doc-maintainer` owns that decision.
- Do not invent new product scope while editing docs.
- Prefer updating an existing design document over creating a parallel duplicate.
- Keep edits concrete enough that implementation work can proceed without guessing.
- Do not add detailed vocabulary rules for workers here; `markdown-word-checker` owns Markdown wording and lint-routing details.

For executor choice, follow the switchable implementation thresholds defined in `codex-delegation-executor`.

Common provisional triggers for assigning this work to a `sub-agent` are:

- target design files are 3 or more
- one file would require 4 or more separate edit blocks
- the parent would otherwise need to compare 4 or more related design files before editing

## Outputs

After this skill runs, the required design artifacts are updated and ready for implementation to follow.

## Completion condition

This skill is complete only when:

- required design files have been edited
- breaking-change logging is updated when applicable
- when Markdown was created or edited, the `markdown-word-checker` result has been recorded
- remaining ambiguity is reported back to the parent
