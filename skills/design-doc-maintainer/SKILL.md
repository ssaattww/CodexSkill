---
name: design-doc-maintainer
description: Decide whether design documentation must be updated and perform the required design-document maintenance before implementation continues. Use when changes affect public behavior, DSL contracts, external APIs, file formats, configuration formats, workflows, or any behavior that should be reflected in existing design documents rather than implemented ad hoc. Also consult the layout guidance when deciding where to place any new document, including design, phase/status, task/status, report, or other documents; routine generation or updates at established paths do not trigger this placement guidance.
---

# Design Doc Maintainer

Prevent implementation from getting ahead of design.

## Goal

Ensure design documentation is updated before code changes proceed when the change affects contract or intended behavior.

## Execution owner

Run this skill as: `parent`

- This skill makes contract and documentation decisions that should stay with the parent.
- Design-document editing inside this skill is implementation work and should use `design-executor`.
- Apply the project executor boundary in `codex-delegation-executor` to detailed design and investigation before using the optional thresholds below.
- For large or unclear design surface, the parent may request a design-impact scan from a `sub-agent`, but final design judgment remains parent work.

## Inputs

Before running this skill, gather:

- the current task or issue scope
- intended behavioral or contract change
- affected APIs, schemas, workflows, or documents
- current related design documents

## Run this skill

Before creating a document whose location has not yet been established, read
the [multi-project document layout guidance](references/multi-project-document-layout.md).
This includes new documents added to an existing project. For a new project,
make the initial placement decision once before creating its first documents.
Routine generation or updates at established paths do not repeat this placement
check. A placement check does not replace the design-impact judgment below.

Run this skill before implementation whenever changes affect:

- public or external behavior
- DSL or schema
- file format contracts
- template contracts
- configuration contracts
- public APIs
- workflow behavior
- documented operational procedures
- breaking changes

## Required decisions

Decide whether to:

- update an existing design document
- create a new design document
- update a breaking-changes document
- leave design unchanged because the work is internal-only

When the parent chooses among behavior-equivalent approaches through `feedback-autonomy-boundary-manager`, record the choice, reason, and alternatives not chosen in the design document, even when the external contract is unchanged.

Prefer updating existing design documents over creating new ones unless the topic is truly separate.

For a new design document or a substantial revision, use the copyable [design document template](references/design-document-template.md) as the starting point. For a minor addition, preserve the existing document structure and update only the necessary sections. Keep a shared-library design focused on its responsibility boundary, integration points, and inputs/outputs; put product-specific startup paths and operating instructions in a separate document when they need design coverage. Treat README as a short entry point and do not prescribe README placement in the design document. For concise root and project README content and examples, see the [README writing guide](references/readme-writing-guide.md). Do not migrate unrelated existing design documents as part of this work.

## Design document content

- For a defect, state the observed symptom and the confirmed cause. Explicitly identify an unconfirmed cause as unknown. Describe input sources, formats, required conditions, defaults, and rejection conditions. Give scenarios, acceptance criteria, and tests stable IDs and link them in that order.
- Whenever a design document explains a processing flow, include a corresponding diagram. Use a flow diagram for processing steps and decisions, or a sequence diagram when the exchange order across participants is the subject. Embed editable Draw.io `.dio.svg` files using repository-relative Markdown links and follow [the diagram conventions](../drawio-diagrams/SKILL.md#choose-and-lay-out-the-diagram).
- Start detail documents with the purpose and a shared overview immediately afterward. Keep the same processing names, order, and IDs across its views. Highlight the scope of each document with a label and preserve the preceding and following steps. Link the overview to the responsibilities it covers. Use the same scope ID in detail diagrams and identify their incoming and outgoing handoffs.
- For configuration examples, trace one set of complete inputs through application order to complete output. Use a table for the meaning, application condition, and adopted value of each relevant setting. Use an editable Draw.io diagram to show when settings are read, selected, and applied and where they take effect. If multiple startup modes share composition and consumer-side validation, show that shared path, the validation failure outcome, and the branch to each startup mode. Add a contrasting input case when it explains a material condition.
- Compare dependency candidates that serve the same role. State the decision and reason for a selection and the deciding conditions for open choices. Separate a settled dependency from candidates for another role, and distinguish exploratory trials from the selection decision.
- Keep the authoritative design on the current specification. Track approval and progress separately from the design. Give limitations their own section. Keep historical comparisons and measured results in separate documents; link them when relevant. Keep the README entry short, state what readers can do, and give the shortest usage example.
- Keep authoring instructions in English and worked examples in Japanese. Link from the short template to themed examples instead of copying a complete example into the template. See the [Tracker.Core shared overview example](references/examples/tracker-core-shared-overview.md) for navigation across multiple detailed designs.

### Term footnotes

- At the first use of an English compound term, UI label, or project-specific term, add a Markdown footnote reference next to the term. Keep the actual spelling of UI labels such as `aggregate` so readers can find them on screen.
- Start the footnote with the term itself. Explain in the reader’s language what the whole term refers to in this design, not just what its individual words mean. Put the full explanation in one footnote per term; merge existing glossary definitions into those notes rather than repeating them in a glossary or in parentheses.
- [ ] Review the text starting at the first use of each term covered above. Flag any term without a footnote reference there. Check that the reference leads to one note that names the term and explains the whole concept in context, with no duplicate definition elsewhere in the document.

## Trace processing blocks to implementation

- For each processing block that corresponds to implemented code, show the exact function or method name in the block alongside its human-readable processing name. Use the defining type or module when needed to disambiguate; verify names against the source rather than inferring them from the design.
- Immediately below each applicable diagram, place a correspondence table with the same processing name and function name as in the diagram and a short description of the responsibility. Link implemented functions to their definition lines at a pinned commit whenever possible; if a pinned definition is not yet available, state that limitation and identify the verified source location instead.
- Explicitly identify conceptual blocks and unimplemented processing as such; never invent function names for them. A conceptual diagram with no implementation mapping may state that fact directly below it instead of supplying fictitious mappings.
- Keep diagram labels readable: use short processing names, put function names on their own line when useful, and move explanations and definition links into the table. If necessary, split crowded views rather than shortening exact identifiers or removing the mapping. Keep the diagram, correspondence table, and relevant design text synchronized when they change.

## Strong rule

If contract or user-visible behavior changes, do not proceed directly to implementation without design reflection.

## Outputs

Update the relevant design docs and make sure tasks and phases reflect the design work.

When the work is document editing rather than decision-making, run it through `codex-delegation-executor` and have the executor read `design-executor`.

If design changes create new implementation work, call `task-consistency-manager`.

## Completion condition

This skill is complete only when:

- design impact has been explicitly judged
- required design artifacts to update are identified
- needed document edits have been completed or routed through `design-executor`
- tracking reflects any design-driven work additions

## Large-scope delegation

If the possible design impact spans many documents, contracts, or external behaviors, the parent may:

1. use `sub-agent-task-manager`
2. ask a `sub-agent` for a bounded impact scan covering affected docs and contract surfaces
3. require a report under `reports/`
4. make the final update/no-update decision in the parent

Use these provisional thresholds as the default trigger:

- candidate design documents to inspect are 3 or more
- affected contract surfaces are 2 or more among API, schema, file format, configuration, and workflow
- external or user-visible behavior changes appear in 2 or more places
- the parent would otherwise need to compare 4 or more design-related files before judging impact

## Cross-cutting rule

If the need for this skill was triggered by a recurring failure to update design first, call `feedback-points-manager`.
