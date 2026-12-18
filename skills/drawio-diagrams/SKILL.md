---
name: drawio-diagrams
description: Create and maintain small design diagrams in editable draw.io SVG files. Use when a repository needs class or component relationships, processing or data flows, or an existing `.dio.svg` diagram reviewed or updated.
---

# draw.io Diagrams

## Goal

Create compact design diagrams that remain readable in Markdown and editable in draw.io.

## Runtime independence

Use repository files and available local tools. Do not assume a particular operating system, editor installation, MCP connection, or permission to change files outside the task scope.

## Inputs

- Design prose, code or an existing diagram that defines what the drawing must show.
- Repository instructions for paths, Markdown references, diagram conventions and document checks.
- Existing diagram files when updating a drawing.

## Required flow

1. Check for an existing diagram skill, related examples and repository conventions before choosing a format or path.
2. Choose a **class relationship** diagram for types, responsibilities and dependencies. Choose a **flow** diagram for ordered steps, data movement, decisions and failure outcomes. Split the views when combining them makes either one hard to read; use the same names for shared components.
3. Create or update a real draw.io `.dio.svg`. Keep both the standalone SVG drawing and the embedded draw.io model. Do not rename a plain SVG or substitute a screenshot. Reference the file from Markdown with an image embed and repository-relative path.
4. Keep labels short. Make arrow direction and relationship meaning clear. Include boundaries only when they explain ownership or an external dependency. Preserve repository vocabulary and document rules.
5. Validate the model and its two display paths separately:
   - **Embedded model:** inspect the SVG `content` and embedded draw.io `mxfile`. If a `<diagram>` payload is compressed, decode it and check the expanded `mxGraphModel` labels and connectors; if it cannot be expanded, mark those details unverified. The [official draw.io Skill](https://github.com/jgraph/drawio-mcp/blob/main/plugins/codex/drawio/skills/drawio/SKILL.md) notes CLI `-e` for embedding diagram XML in an export. Embedded XML alone does not prove an edit round-trip.
   - **Model redraw:** use draw.io to export a PNG from the `.dio.svg`, which asks draw.io to read its embedded model and redraw it. Attempt this independently from the static render so one failure does not skip the other. Record its command status and whether output was produced.
   - **Static SVG drawing:** render the same `.dio.svg` directly with an SVG renderer such as Inkscape, without routing it through draw.io. Attempt it even if model redraw failed. Check Japanese text, connectors, clipping and page bounds; record it separately. This confirms the standalone SVG artwork, not the embedded model.
   - **Edit round-trip:** when draw.io is available and permitted, copy the existing file to a temporary path, change one visible label, save and reopen the copy, then confirm that the changed label appears in both the model and drawing and that connectors remain. Do not alter the original just to test editing.
6. Report each check independently. If the editor or renderer is unavailable, mark that check unverified and give the reason. A parse or embedded-model check alone does not prove editability or correct rendering.

### Choose and lay out the diagram

- Put ordered steps on a top-to-bottom main path. Use diamonds for decisions and label conditional arrows. When an exception needs its own detail diagram, label the entry in the main diagram and the return point in the detail diagram.
- Use a sequence diagram when the exchange order across participants is the subject. Enclose the messages belonging to each procedure step in a frame labeled with the step. Use a relationship diagram for static connections and responsibilities.
- Give the diagram a descriptive title. Put document figure numbers in the surrounding text. Keep processing IDs and step numbers in the diagram when readers need them to follow the same processing or step.
- Leave space for labels, arrows, and branch conditions. Keep the diagram legible at its natural display size without squeezing it into a phone-width layout.

### Headless output with .NET

Use the bundled [C# command](scripts/render-drawio.cs) to produce a review PNG and an editable SVG without desktop interaction, Python, or Node.js. It runs the official draw.io renderer, not a substitute renderer.

- Use .NET SDK 10, the official draw.io v32.7.4 webapp (`src/main/webapp` from [the official release](https://github.com/jgraph/drawio/tree/v32.7.4)), and an available Chromium Headless Shell executable. Use approved local installations or artifacts. The command does not download or install them. Keep Chromium's sandbox enabled.
- Pass the real input path, an unused output prefix in a writable directory, the webapp directory, and the executable path. From a consumer checkout, locate the command through its existing `.agents/skills/drawio-diagrams` link.
- Use trusted local `.drawio` files or `.dio.svg` files with the model in the SVG `content` attribute. The model must be an `mxfile` containing one uncompressed `diagram` with an expanded `mxGraphModel`. A bare `mxGraphModel`, compressed pages, and multi-page files are unsupported.
- A draw.io `object` directly under `mxGraphModel/root` can carry cell metadata (`id`, `label`, and one `mxCell` child), including placeholder values. HTML `object` elements, resource-bearing wrappers, custom DTDs, and detected external or active content are rejected. Do not render untrusted files or bypass sandbox restrictions.
- Each input, including the exported SVG when reloaded, must be at most 6 MiB. Rendered width and height must each be 1–5,000 pixels including margins.
- It creates `<prefix>.png`, `<prefix>.dio.svg`, and `<prefix>.json`. It reads the exported model back, renders it again, and checks that both PNGs are byte-identical. Existing output paths are not overwritten. An SVG decoration not stored in the model is not carried over.

From the CodexSkill checkout, for example:

```sh
dotnet run --file skills/drawio-diagrams/scripts/render-drawio.cs -- \
  skills/drawio-diagrams/examples/processing-flow.dio.svg \
  ./review-flow /path/to/drawio/src/main/webapp /path/to/chromium-headless-shell
```

This checks the render and reload of the embedded model. It does **not** confirm the original standalone SVG artwork, an actual edit in the graphical editor, or parity between the original SVG and its embedded model. Render the input SVG separately with an available static renderer such as Inkscape and inspect both images. If an actual edit is required, change a label in a temporary copy with an available authorized draw.io editor or its installed CLI, export the copy, reopen it, and compare the edited label and connections. Do not modify the original just to test it.

If the bundled command cannot use the approved renderer or whether a diagram is supported is unclear, still perform and report the independent static render. If an authorized installed draw.io CLI is available, use it with its sandbox enabled to export the model or inspect a compressed or multi-page diagram. Otherwise report the specific model check as unverified; do not add dependencies or weaken the sandbox without authorization.

## Examples

- Class relationships: ![DiagramBuilder type dependencies](examples/class-relations.dio.svg)
- Processing flow: ![Decision flow and outcomes](examples/processing-flow.dio.svg)

## Outputs

Return the relative paths, the distinction each diagram communicates, and separate results for model structure, normal display and edit round-trip. List unavailable checks as unverified.

## Completion condition

Complete when each diagram has one clear purpose, Markdown references resolve, the SVG drawing and embedded model have been checked independently, and verification gaps are explicit. Add scripts or dependencies only when repeated work demonstrates a need that existing tools cannot meet.
